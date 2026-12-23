import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';

vi.mock('../utils/firebaseSync', () => ({
  upsertFirestoreRecord: vi.fn(),
  deleteFirestoreRecord: vi.fn(),
  syncFirestoreSettings: vi.fn(),
  isFirebaseConfigured: () => false,
  getFirebaseSyncState: () => ({ isConfigured: false, status: 'NOT_CONFIGURED', lastSuccessfulSyncAt: null }),
}));
vi.mock('../utils/googleAuth', () => ({ getCurrentGoogleUser: () => null, onFirebaseUser: () => () => {}, initAuth: () => () => {} }));
vi.mock('@/assets/icon.png', () => ({ default: '/test-icon.png' }));

import App from '../App';

const KEY = 'klabin_base_app_database_v1';
const files: { name: string; blob: Blob }[] = [];
const stored = () => JSON.parse(localStorage.getItem(KEY)!);
const start = (patch: object = {}) => {
  localStorage.setItem(KEY, JSON.stringify({ ...regressionDatabase(), ...patch }));
  render(<App />);
};
const click = (name: RegExp | string, root: HTMLElement = document.body) => fireEvent.click(within(root).getByRole('button', { name }));
const navigate = (name: RegExp) => click(name, document.querySelector('aside')!);
const dialog = () => screen.getByRole('dialog');
const dialogText = () => dialog().textContent!.replace(/\s/g, ' ');

beforeEach(() => {
  localStorage.clear();
  files.length = 0;
  let blob: Blob;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { blob = b; return 'blob:teste'; }, revokeObjectURL: () => {} }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { files.push({ name: this.download, blob }); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Abater saldo em Klabin > Cargas', () => {
  it('só muda depois da confirmação, que diz o valor e o efeito no saldo', () => {
    start();
    navigate(/^Klabin/);
    click('Sim');
    expect(dialogText()).toContain('o saldo livre aumenta R$ 200,00');
    click('Cancelar', dialog());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Sim' })).toBeTruthy();

    click('Sim');
    click('Não abater', dialog());
    expect(stored().Cargas[0].deductFromBalance).toBe(false);

    click('Não');
    expect(dialogText()).toContain('o saldo livre diminui R$ 200,00');
    click('Abater do saldo', dialog());
    expect(stored().Cargas[0].deductFromBalance).toBe(true);
  });
});

describe('Fechamento de mês no Painel', () => {
  it('trancar e destrancar pedem confirmação', () => {
    start();
    const month = () => screen.getByText('Agosto de 2026').parentElement!;
    const locked = () => stored().appSettings.cycles.lockedMonths;
    click('Aberto', month());
    expect(dialogText()).toContain('Fechar Agosto de 2026?');
    expect(dialogText()).toContain('passa para o mês seguinte');
    click('Cancelar', dialog());
    expect(locked()).toEqual([]);

    click('Aberto', month());
    click('Fechar ciclo', dialog());
    expect(locked()).toEqual(['2026-08']);
    expect(screen.queryByRole('dialog')).toBeNull();

    click('Trancado', month());
    expect(dialogText()).toContain('Reabrir Agosto de 2026?');
    click('Reabrir ciclo', dialog());
    expect(locked()).toEqual([]);
  });
});

describe('Textos do Painel', () => {
  it('usa o singular com um depósito só e não repete NF', () => {
    const [carga] = regressionDatabase().Cargas;
    start({ Cargas: [{ ...carga, invoiceNumber: 'NF-900022' }, { ...carga, id: 'c2', invoiceNumber: '55' }] });
    expect(screen.getByText('1 adiantamento creditado')).toBeTruthy();
    expect(screen.getByText('2,00 Ton - NF-900022')).toBeTruthy();
    expect(screen.getByText('2,00 Ton - NF 55')).toBeTruthy();
  });
});

describe('Botão CSV', () => {
  const [carga] = regressionDatabase().Cargas;
  const text = (blob: Blob) => new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
  const exported = async (tab: RegExp | null, toast: string) => {
    files.length = 0;
    if (tab) click(tab, document.querySelector('header')!);
    click('CSV');
    expect(screen.getByText(toast)).toBeTruthy();
    expect(files).toHaveLength(1);
    return { name: files[0].name, lines: (await text(files[0].blob)).split('\r\n') };
  };

  it('exporta o que a aba aberta mostra e diz o que saiu', async () => {
    start({ Cargas: [carga, { ...carga, id: 'c2', date: '2026-08-10', invoiceNumber: '77', freightCost: 50, freightStatus: 'PAID', freightPaidAt: '2026-08-12T15:00:00.000Z' }] });
    navigate(/^Clientes/);
    expect((await exported(null, 'Vendas exportadas em CSV.')).name).toMatch(/^Vendas_/);
    const clientes = await exported(/^Clientes \(/, 'Clientes exportados em CSV.');
    expect(clientes.name).toMatch(/^Clientes_/);
    expect(clientes.lines).toEqual(['Nome;Contato;Observações', 'Cliente Teste;Contato Teste;']);
    expect((await exported(/^Produtos \(/, 'Produtos exportados em CSV.')).name).toMatch(/^Produtos_/);
    await exported(/^Vendas \(/, 'Vendas exportadas em CSV.');

    navigate(/^Gestão de Motoristas/);
    const pending = await exported(null, 'Fretes a pagar exportados em CSV.');
    expect(pending.name).toMatch(/^Fretes_a_Pagar_/);
    expect(pending.lines).toEqual([
      'Data;Motorista / Placa;Tipo;Nota Fiscal;Produto;Quantidade (Ton);Frete (R$);Situação do Frete;Pago em',
      '22/08/2026;Motorista Teste / ABC-1234;Venda;;Pinus Teste;3;45;Pendente;',
      '20/08/2026;Motorista Teste / ABC-1234;Carga;;Pinus Teste;2;30;Pendente;',
    ]);
    const paid = await exported(/^Quitados/, 'Fretes pagos exportados em CSV.');
    expect(paid.name).toMatch(/^Fretes_Pagos_/);
    expect(paid.lines.slice(1)).toEqual(['10/08/2026;Motorista Teste / ABC-1234;Carga;77;Pinus Teste;2;50;Pago;12/08/2026']);
    expect((await exported(/^Motoristas \(/, 'Motoristas exportados em CSV.')).name).toMatch(/^Motoristas_/);
  });
});
