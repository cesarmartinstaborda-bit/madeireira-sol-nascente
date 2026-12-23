import { AppSettings, MaoDeObraLaborRate, MaoDeObraSettings, MaoDeObraTicketRecord, ProdutoRecord } from '../types';
import { formatBRL, normalizeIsoDate, normalizeIsoTimestamp, timestampToLocalDate } from './formatters';

/** Mão de obra: R$ 100/t até 16/11/2026 e R$ 110/t a partir de 17/11/2026. */
export const DEFAULT_LABOR_RATES: MaoDeObraLaborRate[] = [
  { from: '1900-01-01', ratePerTon: 100 },
  { from: '2026-11-17', ratePerTon: 110 },
];

export const TORA_NOT_CONFIGURED_MESSAGE = 'Defina o produto Tora e o preço dele em Mão de Obra → Cadastro.';

// `toPrecision` desfaz o resíduo binário antes de arredondar (mesma técnica do restante do app).
export function roundCents(value: number): number {
  return Math.round(parseFloat((value * 100).toPrecision(12))) / 100;
}

function toNullableText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** Faixas de vigência válidas, ordenadas; sem faixa válida usa o padrão. */
export function getLaborRates(settings?: MaoDeObraSettings | null): MaoDeObraLaborRate[] {
  const valid = (settings?.laborRates || [])
    .map((r) => ({ from: typeof r?.from === 'string' ? r.from.trim() : '', ratePerTon: Number(r?.ratePerTon) }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.from) && Number.isFinite(r.ratePerTon) && r.ratePerTon >= 0)
    .sort((a, b) => a.from.localeCompare(b.from));
  return valid.length > 0 ? valid : DEFAULT_LABOR_RATES;
}

/** Valor/t de mão de obra vigente na data (última faixa cujo início é <= data). */
export function getLaborRateForDate(settings: MaoDeObraSettings | null | undefined, date: string): number {
  const rates = getLaborRates(settings);
  let rate = rates[0].ratePerTon;
  for (const r of rates) if (r.from <= date) rate = r.ratePerTon;
  return rate;
}

/** Preço atual da tora no catálogo (`referencePrice` do produto configurado), ou `null` se não houver. */
export function getToraPricePerTon(
  settings: MaoDeObraSettings | null | undefined,
  produtos: ProdutoRecord[] | undefined
): number | null {
  const id = settings?.toraProductId;
  if (!id) return null;
  const price = Number((produtos || []).find((p) => p.id === id)?.referencePrice);
  return Number.isFinite(price) && price > 0 ? price : null;
}

export function normalizeTicket(ticket: string | null | undefined): string | null {
  const text = typeof ticket === 'string' ? ticket.trim() : '';
  return text || null;
}

/** Outro lançamento com o mesmo ticket (sem diferenciar maiúsculas); ticket vazio nunca repete. */
export function findDuplicateTicket(
  tickets: MaoDeObraTicketRecord[],
  ticket: string | null | undefined,
  ignoreId?: string
): MaoDeObraTicketRecord | undefined {
  const key = normalizeTicket(ticket)?.toLowerCase();
  if (!key) return undefined;
  return tickets.find((t) => t.id !== ignoreId && normalizeTicket(t.ticket)?.toLowerCase() === key);
}

/** kg inteiros para toneladas (17.460 kg = 17,46 t); o peso do ticket é sempre em kg inteiros. */
export function weightKgToTons(kg: number): number {
  return Math.round(kg) / 1000;
}

/** Toneladas × preço por tonelada, arredondado em centavos. */
export function calcMaoDeObraTotal(quantityTons: number, pricePerTon: number): number {
  return roundCents(quantityTons * pricePerTon);
}

export interface TicketPricing {
  pricePerTon: number;
  laborPerTon: number;
  toraPerTon: number;
  priceManual: boolean;
}

/** Sem `strict` no tsconfig a união discriminada não estreita: os dois campos existem sempre. */
export interface PricingResult {
  ok: boolean;
  pricing: TicketPricing | null;
  error: string;
}

const pricingOk = (pricing: TicketPricing): PricingResult => ({ ok: true, pricing, error: '' });
const pricingError = (error: string): PricingResult => ({ ok: false, pricing: null, error });

/**
 * Preço de um lançamento novo. A mão de obra vem da vigência na data do ticket; a tora, do catálogo
 * (nunca assume R$ 0). Com valor/t manual, a tora fica no preço do catálogo e o desconto sai da mão de obra.
 */
export function computeTicketPricing(input: {
  date: string;
  isTora: boolean;
  manualPricePerTon?: number | null;
  settings?: MaoDeObraSettings | null;
  produtos?: ProdutoRecord[];
}): PricingResult {
  let toraPerTon = 0;
  if (input.isTora) {
    const tora = getToraPricePerTon(input.settings, input.produtos);
    if (tora === null) return pricingError(TORA_NOT_CONFIGURED_MESSAGE);
    toraPerTon = tora;
  }
  const manual = input.manualPricePerTon;
  if (manual !== null && manual !== undefined) {
    if (!Number.isFinite(manual) || manual <= 0) return pricingError('Informe um valor por tonelada maior que zero.');
    if (manual < toraPerTon) {
      return pricingError(`O valor por tonelada não pode ser menor que o preço da tora (${formatBRL(toraPerTon)}).`);
    }
    return pricingOk({ pricePerTon: roundCents(manual), laborPerTon: roundCents(manual - toraPerTon), toraPerTon, priceManual: true });
  }
  const laborPerTon = getLaborRateForDate(input.settings, input.date);
  return pricingOk({ pricePerTon: roundCents(laborPerTon + toraPerTon), laborPerTon, toraPerTon, priceManual: false });
}

/** Normaliza lançamentos salvos por qualquer versão; descarta registros sem id, data ou toneladas válidas. */
export function sanitizeMaoDeObraTickets(raw: unknown): MaoDeObraTicketRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: MaoDeObraTicketRecord[] = [];
  for (const r of raw as any[]) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id.trim()) continue;
    const quantityTons = Number(r.quantityTons);
    const pricePerTon = Number(r.pricePerTon);
    if (!Number.isFinite(quantityTons) || quantityTons <= 0 || !Number.isFinite(pricePerTon) || pricePerTon < 0) continue;
    const status = r.status === 'PAID' ? 'PAID' : 'PENDING';
    const isTora = r.isTora === true;
    const toraPerTon = isTora ? Math.min(toNullableNumber(r.toraPerTon) ?? 0, pricePerTon) : 0;
    const createdAt = normalizeIsoTimestamp(r.createdAt || r.date);
    out.push({
      id: r.id.trim(),
      date: normalizeIsoDate(r.date),
      ticket: normalizeTicket(r.ticket),
      weightKg: toNullableNumber(r.weightKg),
      quantityTons,
      isTora,
      status,
      paidAt: status === 'PAID' && toNullableText(r.paidAt) ? normalizeIsoTimestamp(String(r.paidAt)) : null,
      clientName: toNullableText(r.clientName),
      pricePerTon,
      laborPerTon: toNullableNumber(r.laborPerTon) ?? roundCents(pricePerTon - toraPerTon),
      toraPerTon,
      priceManual: r.priceManual === true,
      totalValue: toNullableNumber(r.totalValue) ?? calcMaoDeObraTotal(quantityTons, pricePerTon),
      notes: toNullableText(r.notes),
      createdAt,
      updatedAt: normalizeIsoTimestamp(r.updatedAt || createdAt),
    });
  }
  return out;
}

/**
 * Lê um número digitado no padrão brasileiro ("12", "12,5", "1.234,567", "1.500").
 * Ponto em grupos de três dígitos é milhar, como no campo de valor; vazio = `null`;
 * texto inválido ou negativo = `NaN`.
 */
export function parseDecimalBR(text: string): number | null {
  const clean = text.trim().replace(/R\$/gi, '').replace(/\s/g, '');
  if (!clean) return null;
  if (!/^\d[\d.,]*$/.test(clean)) return NaN;
  const normalized = clean.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(clean)
    ? clean.replace(/\./g, '').replace(',', '.')
    : clean;
  if ((normalized.match(/\./g) || []).length > 1) return NaN;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/** Formata para edição em campo de texto, sem milhar, para reler exatamente o mesmo número. */
export function formatDecimalInput(value: number | null, maxDecimals = 2): string {
  if (value === null) return '';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
    useGrouping: false,
  }).format(value);
}

export function formatTons(value: number | null): string {
  if (value === null) return '-';
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(value);
}

/** Valor ausente aparece como travessão, nunca como R$ 0,00. */
export function formatOptionalBRL(value: number | null): string {
  return value === null ? '-' : formatBRL(value);
}

export interface MaoDeObraTotals {
  tons: number;
  total: number;
  /** Falta receber: soma dos lançamentos em aberto, de qualquer tipo. */
  open: number;
  paid: number;
  labor: number;
  tora: number;
  count: number;
}

/** Totais de uma lista. Mão de obra = toneladas × mão de obra/t; tora = o restante do total. */
export function sumMaoDeObra(records: MaoDeObraTicketRecord[]): MaoDeObraTotals {
  let tons = 0;
  let total = 0;
  let open = 0;
  let labor = 0;
  for (const r of records) {
    tons += r.quantityTons;
    total += r.totalValue;
    if (r.status !== 'PAID') open += r.totalValue;
    labor += r.isTora ? calcMaoDeObraTotal(r.quantityTons, r.laborPerTon) : r.totalValue;
  }
  const totalR = roundCents(total);
  const laborR = roundCents(labor);
  return {
    tons: Math.round(tons * 1000) / 1000,
    total: totalR,
    open: roundCents(open),
    paid: roundCents(total - open),
    labor: laborR,
    tora: roundCents(totalR - laborR),
    count: records.length,
  };
}

export function getSettings(appSettings?: AppSettings): MaoDeObraSettings {
  return appSettings?.maoDeObra || {};
}

export function filterTicketsByStatus(records: MaoDeObraTicketRecord[], filter: 'OPEN' | 'PAID' | 'ALL') {
  if (filter === 'OPEN') return records.filter((r) => r.status !== 'PAID');
  if (filter === 'PAID') return records.filter((r) => r.status === 'PAID');
  return records;
}

/**
 * Preço de um lançamento editado. Mudar a data ou a quantidade nunca recalcula o R$/t gravado.
 * Só muda se a tora foi marcada/desmarcada ou se o R$/t foi ajustado à mão.
 */
export function repriceTicketForEdit(
  original: MaoDeObraTicketRecord,
  change: { isTora: boolean; manualPricePerTon: number | null },
  settings: MaoDeObraSettings | null | undefined,
  produtos: ProdutoRecord[] | undefined
): PricingResult {
  const toraChanged = change.isTora !== original.isTora;
  if (!toraChanged && change.manualPricePerTon === null) {
    return pricingOk({
      pricePerTon: original.pricePerTon,
      laborPerTon: original.laborPerTon,
      toraPerTon: original.toraPerTon,
      priceManual: original.priceManual,
    });
  }
  let toraPerTon = 0;
  if (change.isTora) {
    if (original.isTora) toraPerTon = original.toraPerTon;
    else {
      const current = getToraPricePerTon(settings, produtos);
      if (current === null) return pricingError(TORA_NOT_CONFIGURED_MESSAGE);
      toraPerTon = current;
    }
  }
  const price = change.manualPricePerTon ?? roundCents(original.laborPerTon + toraPerTon);
  if (!Number.isFinite(price) || price <= 0) return pricingError('Informe um valor por tonelada maior que zero.');
  if (price < toraPerTon) {
    return pricingError(`O valor por tonelada não pode ser menor que o preço da tora (${formatBRL(toraPerTon)}).`);
  }
  return pricingOk({
    pricePerTon: roundCents(price),
    laborPerTon: roundCents(price - toraPerTon),
    toraPerTon,
    priceManual: change.manualPricePerTon !== null ? true : original.priceManual,
  });
}

/** Configurações do módulo vindas de qualquer versão: mantém só campos válidos. */
export function sanitizeMaoDeObraSettings(raw: any): MaoDeObraSettings {
  const out: MaoDeObraSettings = {};
  const clientName = toNullableText(raw?.clientName);
  if (clientName) out.clientName = clientName;
  out.toraProductId = toNullableText(raw?.toraProductId);
  if (Array.isArray(raw?.laborRates)) {
    const rates = getLaborRates({ laborRates: raw.laborRates });
    if (rates !== DEFAULT_LABOR_RATES) out.laborRates = rates;
  }
  return out;
}

export const MAO_DE_OBRA_CSV_COLUMNS: { key: keyof MaoDeObraCsvRow; label: string }[] = [
  { key: 'date', label: 'Data' },
  { key: 'ticket', label: 'Ticket' },
  { key: 'weightKg', label: 'Peso Líquido (kg)' },
  { key: 'quantityTons', label: 'Toneladas' },
  { key: 'type', label: 'Tipo' },
  { key: 'laborPerTon', label: 'Mão de Obra/t (R$)' },
  { key: 'toraPerTon', label: 'Tora/t (R$)' },
  { key: 'pricePerTon', label: 'Valor/t (R$)' },
  { key: 'totalValue', label: 'Valor Total (R$)' },
  { key: 'status', label: 'Situação' },
  { key: 'paidAt', label: 'Pago em' },
  { key: 'clientName', label: 'Cliente' },
  { key: 'notes', label: 'Observações' },
];

export interface MaoDeObraCsvRow {
  date: string;
  ticket: string;
  weightKg: string | number;
  quantityTons: number;
  type: string;
  laborPerTon: number;
  toraPerTon: number;
  pricePerTon: number;
  totalValue: number;
  status: string;
  paidAt: string;
  clientName: string;
  notes: string;
}

/** Linhas legíveis para exportação CSV (tipo e situação por extenso). */
export function maoDeObraCsvRows(tickets: MaoDeObraTicketRecord[] | undefined): MaoDeObraCsvRow[] {
  return (tickets || []).map((t) => ({
    date: t.date,
    ticket: t.ticket || '',
    weightKg: t.weightKg ?? '',
    quantityTons: t.quantityTons,
    type: t.isTora ? 'Tora' : 'Só mão de obra',
    laborPerTon: t.laborPerTon,
    toraPerTon: t.toraPerTon,
    pricePerTon: t.pricePerTon,
    totalValue: t.totalValue,
    status: t.status === 'PAID' ? 'Pago' : 'Pendente',
    paidAt: t.paidAt ? timestampToLocalDate(t.paidAt) : '',
    clientName: t.clientName || '',
    notes: t.notes || '',
  }));
}

export interface OpenTicketsReport {
  rows: { date: string; ticket: string | null; tonsText: string; totalValue: number }[];
  total: number;
  tons: number;
  tonsText: string;
}

/** Dados do relatório dos lançamentos em aberto (mais antigos primeiro), usados no PNG e no PDF. */
export function buildOpenTicketsReport(tickets: MaoDeObraTicketRecord[]): OpenTicketsReport {
  const open = tickets
    .filter((t) => t.status !== 'PAID')
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const totals = sumMaoDeObra(open);
  return {
    rows: open.map((t) => ({ date: t.date, ticket: t.ticket, tonsText: `${formatTons(t.quantityTons)} t`, totalValue: t.totalValue })),
    total: totals.total,
    tons: totals.tons,
    tonsText: `${formatTons(totals.tons)} t`,
  };
}
