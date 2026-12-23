import type { KlabinDatabase } from '../../types';
import { sanitizeDatabase } from '../storage/sanitizeDatabase';

/** Identificador gravado em todo backup exportado a partir desta versão. */
export const BACKUP_FORMAT_ID = 'madeireira-sol-nascente/backup';
/** Versão do formato; sobe só quando a leitura de backups antigos precisar mudar. */
export const BACKUP_FORMAT_VERSION = 1;

/**
 * Limite de 10 MB para arquivos de backup. A base real ocupa algumas centenas de KB
 * e o maior item possível é o logotipo (até 2 MB, cerca de 2,7 MB em base64). Acima
 * disso o arquivo nem caberia no localStorage do Electron (cerca de 10 MB por origem),
 * que guarda o banco e as cópias automáticas.
 */
export const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024;

export type BackupCollectionKey =
  | 'Cargas'
  | 'Depositos_Klabin'
  | 'Clientes'
  | 'Vendas'
  | 'Produtos'
  | 'Motoristas'
  | 'MaoDeObra_Tickets';

export const BACKUP_COLLECTIONS: { key: BackupCollectionKey; label: string; firestore: string }[] = [
  { key: 'Cargas', label: 'Cargas Klabin', firestore: 'cargas' },
  { key: 'Depositos_Klabin', label: 'Depósitos Klabin', firestore: 'depositos' },
  { key: 'Clientes', label: 'Clientes', firestore: 'clientes' },
  { key: 'Vendas', label: 'Vendas', firestore: 'vendas' },
  { key: 'Produtos', label: 'Produtos', firestore: 'produtos' },
  { key: 'Motoristas', label: 'Motoristas', firestore: 'motoristas' },
  { key: 'MaoDeObra_Tickets', label: 'Mão de Obra', firestore: 'maoDeObraTickets' },
];

const MARKER_KEYS = ['backupFormat', 'backupFormatVersion', 'exportedAt'];
/** `Frete` é legado: aceito e restaurado se vier, mas não valida o arquivo sozinho. */
const KNOWN_TOP_LEVEL_KEYS = new Set<string>([
  ...BACKUP_COLLECTIONS.map((c) => c.key), 'Frete', 'appSettings', 'customLogo', ...MARKER_KEYS,
]);
const DRIVE_ENVELOPE_KEYS = new Set(['version', 'exportTimestamp', 'database', 'metadata']);

export interface ParsedBackup {
  /** Conteúdo do backup no nível do banco (já sem o envelope do Google Drive). */
  data: Record<string, unknown>;
  presentCollections: BackupCollectionKey[];
  hasMarker: boolean;
  exportedAt: string | null;
  warnings: string[];
}

export type BackupParseResult =
  | { ok: true; backup: ParsedBackup; error?: undefined }
  | { ok: false; error: string; backup?: undefined };

const fail = (error: string): BackupParseResult => ({ ok: false, error });

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Tamanho com duas casas, arredondado para cima: um arquivo acima do limite nunca aparece
 * com o mesmo número do limite (10.485.774 bytes viram "10,01", não "10").
 */
function formatMegabytes(bytes: number): string {
  const megabytes = Math.ceil((bytes / (1024 * 1024)) * 100) / 100;
  return megabytes.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Mensagem de recusa para arquivos acima do limite, ou `null` se o tamanho é aceito. */
export function checkBackupFileSize(bytes: number): string | null {
  if (bytes <= MAX_BACKUP_FILE_BYTES) return null;
  return `O arquivo tem ${formatMegabytes(bytes)} MB e passa do limite de 10 MB para backups.`;
}

/**
 * Acrescenta o marcador de formato e grava o logotipo explicitamente (nulo = logo padrão).
 * Só entram as coleções que existem em `db`: `sanitizeDatabase` cria listas vazias para as
 * ausentes, e uma cópia antiga sem Mão de Obra não pode afirmar que a coleção está vazia.
 */
export function withBackupMarker(db: KlabinDatabase, exportedAt: Date | string): Record<string, unknown> {
  const clean: Record<string, unknown> = { ...sanitizeDatabase(db) };
  for (const key of [...BACKUP_COLLECTIONS.map((c) => c.key), 'Frete']) {
    if (!Array.isArray((db as unknown as Record<string, unknown>)[key])) delete clean[key];
  }
  const date = new Date(exportedAt);
  return {
    backupFormat: BACKUP_FORMAT_ID,
    backupFormatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: Number.isNaN(date.getTime()) ? undefined : date.toISOString(),
    ...clean,
    customLogo: (clean.customLogo as string | undefined) ?? null,
  };
}

function unwrapDriveEnvelope(raw: Record<string, unknown>): Record<string, unknown> {
  const hasTopLevelCollection = BACKUP_COLLECTIONS.some((c) => c.key in raw);
  return !hasTopLevelCollection && isPlainObject(raw.database) ? raw.database : raw;
}

function checkMarker(data: Record<string, unknown>): string | null {
  if (data.backupFormat === undefined) return null;
  if (data.backupFormat !== BACKUP_FORMAT_ID) {
    return 'Este arquivo traz um identificador de formato que não é de backup do Madeireira Sol Nascente.';
  }
  const version = data.backupFormatVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return 'A versão de formato informada no backup é inválida.';
  }
  if (version > BACKUP_FORMAT_VERSION) {
    return 'Este backup foi gerado por uma versão mais nova do aplicativo e não pode ser restaurado aqui.';
  }
  return null;
}

function checkKnownTypes(data: Record<string, unknown>): string | null {
  for (const { key, label } of BACKUP_COLLECTIONS) {
    if (!(key in data)) continue;
    const value = data[key];
    if (!Array.isArray(value)) return `A coleção ${label} do arquivo não é uma lista de registros.`;
    if (!value.every(isPlainObject)) return `A coleção ${label} do arquivo contém itens que não são registros.`;
  }
  if ('Frete' in data && !Array.isArray(data.Frete)) return 'A lista Frete do arquivo não é uma lista.';
  if ('appSettings' in data && !isPlainObject(data.appSettings)) {
    return 'As configurações (appSettings) do arquivo têm formato inválido.';
  }
  if ('customLogo' in data && data.customLogo !== null && typeof data.customLogo !== 'string') {
    return 'O logotipo (customLogo) do arquivo tem formato inválido.';
  }
  return null;
}

/** Valida um objeto já lido de JSON. Nada é alterado: só confere e descreve o backup. */
export function inspectBackupObject(raw: unknown): BackupParseResult {
  if (!isPlainObject(raw)) return fail('O arquivo não contém um objeto de backup válido.');
  const data = unwrapDriveEnvelope(raw);
  const warnings: string[] = [];
  if (data !== raw) {
    for (const key of Object.keys(raw)) {
      if (!DRIVE_ENVELOPE_KEYS.has(key)) warnings.push(`Chave desconhecida ignorada: "${key}".`);
    }
  }

  const markerError = checkMarker(data);
  if (markerError) return fail(markerError);
  const typeError = checkKnownTypes(data);
  if (typeError) return fail(typeError);

  const presentCollections = BACKUP_COLLECTIONS.map((c) => c.key).filter((key) => key in data);
  if (presentCollections.length === 0) {
    return fail('O arquivo não traz nenhuma coleção de dados do aplicativo. Confira se escolheu o backup certo.');
  }

  for (const key of Object.keys(data)) {
    if (!KNOWN_TOP_LEVEL_KEYS.has(key)) warnings.push(`Chave desconhecida ignorada: "${key}".`);
  }

  const hasMarker = data.backupFormat === BACKUP_FORMAT_ID;
  const exportedAt = hasMarker && typeof data.exportedAt === 'string' && !Number.isNaN(Date.parse(data.exportedAt))
    ? data.exportedAt
    : null;

  return { ok: true, backup: { data, presentCollections, hasMarker, exportedAt, warnings } };
}

/** Lê o texto de um arquivo de backup: limite de tamanho, JSON e validação. */
export function parseBackupText(text: string): BackupParseResult {
  const sizeError = checkBackupFileSize(new TextEncoder().encode(text).length);
  if (sizeError) return fail(sizeError);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail('O arquivo não contém um JSON válido.');
  }
  return inspectBackupObject(raw);
}

/** Cópias automáticas internas são retratos completos do banco no momento da cópia. */
export function inspectAutoBackupEntry(entry: { data: KlabinDatabase; timestamp: string }): BackupParseResult {
  return inspectBackupObject(withBackupMarker(entry.data, entry.timestamp));
}
