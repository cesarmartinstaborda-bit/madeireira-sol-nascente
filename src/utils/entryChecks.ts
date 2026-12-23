import { formatDateBR, formatNumber, todayIsoDate } from './formatters';
import { normalizeSearchText } from './searchText';

/** Acima disso, a quantidade de uma única carga, venda ou ticket quase sempre foi digitada em kg. */
export const MAX_USUAL_TONS = 100;
const MAX_DAYS_AHEAD = 31;
const MAX_YEARS_BACK = 5;

const isTonUnit = (unit?: string) => !unit || ['t', 'ton', 'tons', 'tonelada', 'toneladas'].includes(normalizeSearchText(unit));

/** Aviso (não bloqueio) para quantidade em toneladas fora do comum. */
export function quantityWarning(quantity: number, unit?: string): string | null {
  if (!isTonUnit(unit) || !(quantity > MAX_USUAL_TONS)) return null;
  return `A quantidade é de ${formatNumber(quantity, 2)} toneladas. Confira se ela não foi digitada em quilos.`;
}

/** Aviso (não bloqueio) para data muito no futuro ou muito antiga, típica de ano digitado errado. */
export function dateWarning(isoDate: string, today: string = todayIsoDate()): string | null {
  const time = Date.parse(`${isoDate}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(time) || Number.isNaN(now)) return 'A data informada não é válida.';
  const days = (time - now) / 86_400_000;
  if (days > MAX_DAYS_AHEAD || days < -MAX_YEARS_BACK * 366) {
    return `A data é ${formatDateBR(isoDate)}. Confira se o dia, o mês e o ano estão certos.`;
  }
  return null;
}

/** Junta os avisos em uma pergunta única, ou `null` quando não há nada a confirmar. */
export function confirmationMessage(warnings: (string | null | undefined)[]): string | null {
  const found = warnings.filter((warning): warning is string => Boolean(warning));
  return found.length > 0 ? `${found.join(' ')} Deseja salvar mesmo assim?` : null;
}

const compact = (text?: string) => normalizeSearchText(text).replace(/[^a-z0-9]/g, '');

/** Nome sem acento, maiúscula ou espaço repetido. A pontuação conta: "Pinus 1.5" não é "Pinus 15". */
export const nameKey = (text?: string) => normalizeSearchText(text).replace(/\s+/g, ' ');

/** "ABC-1234" e "abc1234" são a mesma placa. Sem nenhum número ("SEM PLACA", "S/N", "XXX-0000") não é placa. */
export const plateKey = (text?: string) => (/[1-9]/.test(text || '') ? compact(text) : '');

/** Nota fiscal sem pontuação nem zeros à esquerda: "000.123" e "123" são a mesma nota. */
export const invoiceKey = (text?: string) => compact(text).replace(/^0+/, '');

/** Outro cadastro com o mesmo valor. Sem `key`, compara como nome. */
export function findDuplicate<T extends { id: string }>(
  list: T[] | undefined,
  value: string | undefined,
  read: (item: T) => string | undefined,
  ignoreId?: string,
  key: (text?: string) => string = nameKey
): T | undefined {
  const wanted = key(value);
  return wanted ? (list ?? []).find((item) => item.id !== ignoreId && key(read(item)) === wanted) : undefined;
}
