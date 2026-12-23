import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { jsPDF } from 'jspdf';
import { DashboardOverview } from '../components/DashboardOverview';
import { GestaoClientesDashboard } from '../components/GestaoClientesDashboard';
import { TableCargas } from '../components/TableCargas';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';
import type { CargaRecord, KlabinDatabase, MaoDeObraTicketRecord, VendaRecord } from '../types';
import { computeDashboardMetrics } from '../utils/dashboard/computedMetrics';
import { buildDriveCSVExports } from '../utils/exports/driveCSVExports';
import { exportActiveTable } from '../utils/exports/exportActiveTable';
import * as storage from '../utils/storage';
import { regressionDatabase } from './fixtures/regressionDatabase';

// O autoTable de verdade desenha o PDF; aqui só se guarda o que cada tabela recebeu.
const tables: { head: string[][]; body: string[][]; foot?: string[][] }[] = [];
vi.mock('jspdf-autotable', async (importOriginal) => {
  const original = await importOriginal<typeof import('jspdf-autotable')>();
  return {
    ...original,
    default: (doc: any, options: any) => {
      tables.push(options);
      return original.default(doc, options);
    },
  };
});

const { downloadConsolidatedReportPdf, generateConsolidatedReportPdf } = await import('../utils/consolidatedReportPdf');

const tableWith = (...columns: string[]) => tables.find((t) => columns.every((c) => t.head[0].includes(c)))!;

const ticket = (over: Partial<MaoDeObraTicketRecord>): MaoDeObraTicketRecord => ({
  id: 't1', date: '2026-08-10', ticket: '1001', weightKg: 10000, quantityTons: 10, isTora: false, status: 'PENDING',
  paidAt: null, clientName: null, pricePerTon: 100, laborPerTon: 100, toraPerTon: 0, priceManual: false,
  totalValue: 1000, notes: null, createdAt: '2026-08-10T10:00:00Z', updatedAt: '2026-08-10T10:00:00Z', ...over,
});

const api = jsPDF.API as unknown as { save?: (name: string) => unknown };
const saveMock = vi.fn();
api.save = function (this: jsPDF, name: string) { saveMock(name, Buffer.from(this.output('arraybuffer'))); return this; };

afterEach(() => { cleanup(); vi.restoreAllMocks(); saveMock.mockReset(); tables.length = 0; });

describe('relatório consolidado', () => {
  it('mostra o valor do frete de cada carga e "Sem frete" quando a carga não tem frete', () => {
    const db = regressionDatabase();
    const base = db.Cargas[0];
    db.Cargas = [
      { ...base, id: 'a', date: '2026-08-04', freightCost: 30, freightStatus: 'PAID' },
      { ...base, id: 'b', date: '2026-08-03', freightCost: 45.5, freightStatus: 'PENDING' },
      // Carga sem frete chega do sanitizador com situação PENDING.
      { ...base, id: 'c', date: '2026-08-02', freightPayable: 'NO', freightCost: 0, freightStatus: 'PENDING' },
      // Sem valor gravado: toneladas x valor por tonelada das Configurações, como na tela.
      { ...base, id: 'd', date: '2026-08-01', freightCost: undefined, freightStatus: undefined },
    ] as CargaRecord[];
    generateConsolidatedReportPdf(db);

    const { head, body } = tableWith('Fornecedor');
    expect(head[0].slice(-2)).toEqual(['Frete', 'Situação']);
    expect(body.map((row) => row.slice(-2).map((cell) => cell.replace(/\s/g, ' ')))).toEqual([
      ['R$ 30,00', 'Pago'],
      ['R$ 45,50', 'Pendente'],
      ['-', 'Sem frete'],
      ['R$ 30,00', 'Pendente'],
    ]);
  });

  it('frete ausente e "Sem frete" saem iguais na tela, no CSV e no relatório, em cargas e vendas', () => {
    const db = regressionDatabase();
    db.appSettings!.freightRatePerTon = 22;
    const carga = { ...db.Cargas[0], quantityTons: 10, driverId: undefined, driverPlate: '', freightStatus: 'PENDING' };
    const venda = { ...db.Vendas![0], quantity: 10, driverId: undefined, driverPlate: '', status: 'PENDING', freightStatus: 'PENDING' };
    const casos = [
      { id: 'a', date: '2026-08-04', freightPayable: 'YES', freightCost: 30 },
      { id: 'b', date: '2026-08-03', freightPayable: 'YES', freightCost: undefined },
      { id: 'c', date: '2026-08-02', freightPayable: 'NO', freightCost: 0 },
    ];
    db.Cargas = casos.map((c) => ({ ...carga, ...c })) as CargaRecord[];
    db.Vendas = casos.map((c) => ({ ...venda, ...c })) as VendaRecord[];
    const esperado = ['R$ 30,00', 'R$ 220,00', 'Sem frete'];
    const plain = (text: string | null) => (text || '').replace(/\s/g, ' ');

    // Telas.
    const coluna = () => {
      const index = [...document.querySelectorAll('thead th')].findIndex((th) => th.textContent === 'Frete');
      return [...document.querySelectorAll('tbody tr')].map((tr) => plain(tr.children[index].textContent).replace(/Pendente$/, ''));
    };
    render(<TableCargas {...({ records: db.Cargas, searchTerm: '', freightRatePerTon: 22 } as any)} />);
    expect(coluna()).toEqual(esperado);
    cleanup();
    render(<GestaoClientesDashboard {...({ clientes: db.Clientes, vendas: db.Vendas, produtos: [], motoristas: [], freightRatePerTon: 22 } as any)} />);
    expect(coluna()).toEqual(esperado);

    // CSV das telas e do Drive.
    const csv = vi.spyOn(storage, 'exportTableCSV').mockReturnValue(true);
    for (const table of ['Klabin', 'Vendas'] as const) {
      exportActiveTable(table, 'CARGAS', db, computeDashboardMetrics(db));
      const rows = csv.mock.calls.at(-1)![1] as any[];
      expect(rows.map((r) => [r.freightCost, r.freightStatus])).toEqual([[30, 'PENDING'], [220, 'PENDING'], [undefined, 'Sem frete']]);
    }
    const drive = buildDriveCSVExports(db, 'x')[0].csv.split('\r\n').slice(1);
    expect(drive.map((line) => line.split(';').slice(-2))).toEqual([['30', 'Pendente'], ['220', 'Pendente'], ['', 'Sem frete']]);

    // Relatório.
    generateConsolidatedReportPdf(db);
    const cargas = tableWith('Fornecedor').body.map((row) => row.slice(-2).map(plain));
    expect(cargas).toEqual([['R$ 30,00', 'Pendente'], ['R$ 220,00', 'Pendente'], ['-', 'Sem frete']]);
    expect(tableWith('Cliente').body.map((row) => plain(row[5]))).toEqual(esperado);
  });

  it('usa o nome atual do cliente no relatório e no Painel', () => {
    const db = regressionDatabase();
    db.Clientes![0].name = 'Cliente Renomeado';
    generateConsolidatedReportPdf(db);
    expect(tableWith('Cliente').body[0][1]).toBe('Cliente Renomeado');
    render(<DashboardOverview database={db} onNavigate={vi.fn()} onToggleLockMonth={vi.fn()} />);
    expect(screen.getByText('Venda Direta: Cliente Renomeado')).toBeTruthy();
  });

  it('traz a mão de obra do mais novo para o mais antigo, com os totais a receber, recebido e geral', () => {
    const db: KlabinDatabase = {
      ...regressionDatabase(),
      MaoDeObra_Tickets: [
        ticket({}),
        ticket({ id: 't2', date: '2026-08-12', ticket: null, quantityTons: 17.465, totalValue: 1746.5, status: 'PAID' }),
      ],
    };
    generateConsolidatedReportPdf(db);

    const { body, foot } = tableWith('Ticket');
    const clean = (rows: string[][]) => rows.map((row) => row.map((cell) => cell.replace(/\s/g, ' ')));
    expect(clean(body)).toEqual([
      ['12/08/2026', '-', '17,465 t', 'R$ 1.746,50', 'Pago'],
      ['10/08/2026', '1001', '10,00 t', 'R$ 1.000,00', 'Em aberto'],
    ]);
    expect(clean(foot!)).toEqual([
      ['A RECEBER', '', '10,00 t', 'R$ 1.000,00', ''],
      ['RECEBIDO', '', '17,465 t', 'R$ 1.746,50', ''],
      ['TOTAL', '', '27,465 t', 'R$ 2.746,50', ''],
    ]);
  });

  it('gera um PDF de verdade com muitas linhas e nomes longos', () => {
    const db = regressionDatabase();
    const long = 'Movelaria e Compensados Araucária do Paraná Indústria e Comércio de Madeiras Ltda';
    const day = (i: number) => `2026-${String((i % 9) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`;
    db.appSettings!.company = { ...db.appSettings!.company, name: 'Madeireira e Transportes Sol Nascente do Paraná Ltda ME' } as any;
    db.Cargas = Array.from({ length: 60 }, (_, i) => ({
      ...db.Cargas[0], id: `c${i}`, date: day(i), supplier: i % 3 ? 'Klabin' : long, quantityTons: 1234.56,
      product: i % 4 ? 'Pinus' : 'Eucalipto Torora Descascado Classificado Premium Extra Longo', totalValue: 1234567.89,
      freightPayable: i % 5 ? 'YES' : 'NO', freightCost: 123456.78, freightStatus: i % 2 ? 'PAID' : 'PENDING',
    })) as CargaRecord[];
    db.Vendas = Array.from({ length: 40 }, (_, i) => ({ ...db.Vendas![0], id: `v${i}`, date: day(i), clientName: long, totalValue: 987654.32 }));
    db.MaoDeObra_Tickets = Array.from({ length: 70 }, (_, i) => ticket({
      id: `t${i}`, date: day(i), ticket: i % 6 ? String(100000 + i) : `TICKET-${i}-COM-NUMERO-MUITO-LONGO-PARA-A-COLUNA-DA-TABELA`,
      quantityTons: 1234.567, totalValue: 123456.7, status: i % 2 ? 'PAID' : 'PENDING',
    }));

    downloadConsolidatedReportPdf(db);

    const [name, bytes] = saveMock.mock.calls[0] as [string, Buffer];
    expect(name).toMatch(/^Relatorio_Consolidado_.+\.pdf$/);
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(20000);
    if (process.env.PDF_REGRESSION_OUTPUT) {
      mkdirSync(process.env.PDF_REGRESSION_OUTPUT, { recursive: true });
      writeFileSync(resolve(process.env.PDF_REGRESSION_OUTPUT, 'relatorio-amostra.pdf'), bytes);
    }
  }, 30000);
});

describe('botão Relatório PDF do Painel', () => {
  const renderDashboard = () =>
    render(
      <TopBarProvider>
        <TopBarTarget side="end" />
        <DashboardOverview database={regressionDatabase()} onNavigate={vi.fn()} onToggleLockMonth={vi.fn()} />
      </TopBarProvider>
    );

  it('baixa o relatório no computador', () => {
    const alertMock = vi.spyOn(window, 'alert').mockImplementation(() => {});
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Relatório PDF' }));
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(saveMock.mock.calls[0][0]).toMatch(/^Relatorio_Consolidado_Madeireira-Sol-Nascente_\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(alertMock).not.toHaveBeenCalled();
  });

  it('avisa quando a geração falha', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const alertMock = vi.spyOn(window, 'alert').mockImplementation(() => {});
    saveMock.mockImplementation(() => { throw new Error('falha de teste'); });
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Relatório PDF' }));
    expect(alertMock).toHaveBeenCalledWith('Não foi possível gerar o relatório em PDF. Tente novamente.');
  });
});
