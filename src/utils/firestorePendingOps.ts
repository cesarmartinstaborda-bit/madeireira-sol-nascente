/**
 * Operações locais que ainda não foram confirmadas pelo Firestore, além da fila de upserts
 * de `firebaseSync.ts`: exclusões pendentes e restauração de backup pendente.
 *
 * Tudo fica no localStorage para sobreviver ao fechamento do app e só é removido depois da
 * confirmação do servidor. Sem isso, uma exclusão feita sem login voltava no próximo
 * snapshot, e uma restauração sem login perdia a fila antes de chegar à nuvem.
 */
const PENDING_DELETES_KEY = 'klabin_firestore_pending_deletes_v1';
const PENDING_RESTORE_KEY = 'klabin_firestore_pending_restore_v1';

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
 */
export function markPendingFirestoreRestore(scope?: FirestoreRestoreScope): void {
  try {
    const at = new Date().toISOString();
    localStorage.setItem(PENDING_RESTORE_KEY, scope ? JSON.stringify({ at, scope }) : at);
  } catch (error) {
    console.error('[Firestore] Falha ao registrar restauração pendente:', error);
  }
}

/**
 * Restauração pendente e seu escopo. O marcador antigo (só a data) e qualquer valor
 * ilegível valem para todas as coleções, que é o comportamento mais conservador conhecido.
 */
export function readPendingFirestoreRestore(): { pending: boolean; scope?: FirestoreRestoreScope } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PENDING_RESTORE_KEY);
  } catch {
    return { pending: false };
  }
  if (!raw) return { pending: false };
  try {
    const parsed = JSON.parse(raw);
    const scope = parsed?.scope;
    if (Array.isArray(scope?.collections) && Array.isArray(scope?.settingsFields)) {
      return {
        pending: true,
        scope: {
          collections: scope.collections.filter((c: unknown) => typeof c === 'string'),
          settingsFields: scope.settingsFields.filter((f: unknown) => typeof f === 'string'),
        },
      };
    }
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

export function clearPendingFirestoreRestore(): void {
  try {
    localStorage.removeItem(PENDING_RESTORE_KEY);
  } catch {
    // ignore
  }
}

export function hasPendingFirestoreRestore(): boolean {
  try {
    return Boolean(localStorage.getItem(PENDING_RESTORE_KEY));
  } catch {
    return false;
  }
}
