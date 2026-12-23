import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KlabinDatabase } from '../types';
import { formatBRL } from '../utils/formatters';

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
  onFirebaseUser: (cb: any) => { cb({ uid: 'test-user', email: 'cesarmartinstaborda@gmail.com' }); return () => {}; },
  initAuth: () => () => {},
  googleSignIn: vi.fn(),
  googleSignOut: vi.fn(),
  getAccessToken: async () => null,
}));
vi.mock('@/assets/icon.png', () => ({ default: '/test-icon.png' }));

const generateKlabinStatementPdf = vi.fn((..._args: any[]) => true);
vi.mock('../utils/pdfGenerator', () => ({
  generateKlabinStatementPdf: (...args: any[]) => generateKlabinStatementPdf(...args),
}));

import App from '../App';

const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const navigate = (name: RegExp) => fireEvent.click(within(document.querySelector('aside')!).getByRole('button', { name }));

/**
 * Duas competências: Julho/2026 aberta, Agosto/2026 trancada desde o início.
 * Saldo livre (todas as competências): (500+1000) - (150+200) = R$ 1.150,00.
 * Regra antiga (só a competência aberta, a sobra de agosto sumia): 500 - 150 = R$ 350,00.
 */
function twoCompetencyDatabase(lockedMonths: string[]): KlabinDatabase {
  return {
    Cargas: [
      { id: 'c-jul', date: '2026-07-10', product: 'Pinus Teste', productId: 'p1', quantityTons: 1, valuePerTon: 150, totalValue: 150, deductFromBalance: true, driverId: 'm1', driverPlate: 'Motorista Teste - ABC-1234', freightPayable: 'NO', freightCost: 0, freightStatus: 'PENDING' },
      { id: 'c-ago', date: '2026-08-20', product: 'Pinus Teste', productId: 'p1', quantityTons: 1, valuePerTon: 200, totalValue: 200, deductFromBalance: true, driverId: 'm1', driverPlate: 'Motorista Teste - ABC-1234', freightPayable: 'NO', freightCost: 0, freightStatus: 'PENDING' },
    ],
    Depositos_Klabin: [
      { id: 'd-jul', date: '2026-07-11', value: 500, notes: '' },
      { id: 'd-ago', date: '2026-08-21', value: 1000, notes: '' },
    ],
    Frete: [],
    Clientes: [],
    Produtos: [{ id: 'p1', name: 'Pinus Teste', unitOfMeasure: 'ton', referencePrice: 100, status: 'ACTIVE', createdAt: '2026-07-01T12:00:00Z' }],
    Motoristas: [{ id: 'm1', name: 'Motorista Teste', licensePlate: 'ABC-1234', status: 'ACTIVE', createdAt: '2026-07-01T12:00:00Z' }],
    Vendas: [],
    appSettings: { freightRatePerTon: 15, company: { name: 'Madeireira Sol Nascente', city: 'Curitiba', state: 'PR' }, cycles: { lockedMonths } },
  } as unknown as KlabinDatabase;
}

// getByText normaliza o texto do DOM (NBSP -> espaço normal) mas compara com a
// string do matcher tal como ela é — por isso removemos o NBSP que formatBRL usa
// entre "R$" e o número, senão a comparação falha mesmo com o valor certo na tela.
const noBreakSpace = (s: string) => s.replace(/ /g, ' ');
const SALDO_LIVRE = noBreakSpace(formatBRL(1150));
const SALDO_ANTERIOR = noBreakSpace(formatBRL(800)); // agosto, trancado: 1000 - 200
const OLD_RULE_VALUE = noBreakSpace(formatBRL(350));

// Números de destaque: o "R$" fica num elemento próprio, então compara o texto inteiro do valor.
const statValues = (text: string) =>
  [...document.querySelectorAll('.stat-value')].filter((el) => noBreakSpace(el.textContent ?? '') === text);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-09-06T12:00:00Z'));
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Saldo Livre Klabin — mesma fonte em todos os consumidores', () => {
  it('Painel, Klabin e Configurações mostram o mesmo valor, com a sobra da competência trancada', () => {
    localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(twoCompetencyDatabase(['2026-08'])));
    render(<App />);

    // O saldo só da competência aberta (regra antiga) não deve aparecer na tela.
    expect(statValues(OLD_RULE_VALUE)).toHaveLength(0);

    // Painel: o saldo aparece uma única vez, no número de destaque (a cápsula da faixa fica escondida).
    const header = document.querySelector('header')!;
    expect(statValues(SALDO_LIVRE)).toHaveLength(1);
    expect(within(header).queryByText(SALDO_LIVRE)).toBeNull();

    // Card do módulo Klabin.
    navigate(/^Klabin/);
    // Na tela Klabin o saldo aparece só no número de destaque (a cápsula da faixa fica escondida).
    expect(statValues(SALDO_LIVRE)).toHaveLength(1);
    expect(within(header).queryByText(SALDO_LIVRE)).toBeNull();

    expect(noBreakSpace(screen.getByText('Saldo anterior').parentElement!.textContent ?? '')).toBe(`Saldo anterior${SALDO_ANTERIOR}`);

    // PDF de extrato do módulo: registros só da competência aberta (julho), mais o saldo anterior.
    click('Gerar Extrato PDF');
    expect(generateKlabinStatementPdf).toHaveBeenCalledTimes(1);
    const pdfArgs = generateKlabinStatementPdf.mock.calls[0][0];
    expect(pdfArgs.cargas.map((c: any) => c.id)).toEqual(['c-jul']);
    expect(pdfArgs.depositos.map((d: any) => d.id)).toEqual(['d-jul']);
    expect(pdfArgs.saldoAnterior).toBe(800);

    // Configurações > aba Klabin.
    navigate(/Configurações e Ajustes/);
    click('Klabin');
    expect(screen.getAllByText(SALDO_LIVRE).length).toBeGreaterThanOrEqual(2); // header + painel de config
    expect(screen.queryAllByText(OLD_RULE_VALUE)).toHaveLength(0);
  });

  it('destrancar a competência de agosto não muda o saldo em lugar nenhum', () => {
    localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(twoCompetencyDatabase(['2026-08'])));
    render(<App />);

    // Painel: saldo só no número de destaque.
    const header = document.querySelector('header')!;
    expect(statValues(SALDO_LIVRE)).toHaveLength(1);
    expect(within(header).queryByText(SALDO_LIVRE)).toBeNull();

    // Reabre agosto via Configurações > Ciclos (mesmo fluxo real do usuário).
    navigate(/Configurações e Ajustes/);
    click('Ciclos');
    const [monthSelect, yearSelect] = screen.getAllByRole('combobox');
    fireEvent.change(monthSelect, { target: { value: '08' } });
    fireEvent.change(yearSelect, { target: { value: '2026' } });
    click('Reabrir ciclo');
    const confirmButtons = screen.getAllByRole('button', { name: 'Reabrir ciclo' });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    // Com tudo aberto, o saldo continua o mesmo (cápsula visível em Configurações).
    expect(within(header).getByText(SALDO_LIVRE)).toBeTruthy();

    navigate(/^Klabin/);
    expect(statValues(SALDO_LIVRE)).toHaveLength(1); // só o número de destaque
    expect(screen.queryByText('Saldo anterior')).toBeNull();
    expect(within(header).queryByText(SALDO_LIVRE)).toBeNull();
  }, 15000);
});
