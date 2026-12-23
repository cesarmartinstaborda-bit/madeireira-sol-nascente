import { KlabinDatabase } from '../types';
import { initialKlabinData } from '../data/initialData';
import { sanitizeDatabase } from './storage/sanitizeDatabase';
import { withBackupMarker } from './backup/backupFile';
import { clearPendingFirestoreRestore } from './firestorePendingOps';
import { todayIsoDate } from './formatters';
export { sanitizeDatabase } from './storage/sanitizeDatabase';

const STORAGE_KEY = 'klabin_base_app_database_v1';
const AUTO_BACKUPS_KEY = 'klabin_base_app_auto_backups_v1';
const CORRUPTED_KEY = 'klabin_base_app_database_corrupted_v1';

export interface AutoBackupEntry {
  filename: string;
  timestamp: string;
  data: KlabinDatabase;
}

/**
 * Returns list of auto backups stored in localStorage (max 5, newest first).
 * If localStorage has more than 5 backups, immediately prunes and persists the 5 most recent.
 */
export function getAutoBackups(): AutoBackupEntry[] {
  try {
    const raw = localStorage.getItem(AUTO_BACKUPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    // Sort by timestamp descending if needed (newest first)
    const sorted = [...parsed].sort((a, b) => {
      const timeA = new Date(a.timestamp || 0).getTime();
      const timeB = new Date(b.timestamp || 0).getTime();
      return timeB - timeA;
    });

    // Enforce strict limit of 5 and write back to localStorage if was > 5
    if (sorted.length > 5 || parsed.length > 5) {
      const trimmed = sorted.slice(0, 5);
      localStorage.setItem(AUTO_BACKUPS_KEY, JSON.stringify(trimmed));
      return trimmed;
    }

    return sorted;
  } catch (err) {
    console.error('Failed to parse auto backups:', err);
    return [];
  }
}

/**
 * Generates standard backup filename: Madeireira_Backup_YYYY-MM-DD_HHmm.json
 */
export function formatBackupFilename(date: Date = new Date()): string {
  const YYYY = date.getFullYear();
  const MM = String(date.getMonth() + 1).padStart(2, '0');
  const DD = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `Madeireira_Backup_${YYYY}-${MM}-${DD}_${hh}${mm}.json`;
}

/**
 * Produces a canonical string representation of database entities for reliable change detection
 */
function getCanonicalDatabaseString(db: KlabinDatabase): string {
  const clean = sanitizeDatabase(db);
  return JSON.stringify({
    appSettings: clean.appSettings,
    customLogo: clean.customLogo,
    Cargas: clean.Cargas,
    Depositos_Klabin: clean.Depositos_Klabin,
    Clientes: clean.Clientes,
    Vendas: clean.Vendas,
    Produtos: clean.Produtos,
    Motoristas: clean.Motoristas,
    MaoDeObra_Tickets: clean.MaoDeObra_Tickets,
  });
}

/**
 * Minimum wall-clock gap between two auto-backups. Auto-backup serializes the
 * whole database several times (plus the up-to-5 backup array), so running it on
 * every single mutation froze the UI on large bases. Explicit callers that need
 * an immediate snapshot pass `force: true`.
 */
export const AUTO_BACKUP_MIN_INTERVAL_MS = 90_000;
let lastAutoBackupAt = 0;

/**
 * Saves a timestamped backup copy and maintains only the last 5 backups.
 * Throttled to at most one write per AUTO_BACKUP_MIN_INTERVAL_MS unless forced.
 * Prevents duplicate backups when state is identical to the latest backup.
 * Returns `false` only when the copy could not be written; a skipped duplicate or a
 * throttled call returns `true` because an equal copy already exists or none was due.
 */
export function createAutoBackup(cleanData: KlabinDatabase, options: { force?: boolean } = {}): boolean {
  try {
    const nowMs = Date.now();
    if (!options.force && nowMs - lastAutoBackupAt < AUTO_BACKUP_MIN_INTERVAL_MS) {
      return true;
    }
    lastAutoBackupAt = nowMs;

    const clean = sanitizeDatabase(cleanData);
    const currentBackups = getAutoBackups();
    const currentCanonical = getCanonicalDatabaseString(clean);

    // Avoid creating duplicate backup if most recent backup is identical
    if (currentBackups.length > 0) {
      const latestCanonical = getCanonicalDatabaseString(currentBackups[0].data);
      if (latestCanonical === currentCanonical) {
        return true;
      }
    }

    const now = new Date();
    const filename = formatBackupFilename(now);
    const newEntry: AutoBackupEntry = {
      filename,
      timestamp: now.toISOString(),
      data: clean,
    };

    // Prepend new entry, remove any collision by same filename, keep strictly max 5
    const updatedBackups = [newEntry, ...currentBackups.filter((b) => b.filename !== filename)].slice(0, 5);

    localStorage.setItem(AUTO_BACKUPS_KEY, JSON.stringify(updatedBackups));
    return true;
  } catch (error) {
    console.error('Failed to create automatic backup:', error);
    return false;
  }
}

export interface BackupValidationResult {
  isValid: boolean;
  sanitizedDb?: KlabinDatabase;
  errorMessage?: string;
  warnings?: string[];
}

export function validateAndSanitizeBackupJSON(parsed: any): BackupValidationResult {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      isValid: false,
      errorMessage: 'O arquivo JSON importado não contém um objeto de dados válido.',
    };
  }

  const warnings: string[] = [];

  // Core entities check & fallback
  const coreEntities = ['Cargas', 'Depositos_Klabin', 'Clientes', 'Vendas', 'Produtos', 'Motoristas'];
  for (const entity of coreEntities) {
    if (!Array.isArray(parsed[entity])) {
      parsed[entity] = [];
      warnings.push(`Propriedade "${entity}" não encontrada. Inicializada como lista vazia [].`);
    }
  }

  const sanitizedDb = sanitizeDatabase(parsed);

  const initialCargasCount = parsed.Cargas.length;
  const cleanCargasCount = sanitizedDb.Cargas.length;
  if (initialCargasCount > cleanCargasCount) {
    warnings.push(`${initialCargasCount - cleanCargasCount} registro(s) fantasma/corrompido(s) de Cargas foram removido(s).`);
  }

  return {
    isValid: true,
    sanitizedDb,
    warnings,
  };
}

let loadIssue: string | null = null;

/** Aviso ao usuário quando o banco local não pôde ser lido na abertura; `null` no caso normal. */
export function getDatabaseLoadIssue(): string | null {
  return loadIssue;
}

/**
 * Banco local ilegível: guarda o conteúdo original, volta para o backup automático mais recente
 * e, sem backup, abre vazio. Os dados de demonstração nunca entram no lugar de dados reais.
 */
function recoverUnreadableDatabase(raw: string): KlabinDatabase {
  try {
    localStorage.setItem(CORRUPTED_KEY, raw);
  } catch (error) {
    console.error('Failed to keep a copy of the unreadable database:', error);
  }
  // Uma restauração pendente reenviaria este estado (antigo ou vazio) por cima da nuvem inteira.
  clearPendingFirestoreRestore();
  const [latest] = getAutoBackups();
  if (latest?.data) {
    loadIssue = `Os dados salvos neste computador estavam ilegíveis. Foi recuperado o backup automático de ${new Date(latest.timestamp).toLocaleString('pt-BR')}. Confira os últimos lançamentos.`;
    return sanitizeDatabase(latest.data);
  }
  loadIssue = 'Os dados salvos neste computador estavam ilegíveis e não havia backup automático. Se a sincronização estiver ativa, os dados voltam da nuvem. Se não voltarem, restaure um backup em Configurações.';
  return sanitizeDatabase({} as KlabinDatabase);
}

export function loadDatabase(): KlabinDatabase {
  loadIssue = null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const defaultClean = sanitizeDatabase(initialKlabinData);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(defaultClean));
      return defaultClean;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Conteúdo inesperado no banco local.');
    return sanitizeDatabase(parsed);
  } catch (error) {
    console.error('Failed to load database from localStorage:', error);
    return raw ? recoverUnreadableDatabase(raw) : sanitizeDatabase(initialKlabinData);
  }
}


/** Returns `false` when the database could not be written to localStorage. */
export function saveDatabase(
  data: KlabinDatabase,
  options: { createBackup?: boolean } = {}
): boolean {
  try {
    const clean = sanitizeDatabase(data);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    if (options.createBackup) {
      createAutoBackup(clean);
    }
    return true;
  } catch (error) {
    console.error('Failed to save database to localStorage:', error);
    return false;
  }
}

export function resetDatabaseToDefault(): KlabinDatabase {
  const defaultClean = sanitizeDatabase(initialKlabinData);
  saveDatabase(defaultClean, { createBackup: false });
  return defaultClean;
}

/**
 * Downloads the exact content and filename of a specific historical backup entry
 */
export function downloadBackupEntry(backup: AutoBackupEntry): void {
  const jsonStr = JSON.stringify(withBackupMarker(backup.data, backup.timestamp), null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = backup.filename || formatBackupFilename(new Date(backup.timestamp));
  a.click();
  URL.revokeObjectURL(url);
}

export function exportDatabaseJSON(data: KlabinDatabase): void {
  // Clean & normalize core entities for JSON export with standard Madeireira filename
  const jsonStr = JSON.stringify(withBackupMarker(data, new Date()), null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = formatBackupFilename(new Date());
  a.click();
  URL.revokeObjectURL(url);
}

export function generateCSVString<T extends Record<string, any>>(
  records: T[],
  columns: { key: keyof T; label: string }[]
): string {
  if (!records || records.length === 0) return '';

  const headers = columns.map((col) => `"${col.label}"`).join(',');
  const rows = records.map((record) => {
    return columns
      .map((col) => {
        const rawVal = record[col.key];
        const val = rawVal === undefined || rawVal === null ? '' : rawVal;
        const strVal = String(val).replace(/"/g, '""');
        return `"${strVal}"`;
      })
      .join(',');
  });

  return '\uFEFF' + [headers, ...rows].join('\n');
}

export function exportTableCSV<T extends Record<string, any>>(
  tableName: string,
  records: T[],
  columns: { key: keyof T; label: string }[]
): void {
  if (!records || records.length === 0) return;

  const csvContent = generateCSVString(records, columns);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Klabin_${tableName}_${todayIsoDate()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
