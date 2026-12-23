import { formatDateBR } from './formatters';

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

/** Uma data ISO nas duas formas em que o usuário a procura: 2026-12-10 e 10/12/2026. */
export function dateSearchFields(isoDate?: string): string[] {
  return isoDate ? [isoDate, formatDateBR(isoDate)] : [];
}
