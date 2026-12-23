import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { jsPDF } from 'jspdf';
import type { KlabinDatabase } from '../types';

vi.mock('../utils/firebaseSync', () => ({
  subscribeToFirestore: () => () => {},
  checkAndSeedFirestoreIfEmpty: vi.fn().mockResolvedValue(false),
  flushPendingFirestoreUpserts: vi.fn().mockResolvedValue(undefined),
  upsertFirestoreRecord: vi.fn(),
  deleteFirestoreRecord: vi.fn(),
  syncFirestoreSettings: vi.fn(),
  restoreFirestoreAuthoritatively: vi.fn().mockResolvedValue({ success: true }),
  isFirebaseConfigured: () => true,
  getFirebaseSyncState: () => ({ isConfigured: false, status: 'NOT_CONFIGURED', lastSuccessfulSyncAt: null }),
  testFirebaseConnection: vi.fn().mockResolvedValue({ success: false, message: 'Sem conexão de teste' }),
}));
vi.mock('../utils/googleAuth', () => ({
  getCurrentGoogleUser: () => null,
  onFirebaseUser: () => () => {},
  initAuth: () => () => {},
  googleSignIn: vi.fn(),
  googleSignOut: vi.fn(),
  getAccessToken: async () => null,
}));
vi.mock('../utils/googleDrive', () => ({ autoUploadPdfToDrive: vi.fn() }));
vi.mock('@/assets/icon.png', () => ({ default: '/test-icon.png' }));

// Guarda todo texto desenhado nos PDFs de verdade (cabeçalho, resumo e tabelas).
const pdfTexts = vi.hoisted(() => [] as string[]);
vi.mock('../utils/pdf/base', async (importOriginal) => {
  const base = await importOriginal<typeof import('../utils/pdf/base')>();
  return {
    ...base,
    createBasePdfDocument: () => {
      const doc = base.createBasePdfDocument();
      const drawText = doc.text.bind(doc) as (...args: any[]) => any;
      (doc as any).text = (text: string | string[], ...rest: any[]) => {
        pdfTexts.push(...[text].flat().map((t) => t.replace(/\u00a0/g, ' ')));
        return drawText(text, ...rest);
      };
      return doc;
    },
  };
});
(jsPDF.API as unknown as { save: () => void }).save = function noopSave() {};

import App from '../App';
import { DashboardOverview } from '../components/DashboardOverview';
import { generateConsolidatedReportPdf } from '../utils/consolidatedReportPdf';
import { computeDashboardMetrics } from '../utils/dashboard/computedMetrics';
import {
  calcKlabinBalance,
  calcKlabinBalanceUntilMonth,
  calcKlabinBalanceWithCarryover,
} from '../utils/klabinBalance';

const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const navigate = (name: RegExp) => fireEvent.click(within(document.querySelector('aside')!).getByRole('button', { name }));
const plain = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');
/** Valor de um número de destaque pelo rótulo. */
const stat = (label: string) => {
  const el = [...document.querySelectorAll('.stat-label')].find((l) => l.textContent === label);
  return el ? plain(el.parentElement!.textContent).slice(label.length) : undefined;
};
/** Texto desenhado logo depois do rótulo, no PDF. */
const pdfValue = (label: string) => pdfTexts[pdfTexts.indexOf(label) + 1];

function database(lockedMonths: string[]): KlabinDatabase {
  return {
    Cargas: [
      { id: 'c-nov', date: '2026-11-10', product: 'Pinus Teste', productId: 'p1', quantityTons: 400, valuePerTon: 200, totalValue: 80000, deductFromBalance: true, freightPayable: 'NO', freightCost: 0, freightStatus: 'PENDING' },
    ],
    Depositos_Klabin: [
      { id: 'd-nov', date: '2026-11-05', value: 100000, notes: '' },
      { id: 'd-dez', date: '2026-12-02', value: 1000, notes: '' },
    ],
    Frete: [],
    Clientes: [],
    Produtos: [{ id: 'p1', name: 'Pinus Teste', unitOfMeasure: 'ton', referencePrice: 200, status: 'ACTIVE', createdAt: '2026-11-01T12:00:00Z' }],
    Motoristas: [],
    Vendas: [],
    appSettings: { freightRatePerTon: 15, company: { name: 'Madeireira Sol Nascente' }, cycles: { lockedMonths } },
  } as unknown as KlabinDatabase;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  localStorage.clear();
  pdfTexts.length = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a sobra do mês trancado passa para o mês seguinte', () => {
  it.each([
    ['trancado', ['2026-11']],
    ['aberto', []],
  ])('novembro %s: saldo livre de R$ 21.000,00 em todas as telas e PDFs', (_estado, lockedMonths) => {
    const locked = lockedMonths.length > 0;
    localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(database(lockedMonths)));
    render(<App />);

    // Painel: depósitos menos abatido fecha com o saldo livre.
    expect(stat('Saldo livre')).toBe('R$ 21.000,00');
    expect(stat('Depósitos')).toBe('R$ 101.000,00');
    expect(stat('Abatido')).toBe('R$ 80.000,00');
    expect(stat('Total de cargas')).toBe('R$ 80.000,00');

    // Klabin, nas duas abas.
    navigate(/^Klabin/);
    for (const tab of [/^Cargas \(/, /^Depósitos \(/]) {
      click(tab);
      expect(stat('Saldo livre')).toBe('R$ 21.000,00');
      expect(stat('Saldo anterior')).toBe(locked ? 'R$ 20.000,00' : undefined);
    }
    expect(stat('Total depósitos')).toBe(locked ? 'R$ 1.000,00' : 'R$ 101.000,00');

    // Extrato em PDF: anterior + depósitos - cargas = saldo.
    click('Gerar Extrato PDF');
    expect(pdfTexts.filter((t) => t === 'R$ 21.000,00')).toHaveLength(2); // resumo e rodapé da tabela
    expect(pdfTexts.includes('Saldo anterior')).toBe(locked);
    if (locked) expect(pdfValue('Saldo anterior')).toBe('R$ 20.000,00');
    expect(pdfValue('Depósitos')).toBe(locked ? 'R$ 1.000,00' : 'R$ 101.000,00');
    expect(pdfValue('Cargas abatidas')).toBe(locked ? 'R$ 0,00' : 'R$ 80.000,00');

    // Cabeçalho e Configurações.
    navigate(/Configurações e Ajustes/);
    click('Klabin');
    expect(plain(document.querySelector('header')!.textContent)).toContain('R$ 21.000,00');
    expect(plain(document.querySelector('.setting-value')!.textContent)).toBe('R$ 21.000,00');

    // Relatório consolidado.
    pdfTexts.length = 0;
    generateConsolidatedReportPdf(database(lockedMonths));
    expect(pdfValue('SALDO LIVRE KLABIN')).toBe('R$ 21.000,00');
    expect(pdfValue('TOTAL DEPOSITADO')).toBe('R$ 101.000,00');
    expect(pdfValue('TOTAL ABATIDO')).toBe('R$ 80.000,00');

    expect(computeDashboardMetrics(database(lockedMonths)).saldoLiquidoKlabin).toBe(21000);
  }, 30000);

  it('Histórico e PDF da competência mostram saldo anterior, do mês e acumulado', () => {
    // Novembro aberto e dezembro trancado: o acumulado de dezembro conta novembro mesmo assim.
    localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(database(['2026-12'])));
    render(<App />);
    navigate(/^Histórico/);
    const row = screen.getByText('Dezembro de 2026').closest('tr')!;
    expect([...row.querySelectorAll('td')].slice(-2).map((td) => plain(td.textContent))).toEqual(['R$ 1.000,00', 'R$ 21.000,00']);

    fireEvent.click(row);
    expect(stat('Saldo do mês')).toBe('R$ 1.000,00');
    expect(stat('Saldo anterior')).toBe('R$ 20.000,00');
    expect(stat('Saldo acumulado')).toBe('R$ 21.000,00');

    click('Gerar PDF da Competência');
    expect(pdfValue('Saldo anterior')).toBe('R$ 20.000,00');
    expect(pdfValue('Depósitos do mês')).toBe('R$ 1.000,00');
    expect(pdfValue('Cargas abatidas do mês')).toBe('R$ 0,00');
    expect(pdfValue('Movimento do mês')).toBe('R$ 1.000,00');
    expect(pdfValue('SALDO ACUMULADO ATÉ DEZEMBRO DE 2026')).toBe('R$ 21.000,00');
  }, 30000);

  it('de ponta a ponta: trancar novembro pela tela mantém o cabeçalho, e o depósito de dezembro soma à sobra', () => {
    const db = database([]);
    db.Depositos_Klabin = db.Depositos_Klabin.filter((d) => d.id === 'd-nov');
    localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(db));
    render(<App />);
    // O cabeçalho com o saldo aparece em Configurações.
    const header = () => {
      navigate(/Configurações e Ajustes/);
      return plain(document.querySelector('header')!.textContent);
    };
    expect(header()).toContain('R$ 20.000,00');

    navigate(/^Painel/);
    const month = screen.getByText('Novembro de 2026').parentElement!;
    fireEvent.click(within(month).getByRole('button', { name: 'Aberto' }));
    click('Fechar ciclo');
    expect(within(month).getByRole('button', { name: 'Trancado' })).toBeTruthy();
    expect(stat('Saldo livre')).toBe('R$ 20.000,00');
    expect(header()).toContain('R$ 20.000,00');

    navigate(/^Klabin/);
    click(/^Depósitos \(/);
    click('Novo Depósito');
    fireEvent.change(document.querySelector('#deposit-value')!, { target: { value: '1.000,00' } });
    click('Salvar Depósito');
    expect(stat('Saldo livre')).toBe('R$ 21.000,00');
    expect(stat('Saldo anterior')).toBe('R$ 20.000,00');
    expect(header()).toContain('R$ 21.000,00');
    const saved = JSON.parse(localStorage.getItem('klabin_base_app_database_v1')!);
    expect(saved.Depositos_Klabin.find((d: any) => d.id !== 'd-nov')).toMatchObject({ date: '2026-12-10', value: 1000 });
  }, 30000);

  it('banco vazio: Painel, Klabin, Histórico e PDFs zerados e sem NaN, com e sem mês trancado', () => {
    const broken = /NaN|undefined|null|Infinity|Invalid/;
    const zero = 'R$ 0,00';
    render(<App />); // sem banco gravado, como numa instalação nova
    for (const locked of [false, true]) {
      navigate(/^Painel/);
      if (locked) { click('Aberto'); click('Fechar ciclo'); }
      expect([stat('Saldo livre'), stat('Depósitos'), stat('Abatido')]).toEqual([zero, zero, zero]);
      expect(document.body.textContent).not.toMatch(broken);
      pdfTexts.length = 0;
      click('Relatório PDF');
      expect([pdfValue('SALDO LIVRE KLABIN'), pdfValue('TOTAL DEPOSITADO'), pdfValue('VENDAS PENDENTES')]).toEqual([zero, zero, zero]);
      expect(pdfTexts.filter((t) => t === 'Nenhum registro cadastrado.')).toHaveLength(7);

      navigate(/^Klabin/);
      expect(stat('Saldo livre')).toBe(zero);
      expect(stat('Saldo anterior')).toBe(locked ? zero : undefined);
      click('Gerar Extrato PDF');
      expect(pdfValue('Cargas abatidas')).toBe(zero);
      expect(document.body.textContent).not.toMatch(broken);
      expect(pdfTexts.join('\n')).not.toMatch(broken);
    }
    navigate(/^Histórico/);
    fireEvent.click(screen.getByText('Dezembro de 2026').closest('tr')!);
    expect([stat('Saldo do mês'), stat('Saldo anterior'), stat('Saldo acumulado')]).toEqual([zero, zero, zero]);
    click('Gerar PDF da Competência');
    expect(pdfValue('SALDO ACUMULADO ATÉ DEZEMBRO DE 2026')).toBe(zero);
    expect(document.body.textContent).not.toMatch(broken);
    expect(pdfTexts.join('\n')).not.toMatch(broken);
  }, 30000);
});

describe('cálculo do saldo Klabin', () => {
  const { Cargas: cargas, Depositos_Klabin: depositos } = database([]);

  it('separa saldo anterior e meses abertos sem mudar o saldo', () => {
    expect(calcKlabinBalanceWithCarryover(cargas, depositos, ['2026-11'])).toEqual({
      saldoAnterior: 20000, totalDepositos: 1000, totalAbatido: 0, movimento: 1000, saldo: 21000,
    });
    expect(calcKlabinBalanceWithCarryover(cargas, depositos, [])).toEqual({
      saldoAnterior: 0, totalDepositos: 101000, totalAbatido: 80000, movimento: 21000, saldo: 21000,
    });
  });

  it('sobra negativa também passa adiante', () => {
    const { saldoAnterior, saldo } = calcKlabinBalanceWithCarryover(cargas, [depositos[1]], ['2026-11']);
    expect(saldoAnterior).toBe(-80000);
    expect(saldo).toBe(-79000);
  });

  it('mês sem registros mantém o acumulado', () => {
    expect(calcKlabinBalanceUntilMonth(cargas, depositos, '2027-01')).toEqual({
      saldoAnterior: 21000, totalDepositos: 0, totalAbatido: 0, movimento: 0, saldo: 21000,
    });
    expect(calcKlabinBalanceUntilMonth(cargas, depositos, '2026-10').saldo).toBe(0);
  });

  it('centavos fecham exatos com qualquer mês trancado, sem sobrar "-R$ 0,00"', () => {
    const months = ['2026-08', '2026-09', '2026-10'];
    const manyCargas = months.flatMap((m, i) => [0.1, 0.2, 1234.565].map((v, j) => ({ ...cargas[0], id: `${i}-${j}`, date: `${m}-0${j + 1}`, totalValue: v })));
    const manyDepositos = manyCargas.map((c) => ({ id: `d-${c.id}`, date: c.date, value: c.totalValue }));
    for (const locked of [[], ['2026-08'], ['2026-09'], ['2026-08', '2026-10'], months]) {
      const { saldo } = calcKlabinBalanceWithCarryover(manyCargas, manyDepositos.slice(1), locked);
      expect(saldo).toBe(-0.1);
      expect(Object.is(calcKlabinBalanceWithCarryover(manyCargas, manyDepositos, locked).saldo, 0)).toBe(true);
    }
    expect(calcKlabinBalance({ cargas: [], depositos: [] }).saldo).toBe(0);
  });
});

describe('Painel', () => {
  const noop = () => {};

  it('separa vendas a receber dos compromissos pendentes', () => {
    const db = database([]);
    db.Cargas[0] = { ...db.Cargas[0], freightPayable: 'YES', freightCost: 500 };
    db.Vendas = [{ id: 'v1', date: '2026-12-03', clientId: 'x', clientName: 'Cliente', product: 'Pinus', quantity: 3, unitPrice: 100, totalValue: 300, status: 'PENDING', notes: '', createdAt: '2026-12-03T00:00:00Z' }];
    // As abas do Painel ficam na faixa superior, montada pelo App.
    localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(db));
    render(<App />);
    click('Demonstrativo de caixa');
    const block = (title: string) => plain(screen.getByText(title).parentElement!.textContent);
    expect(block('Compromissos pendentes')).toBe('Compromissos pendentesR$ 500,00Fretes a pagarR$ 500,00');
    expect(block('Valores a entrar')).toBe('Valores a entrarR$ 300,00Vendas a receberR$ 300,00');
  }, 30000);

  it('últimas movimentações: quantidade no formato brasileiro, unidade da venda e nota só quando existe', () => {
    const db = database([]);
    db.Cargas.push({ ...db.Cargas[0], id: 'c-nf', quantityTons: 1.5, invoiceNumber: '4321' });
    db.Vendas = [
      { id: 'v1', date: '2026-12-03', clientId: 'x', clientName: 'Cliente', product: 'Tábua', unitOfMeasure: 'm³', quantity: 2.5, unitPrice: 100, totalValue: 250, status: 'PAID', notes: '', createdAt: '2026-12-03T00:00:00Z' },
    ];
    render(<DashboardOverview database={db} onNavigate={noop} onToggleLockMonth={noop} />);
    expect(screen.getByText('Tábua (2,50 m³)')).toBeTruthy();
    expect(screen.getByText('400,00 Ton')).toBeTruthy();
    expect(screen.getByText('1,50 Ton - NF 4321')).toBeTruthy();
  });

  it('o aviso do fechamento explica o que trava e para onde vai a sobra', () => {
    render(<DashboardOverview database={database([])} onNavigate={noop} onToggleLockMonth={noop} />);
    expect(screen.getByText(/cargas, depósitos, vendas e fretes.*saldo.*mês seguinte/)).toBeTruthy();
  });
});
