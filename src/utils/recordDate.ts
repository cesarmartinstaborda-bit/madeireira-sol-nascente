import { dateValueToEpoch } from './dateSorting';
import { normalizeIsoDate, timestampToLocalDate } from './formatters';

/** Data fixa e visivelmente errada para lançamento sem nenhuma data: conta no saldo e pede correção. */
const MISSING_DATE = '2000-01-01';

/**
 * Data do lançamento ou, sem ela, o dia da criação ou da última alteração. Nunca o dia da leitura:
 * um documento da nuvem sem data trocaria de mês sozinho, até para fora de um mês trancado.
 */
export function recordDate(record: { date?: unknown; createdAt?: unknown; updatedAt?: unknown }): string {
  const isDate = (value: unknown): value is string =>
    typeof value === 'string' && (/^\s*\d{4}-\d{2}-\d{2}/.test(value) || dateValueToEpoch(value) !== null);
  if (isDate(record.date)) return normalizeIsoDate(record.date);
  const timestamp = [record.createdAt, record.updatedAt].find(isDate);
  return timestamp ? normalizeIsoDate(timestampToLocalDate(timestamp.trim())) : MISSING_DATE;
}
