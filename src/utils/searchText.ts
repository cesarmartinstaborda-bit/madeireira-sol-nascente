import { formatDateBR, formatLicensePlate, invoiceLabel } from './formatters';

/** Texto sem acento e em minúsculas: "José" e "jose" são a mesma busca. */
export function normalizeSearchText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** `true` quando o termo aparece em algum dos campos; termo vazio aceita tudo. */
export function matchesSearch(term: string, fields: unknown[]): boolean {
  const wanted = normalizeSearchText(term);
  return !wanted || fields.some((field) => normalizeSearchText(field).includes(wanted));
}

/** Uma placa como está gravada, sem pontuação, com hífen e com espaço: "abc1234", "abc-1234" e "abc 1234" acham a mesma. */
export function plateSearchFields(plate?: string): string[] {
  if (!plate) return [];
  const formatted = formatLicensePlate(plate);
  return [plate, plate.replace(/[^a-z0-9]/gi, ''), formatted, formatted.replace(/-/g, ' ')];
}

/** Uma nota como foi digitada e como a tela mostra ("NF 124"), também com espaço no lugar do hífen. */
export function invoiceSearchFields(invoiceNumber?: string): string[] {
  const label = invoiceLabel(invoiceNumber);
  return label ? [invoiceNumber!, label, label.replace(/-/g, ' ')] : [];
}

/** Uma data ISO nas duas formas em que o usuário a procura: 2026-12-10 e 10/12/2026. */
export function dateSearchFields(isoDate?: string): string[] {
  return isoDate ? [isoDate, formatDateBR(isoDate)] : [];
}
