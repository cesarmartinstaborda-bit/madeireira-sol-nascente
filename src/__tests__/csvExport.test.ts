import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportActiveTable } from '../utils/exports/exportActiveTable';
import { buildDriveCSVExports } from '../utils/exports/driveCSVExports';
import { computeDashboardMetrics } from '../utils/dashboard/computedMetrics';
import { exportTableCSV, generateCSVString } from '../utils/storage';
import type { KlabinDatabase, MaoDeObraTicketRecord, TableType } from '../types';
import { regressionDatabase } from './fixtures/regressionDatabase';

/** Leitor de CSV no padrão brasileiro (; e aspas), independente do gerador. */
function parseCSV(csv: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const text = csv.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ';') { rows[rows.length - 1].push(cell); cell = ''; }
    else if (ch === '\r' && text[i + 1] === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); i++; }
    else cell += ch;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}
const asObjects = (csv: string) => {
  const [header, ...rows] = parseCSV(csv);
  return rows.map((row) => {
    expect(row).toHaveLength(header.length);
    return Object.fromEntries(header.map((label, i) => [label, row[i]]));
  });
};
const cell = (key: string, value: unknown) => parseCSV(generateCSVString([{ [key]: value }], [{ key, label: 'X' }]))[1][0];

let files: { name: string; blob: Blob }[] = [];
beforeEach(() => {
  files = [];
  let blob: Blob;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { blob = b; return 'blob:teste'; }, revokeObjectURL: () => {} }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { files.push({ name: this.download, blob }); });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const readBlob = (blob: Blob) => new Promise<string>((resolve) => {
  const reader = new FileReader();
  // readAsText descartaria o BOM; aqui ele importa.
  reader.onload = () => resolve(new TextDecoder('utf-8', { ignoreBOM: true }).decode(reader.result as ArrayBuffer));
  reader.readAsArrayBuffer(blob);
});
const run = (table: TableType, db: KlabinDatabase, sub: 'CARGAS' | 'DEPOSITOS' = 'CARGAS') =>
  exportActiveTable(table, sub, db, computeDashboardMetrics(db));

describe('formato brasileiro do CSV', () => {
  it('usa BOM, ponto e vírgula, CRLF e escapa aspas, separador e quebra de linha', () => {
    const csv = generateCSVString([{ a: 'x;"y"\nz', b: 1 }, { a: null, b: undefined }], [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]);
    expect(csv).toBe('\uFEFFA;B\r\n"x;""y""\nz";1\r\n;');
  });

  it('números saem com vírgula, sem milhar, sem ruído e sem perder precisão', () => {
    expect(cell('x', 0.1 + 0.2)).toBe('0,3');
    expect(cell('x', 33.33 * 15)).toBe('499,95');
    expect(cell('x', 1234567.89)).toBe('1234567,89');
    expect(cell('x', 27.123456)).toBe('27,123456');
    expect(cell('x', 0.0000001)).toBe('0,0000001');
    expect(cell('x', -1500.5)).toBe('-1500,5');
    expect(cell('x', 0)).toBe('0');
    expect(cell('x', NaN)).toBe('');
  });

  it('número gravado como texto só é convertido em coluna numérica', () => {
    expect(cell('totalValue', '1200.50')).toBe('1200,5');
    expect(cell('totalValue', '')).toBe('');
    expect(cell('invoiceNumber', '1200.50')).toBe('1200.50');
    expect(cell('phone', '41999990000')).toBe('41999990000');
    expect(cell('pixKey', '01234567890')).toBe('01234567890');
  });

  it('datas saem DD/MM/AAAA, com o dia local nos carimbos de hora', () => {
    expect(cell('date', '2026-08-20')).toBe('20/08/2026');
    expect(cell('paidAt', '2026-08-25T00:00:00.000Z')).toBe('25/08/2026');
    expect(cell('paidAt', new Date(2026, 7, 25, 22, 30).toISOString())).toBe('25/08/2026');
    expect(cell('notes', '2026-08-20')).toBe('2026-08-20');
  });

  it('traduz valores técnicos só nas colunas de situação e sim/não', () => {
    expect(cell('x', true)).toBe('Sim');
    expect(cell('freightPayable', 'NO')).toBe('Não');
    expect(['PENDING', 'PAID', 'CANCELLED', 'ACTIVE', 'INACTIVE'].map((v) => cell('status', v))).toEqual(['Pendente', 'Pago', 'Cancelada', 'Ativo', 'Inativo']);
    expect(cell('name', 'ACTIVE')).toBe('ACTIVE');
  });

  it('neutraliza fórmula em texto sem mexer em número negativo', () => {
    for (const text of ['=1+1', '+55 41 9999', '-2+3', '@SUM(A1)', '\t=1', '\r=1']) expect(cell('notes', text)).toBe(`'${text}`);
    expect(cell('notes', 'a=1')).toBe('a=1');
    expect(cell('value', -5)).toBe('-5');
  });
});

describe('exportação da tela', () => {
  it('cargas: todos os meses, mais recentes primeiro, com nota, frete e pagamento', async () => {
    const db = regressionDatabase();
    const base = db.Cargas[0];
    db.appSettings!.cycles = { lockedMonths: ['2026-07'] };
    db.Cargas = [
      { ...base, id: 'velha', date: '2026-07-01', invoiceNumber: '000123', freightStatus: 'PAID', freightPaidAt: '2026-07-10T15:00:00.000Z' },
      { ...base, id: 'nova', date: '2026-09-01', quantityTons: 2.5, freightCost: undefined },
      { ...base, id: 'semfrete', date: '2026-08-01', freightPayable: false, freightCost: 0, deductFromBalance: 'NO' },
    ];
    expect(run('Klabin', db)).toBe(true);
    expect(files[0].name).toMatch(/^Klabin_Cargas_\d{4}-\d{2}-\d{2}\.csv$/);
    const text = await readBlob(files[0].blob);
    expect(text.startsWith('\uFEFF')).toBe(true);
    const rows = asObjects(text);
    expect(rows.map((r) => r['Data Compra'])).toEqual(['01/09/2026', '01/08/2026', '01/07/2026']);
    expect(rows[0]).toMatchObject({ Fornecedor: 'Klabin', 'Motorista / Placa': 'Motorista Teste / ABC-1234', 'Quantidade (Ton)': '2,5', 'Custo Frete (R$)': '37,5', 'Situação do Frete': 'Pendente', 'Pago em': '', 'Abater do Saldo?': 'Sim' });
    expect(rows[1]).toMatchObject({ 'Frete a Pagar?': 'Não', 'Custo Frete (R$)': '', 'Situação do Frete': 'Sem frete', 'Abater do Saldo?': 'Não' });
    expect(rows[2]).toMatchObject({ 'Nota Fiscal': '000123', 'Custo Frete (R$)': '30', 'Situação do Frete': 'Pago', 'Pago em': '10/07/2026' });
  });

  it('vendas: frete, motorista, situação do frete e quitação', async () => {
    const db = regressionDatabase();
    const base = db.Vendas![0];
    db.Vendas = [
      { ...base, id: 'a', status: 'PAID', paidAt: '2026-08-30T15:00:00.000Z', freightCost: undefined },
      { ...base, id: 'b', createdAt: '2026-08-22T18:00:00Z', freightPayable: 'NO', driverId: undefined, status: 'CANCELLED' },
    ];
    expect(run('Clientes_Produtos', db)).toBe(true);
    expect(files[0].name).toMatch(/^Vendas_\d{4}-\d{2}-\d{2}\.csv$/);
    const [b, a] = asObjects(await readBlob(files[0].blob));
    expect(a).toMatchObject({ Status: 'Pago', 'Quitado em': '30/08/2026', 'Frete (R$)': '45', 'Motorista / Placa': 'Motorista Teste / ABC-1234', 'Situação do Frete': 'Pendente' });
    expect(b).toMatchObject({ Status: 'Cancelada', 'Quitado em': '', 'Frete (R$)': '', 'Motorista / Placa': '', 'Situação do Frete': 'Sem frete' });
  });

  it('vendas saem com o nome atual do cliente, aqui e no Drive', async () => {
    const db = regressionDatabase();
    db.Clientes![0].name = 'Cliente Renomeado';
    run('Vendas', db);
    expect(asObjects(await readBlob(files[0].blob))[0]['Nome Cliente']).toBe('Cliente Renomeado');
    expect(asObjects(buildDriveCSVExports(db, 'x').find((f) => f.name.startsWith('Vendas'))!.csv)[0].Cliente).toBe('Cliente Renomeado');
  });

  it('tabela vazia devolve false e não gera arquivo', () => {
    const db = { ...regressionDatabase(), Cargas: [], Vendas: undefined };
    expect(exportTableCSV('Vendas', [], [])).toBe(false);
    expect(run('Klabin', db)).toBe(false);
    expect(run('Vendas', db)).toBe(false);
    expect(run('MaoDeObra', db)).toBe(false);
    expect(run('Dashboard', db)).toBe(false);
    expect(files).toEqual([]);
  });

  it('mão de obra: ordem da tela, pago em como data e ticket como texto', async () => {
    const t = { id: '1', date: '2026-11-20', ticket: '0042', weightKg: 27350, quantityTons: 27.35, isTora: false, status: 'PAID', paidAt: '2026-11-25T15:00:00.000Z', clientName: 'Cliente', pricePerTon: 110, laborPerTon: 110, toraPerTon: 0, priceManual: false, totalValue: 3008.5, notes: null, createdAt: '2026-11-20T10:00:00Z', updatedAt: '' } as MaoDeObraTicketRecord;
    const db = { ...regressionDatabase(), MaoDeObra_Tickets: [t, { ...t, id: '2', date: '2026-12-01', status: 'PENDING' as const, paidAt: null, weightKg: null }] };
    expect(run('MaoDeObra', db)).toBe(true);
    expect(files[0].name).toMatch(/^MaoDeObra_/);
    const [novo, velho] = asObjects(await readBlob(files[0].blob));
    expect(novo).toMatchObject({ Data: '01/12/2026', Situação: 'Pendente', 'Pago em': '', 'Peso Líquido (kg)': '' });
    expect(velho).toMatchObject({ Ticket: '0042', 'Peso Líquido (kg)': '27350', Toneladas: '27,35', 'Valor Total (R$)': '3008,5', Situação: 'Pago', 'Pago em': '25/11/2026' });
  });

  it('Drive mantém nomes e colunas e herda o formato', () => {
    const [cargas] = buildDriveCSVExports(regressionDatabase(), '2026-09-01');
    expect(cargas.name).toBe('Cargas_Klabin_2026-09-01.csv');
    expect(parseCSV(cargas.csv)).toEqual([
      ['Data', 'NF', 'Motorista', 'Quantidade (Ton)', 'Valor Madeira (R$)', 'Valor Frete (R$)', 'Status'],
      ['20/08/2026', '', 'Motorista Teste - ABC-1234', '2', '200', '30', 'Pendente'],
    ]);
  });
});
