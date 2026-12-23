/**
 * Operações locais que ainda não foram confirmadas pelo Firestore, além da fila de upserts
 * de `firebaseSync.ts`: exclusões pendentes e restauração de backup pendente.
 *
 * Tudo fica no localStorage para sobreviver ao fechamento do app e só é removido depois da
 * confirmação do servidor. Sem isso, uma exclusão feita sem login voltava no próximo
 * snapshot, e uma restauração sem login perdia a fila antes de chegar à nuvem.
 */
import type { KlabinDatabase } from '../types';
import { COMPANY_FIELDS } from './firestoreClearedFields';

const PENDING_DELETES_KEY = 'klabin_firestore_pending_deletes_v1';
const PENDING_RESTORE_KEY = 'klabin_firestore_pending_restore_v1';
const PENDING_SETTINGS_KEY = 'klabin_firestore_pending_settings_v1';

export interface PendingFirestoreDelete {
  collection: string;
  id: string;
}

export function readPendingFirestoreDeletes(): PendingFirestoreDelete[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_DELETES_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingFirestoreDelete => typeof item?.collection === 'string' && typeof item?.id === 'string' && Boolean(item.id)
    );
  } catch {
    return [];
  }
}

function writePendingFirestoreDeletes(items: PendingFirestoreDelete[]): void {
  try {
    if (items.length === 0) localStorage.removeItem(PENDING_DELETES_KEY);
    else localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(items));
  } catch (error) {
    console.error('[Firestore] Falha ao persistir exclusões pendentes:', error);
  }
}

const sameDoc = (item: PendingFirestoreDelete, collection: string, id: string) =>
  item.collection === collection && item.id === String(id);

export function queueFirestoreDelete(collection: string, id: string): void {
  const pending = readPendingFirestoreDeletes().filter((item) => !sameDoc(item, collection, id));
  writePendingFirestoreDeletes([...pending, { collection, id: String(id) }]);
}

/** Remove a exclusão da fila: confirmada pelo servidor ou superada por uma gravação nova do mesmo id. */
export function clearPendingFirestoreDelete(collection: string, id: string): void {
  const pending = readPendingFirestoreDeletes();
  const remaining = pending.filter((item) => !sameDoc(item, collection, id));
  if (remaining.length !== pending.length) writePendingFirestoreDeletes(remaining);
}

export function clearAllPendingFirestoreDeletes(): void {
  writePendingFirestoreDeletes([]);
}

/** Ids da coleção aguardando exclusão; snapshots remotos não podem trazê-los de volta. */
export function pendingDeleteIds(collection: string): Set<string> {
  return new Set(readPendingFirestoreDeletes().filter((item) => item.collection === collection).map((item) => item.id));
}

/**
 * Coleções do Firestore e campos de `settings/global` que uma restauração pode tocar.
 * Sem escopo (`undefined`), a restauração vale para todas as coleções, como antes.
 */
export interface FirestoreRestoreScope {
  collections: string[];
  settingsFields: string[];
}

/**
 * Marca uma restauração de backup ainda não aplicada na nuvem. Enquanto existir, o banco
 * local é a fonte da verdade: snapshots remotos são ignorados e, no próximo login, a
 * restauração é refeita com o estado local atual, limitada ao mesmo escopo.
 * `runId` identifica a rodada que gravou a marca: só ela pode apagá-la ao confirmar.
 */
export function markPendingFirestoreRestore(scope?: FirestoreRestoreScope, runId?: string): void {
  try {
    const at = new Date().toISOString();
    localStorage.setItem(PENDING_RESTORE_KEY, JSON.stringify({ at, ...(runId ? { runId } : {}), ...(scope ? { scope } : {}) }));
  } catch (error) {
    console.error('[Firestore] Falha ao registrar restauração pendente:', error);
  }
}

export interface PendingFirestoreRestore {
  pending: boolean;
  /** `undefined` quando a restauração vale para todas as coleções. */
  scope?: FirestoreRestoreScope;
  runId?: string;
}

/**
 * Restauração pendente e seu escopo. O marcador antigo (só a data), o marcador sem escopo
 * e qualquer valor ilegível valem para todas as coleções, o comportamento mais conservador.
 */
export function readPendingFirestoreRestore(): PendingFirestoreRestore {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PENDING_RESTORE_KEY);
  } catch {
    return { pending: false };
  }
  if (!raw) return { pending: false };
  try {
    const parsed = JSON.parse(raw);
    const runId = typeof parsed?.runId === 'string' ? parsed.runId : undefined;
    const scope = parsed?.scope;
    if (Array.isArray(scope?.collections) && Array.isArray(scope?.settingsFields)) {
      return {
        pending: true,
        runId,
        scope: {
          collections: scope.collections.filter((c: unknown) => typeof c === 'string'),
          settingsFields: scope.settingsFields.filter((f: unknown) => typeof f === 'string'),
        },
      };
    }
    if (runId) return { pending: true, runId, scope: undefined };
  } catch {
    // marcador antigo: só a data
  }
  return { pending: true, scope: undefined };
}

/**
 * Escopo efetivo de uma nova restauração: se outra restauração ainda está pendente, os dois
 * escopos se somam, para que a confirmação desta não descarte a anterior sem enviá-la.
 */
export function widenWithPendingRestoreScope(scope?: FirestoreRestoreScope): FirestoreRestoreScope | undefined {
  if (!scope) return undefined;
  const pending = readPendingFirestoreRestore();
  if (!pending.pending) return scope;
  if (!pending.scope) return undefined;
  return {
    collections: [...new Set([...pending.scope.collections, ...scope.collections])],
    settingsFields: [...new Set([...pending.scope.settingsFields, ...scope.settingsFields])],
  };
}

/**
 * Apaga a marca pendente. Com `runId`, só apaga se a marca ainda for dessa rodada: uma
 * confirmação atrasada não pode descartar a marca de uma restauração mais nova.
 */
export function clearPendingFirestoreRestore(runId?: string): void {
  try {
    if (runId && readPendingFirestoreRestore().runId !== runId) return;
    localStorage.removeItem(PENDING_RESTORE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Banco sem nenhum registro não pode concluir uma restauração pendente: ela apagaria a nuvem inteira.
 * Descarta a marca e devolve `true` nesse caso. Restauração só de configurações não apaga nada e continua.
 */
export function cancelRestoreOfEmptyDatabase(db: KlabinDatabase): boolean {
  const collections = [db.Cargas, db.Depositos_Klabin, db.Clientes, db.Vendas, db.Produtos, db.Motoristas, db.MaoDeObra_Tickets];
  const { scope } = readPendingFirestoreRestore();
  if ((scope && scope.collections.length === 0) || collections.some((records) => (records || []).length > 0)) return false;
  clearPendingFirestoreRestore();
  return true;
}

export function hasPendingFirestoreRestore(): boolean {
  try {
    return Boolean(localStorage.getItem(PENDING_RESTORE_KEY));
  } catch {
    return false;
  }
}

/**
 * Mudança em settings/global ainda não confirmada pelo servidor (ex.: trancar/destrancar
 * mês, trocar logo). Guardada por inteiro no localStorage para sobreviver ao fechamento do
 * app; sem isso, uma mudança feita sem login se perdia se o app fosse fechado antes do envio,
 * e um snapshot confirmado atrasado podia sobrescrever o valor local mais novo antes de ele
 * sequer ter sido enviado.
 */
export function markPendingFirestoreSettings(partial: Record<string, any>): Record<string, any> {
  const pending = readPendingFirestoreSettings();
  const merged = { ...pending, ...partial };
  // Cada envio traz só as seções alteradas: as que ainda esperam na fila (ex.: trava de mês) ficam.
  if (pending?.appSettings && partial.appSettings) {
    merged.appSettings = { ...pending.appSettings, ...partial.appSettings };
    // Campo da empresa apagado (null) e ainda não confirmado continua marcado, a não ser que tenha sido preenchido de novo.
    if (pending.appSettings.company && partial.appSettings.company) {
      const cleared = COMPANY_FIELDS.filter((key) => pending.appSettings.company[key] === null);
      merged.appSettings.company = { ...Object.fromEntries(cleared.map((key) => [key, null])), ...partial.appSettings.company };
    }
  }
  try {
    localStorage.setItem(PENDING_SETTINGS_KEY, JSON.stringify(merged));
  } catch (error) {
    console.error('[Firestore] Falha ao registrar configurações pendentes:', error);
  }
  return merged;
}

export function readPendingFirestoreSettings(): Record<string, any> | null {
  try {
    const raw = localStorage.getItem(PENDING_SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function hasPendingFirestoreSettings(): boolean {
  return readPendingFirestoreSettings() !== null;
}

/** Confirma o envio: só apaga se nada mais novo chegou à fila nesse meio-tempo. */
function isPlainObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Lê um caminho com pontos, ex.: `appSettings.cycles.lockedMonths`. */
function readFieldPath(data: Record<string, any>, path: string): unknown {
  return path.split('.').reduce<any>((value, key) => (value == null ? undefined : value[key]), data);
}

/** Apaga um caminho com pontos, removendo pais que ficarem vazios. Diz se apagou algo. */
function deleteFieldPath(data: Record<string, any>, keys: string[]): boolean {
  const [key, ...rest] = keys;
  if (!isPlainObject(data) || !(key in data)) return false;
  if (rest.length === 0) {
    delete data[key];
    return true;
  }
  const child = data[key];
  if (!isPlainObject(child)) return false;
  const removed = deleteFieldPath(child, rest);
  if (removed && Object.keys(child).length === 0) delete data[key];
  return removed;
}

export function acknowledgeFirestoreSettings(sent: Record<string, any>, fields?: string[]): void {
  try {
    const current = readPendingFirestoreSettings();
    if (!current) return;
    if (!fields) {
      if (JSON.stringify(current) === JSON.stringify(sent)) {
        localStorage.removeItem(PENDING_SETTINGS_KEY);
      }
      return;
    }
    // Ack por campo: só some da fila o que a restauração mesma escreveu (fields). Um campo
    // pendente fora do escopo do backup (ex.: trava de mês feita offline, backup só com
    // Cargas) continua na fila e sobe ao servidor depois.
    let changed = false;
    for (const path of fields) {
      if (JSON.stringify(readFieldPath(current, path)) === JSON.stringify(readFieldPath(sent, path))) {
        if (deleteFieldPath(current, path.split('.'))) changed = true;
      }
    }
    if (!changed) return;
    if (Object.keys(current).length === 0) {
      localStorage.removeItem(PENDING_SETTINGS_KEY);
    } else {
      localStorage.setItem(PENDING_SETTINGS_KEY, JSON.stringify(current));
    }
  } catch {
    // ignore
  }
}

