import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsPDF } from 'jspdf';
import type { CargaRecord, MaoDeObraTicketRecord, MotoristaRecord, VendaRecord } from '../types';

(jsPDF.API as unknown as { save: () => void }).save = function noopSave() {};

/** Tabelas como o autoTable as montou: alinhamento e quebra de linha finais de cada célula. */
const tables: any[] = [];
vi.mock('jspdf-autotable', async (importOriginal) => {
  const original = await importOriginal<typeof import('jspdf-autotable')>();
  return {
    ...original,
    default: (doc: any, options: any) => {
      original.default(doc, options);
      tables.push(doc.lastAutoTable);
    },
  };
});

const { generateClientPendingPdf, generateDriverPendingPdf, generateKlabinStatementPdf } = await import('../utils/pdfGenerator');
const { generateMaoDeObraOpenPdf } = await import('../utils/pdf/maoDeObra');

const appSettings = { company: { name: 'Madeireira Sol Nascente' }, freightRatePerTon: 15 };
const motoristas: MotoristaRecord[] = [{ id: 'm1', name: 'João Silva', licensePlate: 'ABC-1234' }];
const many = <T,>(make: (i: number) => T): T[] => Array.from({ length: 45 }, (_, i) => make(i));
const day = (i: number) => `2026-${i < 28 ? '11' : '12'}-${String((i % 28) + 1).padStart(2, '0')}`;

const cargas = many((i) => ({
  id: `c${i}`, date: day(i), product: 'Eucalipto', quantityTons: 40, valuePerTon: 1000, totalValue: 400000, driverId: 'm1',
  freightPayable: true, freightCost: 600, freightStatus: 'PENDING', deductFromBalance: true,
})) as CargaRecord[];
const vendas = many((i) => ({
  id: `v${i}`, date: day(i), clientId: 'x', clientName: 'Cliente X', product: 'Pinus', quantity: 40, unitPrice: 1000, totalValue: 40000,
  status: 'PENDING', notes: '', createdAt: `${day(i)}T00:00:00Z`,
})) as VendaRecord[];
const tickets = many((i) => ({
  id: `t${i}`, date: day(i), ticket: `A-${i}`, weightKg: null, quantityTons: 40, isTora: false, status: 'PENDING', paidAt: null, clientName: null,
  pricePerTon: 110, laborPerTon: 110, toraPerTon: 0, priceManual: false, totalValue: 44000, notes: null, createdAt: '', updatedAt: '',
})) as MaoDeObraTicketRecord[];

const reports: [string, () => boolean][] = [
  ['cobrança do cliente', () => generateClientPendingPdf({ client: { id: 'x', name: 'Cliente X' }, vendas, appSettings })],
  ['fretes do motorista', () => generateDriverPendingPdf({ driver: { id: 'm1', name: 'João Silva' }, cargas, motoristas, appSettings })],
  ['extrato Klabin', () => generateKlabinStatementPdf({ depositos: [], cargas, appSettings })],
  ['mão de obra', () => generateMaoDeObraOpenPdf(tickets, appSettings)],
];

beforeEach(() => { tables.length = 0; });

describe.each(reports)('PDF de %s', (_name, generate) => {
  it('mostra o total só na última página e alinha título, valores e total', () => {
    expect(generate()).toBe(true);
    const [table] = tables;
    expect(table.pageNumber).toBeGreaterThan(1);
    expect(table.settings.showFoot).toBe('lastPage');

    const last = table.columns.length - 1;
    for (const row of [table.head[0], table.body[0], table.foot[0]]) expect(row.cells[last].styles.halign).toBe('right');
    for (const { index } of table.columns) {
      expect(table.head[0].cells[index].styles.halign).toBe(table.body[0].cells[index].styles.halign);
    }
    const padding = (row: any) => row.cells[last].padding('right');
    expect(padding(table.foot[0])).toBe(padding(table.body[0]));
    // Rótulo e valor do total em uma linha só.
    for (const cell of Object.values<any>(table.foot[0].cells)) expect(cell.text).toHaveLength(1);
  }, 20_000);
});

describe('Extrato Klabin', () => {
  it('não tem a coluna Entrada e mostra a nota fiscal da carga', () => {
    const [a, b, c] = cargas;
    generateKlabinStatementPdf({
      depositos: [{ id: 'd1', date: '2026-11-01', value: 5000 }],
      cargas: [{ ...a, invoiceNumber: '123' }, { ...b, invoiceNumber: 'NF-900022' }, { ...c, invoiceNumber: '' }],
      appSettings,
    });
    expect(tables[0].head[0].raw).toEqual(['Data', 'Movimento', 'Descrição', 'Saída']);
    expect(tables[0].body.map((row: any) => row.raw[2])).toEqual(['Eucalipto', 'Eucalipto - NF-900022', 'Eucalipto - NF 123']);
  }, 20_000);
});
