import type { KlabinDatabase } from '../../types';
import type { FirestoreRestoreScope } from '../firestorePendingOps';
import { sanitizeDatabase } from '../storage/sanitizeDatabase';
import { BACKUP_COLLECTIONS, type BackupCollectionKey, isPlainObject, type ParsedBackup } from './backupFile';

/**
 * Unidades de configuração restauradas de forma independente: presente no backup,
 * vale a do backup; ausente, fica a atual. Cada unidade aponta os campos que ela
 * ocupa no documento `settings/global` do Firestore.
 */
const SETTINGS_UNITS = {
  company: ['appSettings.company', 'appSettings.companyName'],
  freightRatePerTon: ['appSettings.freightRatePerTon'],
  klabin: ['appSettings.klabin'],
  freight: ['appSettings.freight'],
  lockedMonths: ['appSettings.cycles.lockedMonths'],
  maoDeObra: ['appSettings.maoDeObra'],
  customLogo: ['customLogo'],
} as const;
type SettingsUnit = keyof typeof SETTINGS_UNITS;

const MONTH_KEY = /^\d{4}-\d{2}$/;

function presentSettingsUnits(data: Record<string, unknown>): Set<SettingsUnit> {
  const units = new Set<SettingsUnit>();
  const settings = isPlainObject(data.appSettings) ? data.appSettings : {};
  if (isPlainObject(settings.company) || typeof settings.companyName === 'string') units.add('company');
  const rate = settings.freightRatePerTon;
  if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) units.add('freightRatePerTon');
  if (isPlainObject(settings.klabin)) units.add('klabin');
  if (isPlainObject(settings.freight)) units.add('freight');
  if (isPlainObject(settings.cycles) && Array.isArray(settings.cycles.lockedMonths)) units.add('lockedMonths');
  if (isPlainObject(settings.maoDeObra)) units.add('maoDeObra');
  if ('customLogo' in data) units.add('customLogo');
  return units;
}

/**
 * Monta o banco restaurado: coleções presentes no backup (mesmo vazias) substituem as
 * atuais; coleções e configurações ausentes ficam como estão. Não grava nada.
 */
export function buildRestoredDatabase(current: KlabinDatabase, backup: ParsedBackup): KlabinDatabase {
  const { data } = backup;
  const merged: Record<string, unknown> = { ...current };
  for (const key of backup.presentCollections) merged[key] = data[key];
  if (Array.isArray(data.Frete)) merged.Frete = data.Frete;

  const units = presentSettingsUnits(data);
  const fromBackup = isPlainObject(data.appSettings) ? data.appSettings : {};
  const settings: Record<string, unknown> = { ...(current.appSettings || {}) };
  if (units.has('company')) {
    settings.company = fromBackup.company;
    settings.companyName = fromBackup.companyName;
  }
  for (const unit of ['freightRatePerTon', 'klabin', 'freight', 'maoDeObra'] as const) {
    if (units.has(unit)) settings[unit] = fromBackup[unit];
  }
  const backupCycles = isPlainObject(fromBackup.cycles) ? fromBackup.cycles : {};
  const lockedSource: unknown[] = units.has('lockedMonths')
    ? (backupCycles.lockedMonths as unknown[])
    : current.appSettings?.cycles?.lockedMonths || [];
  const lockedMonths = lockedSource.filter((m): m is string => typeof m === 'string' && MONTH_KEY.test(m));
  settings.cycles = { ...(current.appSettings?.cycles || {}), lockedMonths };
  merged.appSettings = settings;
  if (units.has('customLogo')) merged.customLogo = typeof data.customLogo === 'string' ? data.customLogo : undefined;

  const restored = sanitizeDatabase(merged);
  // sanitizeDatabase recorre à chave antiga `klabin_locked_months` quando a lista vem
  // vazia; aqui a lista vazia do backup é intencional e precisa prevalecer.
  restored.appSettings = { ...restored.appSettings, cycles: { ...restored.appSettings?.cycles, lockedMonths } };
  return restored;
}

/** O que a nuvem pode tocar: só as coleções e os campos de configuração presentes no backup. */
export function getCloudRestoreScope(backup: ParsedBackup): FirestoreRestoreScope {
  const collections = BACKUP_COLLECTIONS
    .filter((c) => backup.presentCollections.includes(c.key))
    .map((c) => c.firestore);
  const settingsFields = [...presentSettingsUnits(backup.data)].flatMap((unit) => [...SETTINGS_UNITS[unit]]);
  return { collections, settingsFields };
}

/**
 * Uma coleção que traz registros, mas nenhum válido, zeraria os dados atuais por engano
 * de formato: o backup é recusado em vez de restaurado.
 */
export function findFullyDiscardedCollection(backup: ParsedBackup, restored: KlabinDatabase): string | null {
  for (const { key, label } of BACKUP_COLLECTIONS) {
    if (!backup.presentCollections.includes(key)) continue;
    const raw = (backup.data[key] as unknown[]).length;
    if (raw > 0 && (restored[key] || []).length === 0) {
      return `A coleção ${label} do arquivo tem ${raw} registro(s), mas nenhum é válido. O backup foi recusado para não zerar esses dados.`;
    }
  }
  return null;
}

export type RestoreTrend = 'kept' | 'zero' | 'decrease' | 'increase' | 'same';

export interface RestoreSummaryRow {
  key: BackupCollectionKey;
  label: string;
  current: number;
  /** `null` quando a coleção não está no backup e será mantida. */
  backup: number | null;
  trend: RestoreTrend;
}

function trendOf(current: number, next: number | null): RestoreTrend {
  if (next === null) return 'kept';
  if (next === 0 && current > 0) return 'zero';
  if (next < current) return 'decrease';
  if (next > current) return 'increase';
  return 'same';
}

/** Contagens "atual → backup" para o diálogo de confirmação, mais os avisos do arquivo. */
export function summarizeRestore(
  current: KlabinDatabase,
  backup: ParsedBackup
): { rows: RestoreSummaryRow[]; warnings: string[]; blockingError: string | null } {
  const restored = buildRestoredDatabase(current, backup);
  const warnings = [...backup.warnings];
  const rows = BACKUP_COLLECTIONS.map(({ key, label }) => {
    const currentCount = (current[key] || []).length;
    const present = backup.presentCollections.includes(key);
    const next = present ? (restored[key] || []).length : null;
    if (present) {
      const discarded = (backup.data[key] as unknown[]).length - (next ?? 0);
      if (discarded > 0) warnings.push(`${discarded} registro(s) inválido(s) de ${label} serão descartados.`);
    }
    return { key, label, current: currentCount, backup: next, trend: trendOf(currentCount, next) };
  });
  return { rows, warnings, blockingError: findFullyDiscardedCollection(backup, restored) };
}

export type RestoreStatus = 'success' | 'cloud-pending' | 'failed';

export interface RestoreOutcome {
  status: RestoreStatus;
  message: string;
}

export interface RestoreDeps {
  current: KlabinDatabase;
  backup: ParsedBackup;
  /** Cópia de segurança do estado atual; `false` se não foi gravada. */
  createSafetyBackup: (db: KlabinDatabase) => boolean;
  /** Grava o banco restaurado neste computador; `false` se não foi gravado. */
  persist: (db: KlabinDatabase) => boolean;
  /** Mostra o banco restaurado na tela. */
  apply: (db: KlabinDatabase) => void;
  /** Sincroniza com a nuvem; esperada no máximo por `CLOUD_RESTORE_TIMEOUT_MS`. */
  syncCloud: (db: KlabinDatabase, scope: FirestoreRestoreScope) => Promise<{ success: boolean }>;
}

export const RESTORE_SUCCESS_MESSAGE = 'Backup restaurado com sucesso.';
export const RESTORE_CLOUD_PENDING_MESSAGE = 'Backup restaurado neste computador. A nuvem será atualizada no próximo login.';

/**
 * Quanto o diálogo espera a confirmação da nuvem: 20 s. A base real (poucas centenas de
 * registros) cabe em um lote e confirma em poucos segundos; 20 s cobrem uma conexão lenta
 * e o caso em que `navigator.onLine` diz conectado mas a internet não responde. O commit do
 * Firestore só se resolve com a confirmação do servidor, então sem limite o diálogo ficaria
 * preso. Ao estourar, a gravação local já terminou e a marca pendente continua gravada.
 */
export const CLOUD_RESTORE_TIMEOUT_MS = 20_000;

/** Espera a nuvem até o tempo limite; a sincronização segue em segundo plano depois disso. */
async function waitForCloud(start: () => Promise<{ success: boolean }>): Promise<{ success: boolean }> {
  let sync: Promise<{ success: boolean }>;
  try {
    sync = start().catch((error) => {
      console.error('[Backup] Falha ao sincronizar a restauração com a nuvem:', error);
      return { success: false };
    });
  } catch (error) {
    console.error('[Backup] Falha ao sincronizar a restauração com a nuvem:', error);
    return { success: false };
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<{ success: boolean }>((resolve) => {
    timer = setTimeout(() => resolve({ success: false }), CLOUD_RESTORE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([sync, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

const failed = (reason: string): RestoreOutcome => ({
  status: 'failed',
  message: `Restauração cancelada: ${reason} Nada foi alterado.`,
});

function succeeded(step: () => boolean): boolean {
  try {
    return step();
  } catch (error) {
    console.error('[Backup] Falha durante a restauração:', error);
    return false;
  }
}

/**
 * Restaura em ordem segura: monta, salva a cópia de segurança, grava localmente e só
 * então aplica e sincroniza. Qualquer falha antes da gravação local aborta sem mudar nada.
 */
export async function performRestore(deps: RestoreDeps): Promise<RestoreOutcome> {
  let restored: KlabinDatabase;
  try {
    restored = buildRestoredDatabase(deps.current, deps.backup);
  } catch (error) {
    console.error('[Backup] Falha ao montar o backup:', error);
    return failed('o conteúdo do backup não pôde ser montado.');
  }
  const discarded = findFullyDiscardedCollection(deps.backup, restored);
  if (discarded) return { status: 'failed', message: `${discarded} Nada foi alterado.` };
  if (!succeeded(() => deps.createSafetyBackup(deps.current))) {
    return failed('não foi possível salvar a cópia de segurança dos dados atuais.');
  }
  if (!succeeded(() => deps.persist(restored))) {
    return failed('não foi possível gravar os dados restaurados neste computador.');
  }
  deps.apply(restored);

  const cloud = await waitForCloud(() => deps.syncCloud(restored, getCloudRestoreScope(deps.backup)));
  return cloud.success
    ? { status: 'success', message: RESTORE_SUCCESS_MESSAGE }
    : { status: 'cloud-pending', message: RESTORE_CLOUD_PENDING_MESSAGE };
}
