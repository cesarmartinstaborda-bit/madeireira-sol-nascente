import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GestaoClientesDashboard } from '../components/GestaoClientesDashboard';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';
import { useClienteVendaHandlers } from '../hooks/useClienteVendaHandlers';
import { clientDisplayName } from '../utils/sales/clientDisplayName';
import { groupClientSales } from '../utils/sales/groupClientSales';
import type { KlabinDatabase } from '../types';
import { regressionDatabase } from './fixtures/regressionDatabase';

const cloud = vi.hoisted(() => ({ upsert: vi.fn(), remove: vi.fn() }));
const pdf = vi.hoisted(() => ({ bodies: [] as string[][][] }));
vi.mock('../utils/firebaseSync', () => ({ upsertFirestoreRecord: cloud.upsert, deleteFirestoreRecord: cloud.remove }));
// O cabeçalho com o logotipo leva mais de um segundo por PDF e não interessa aqui.
vi.mock('../utils/pdf/base', async (original) => ({ ...(await original<object>()), renderStandardHeader: () => 40, finalizePdfAndDownload: vi.fn() }));
vi.mock('jspdf-autotable', () => ({
  default: (doc: any, options: { body: string[][] }) => { pdf.bodies.push(options.body); doc.lastAutoTable = { finalY: 40 }; },
}));

const { generateClientPendingPdf } = await import('../utils/pdfGenerator');

const alertSpy = vi.fn();
beforeEach(() => { pdf.bodies.length = 0; vi.clearAllMocks(); vi.stubGlobal('alert', alertSpy); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const cliente = (id: string, name: string) => ({ id, name, contact: '', notes: '', createdAt: '' });
const venda = (id: string, clientId: any, clientName: string, over = {}): any => ({ id, clientId, clientName, date: '2026-12-10', product: `Produto ${id}`, quantity: 1, unitPrice: 10, totalValue: 10, status: 'PENDING', notes: '', createdAt: '', ...over });
const resumo = (vendas: any[], clientes: any[] = [], busca = '') =>
  Object.fromEntries(groupClientSales(vendas, busca, clientes).map((g) => [g.clientName, g.sales.map((v) => v.id).sort()]));

describe('agrupamento de vendas por cliente', () => {
  it('vendas sem cadastro (cli-general) são separadas pelo nome', () => {
    expect(resumo([venda('1', 'cli-general', 'Ana'), venda('2', 'cli-general', 'Bia'), venda('3', 'cli-general', ' ana ')])).toEqual({ Ana: ['1', '3'], Bia: ['2'] });
  });

  it('o id vale mais que o nome gravado', () => {
    const clientes = [cliente('k2', 'Ana'), cliente('k1', 'Ana Silva')];
    // A venda 1 foi gravada quando k1 ainda se chamava "Ana".
    expect(resumo([venda('1', 'k1', 'Ana'), venda('2', 'k2', 'Ana'), venda('3', 'cli-general', 'Ana')], clientes)).toEqual({ 'Ana Silva': ['1'], Ana: ['2', '3'] });
  });

  it('o PDF lista exatamente as vendas do grupo da tela', () => {
    const clientes = [cliente('k1', 'Ana')];
    const vendas = [venda('1', 'k1', 'Ana Antiga'), venda('2', 'cli-general', 'ana'), venda('3', 'cli-general', 'Bia'), venda('4', 'cli-general', 'Caio'), venda('5', undefined, ''), venda('6', 'orfa', 'Ana')];
    const groups = groupClientSales(vendas, '', clientes);
    expect(groups).toHaveLength(5);
    for (const group of groups) {
      pdf.bodies.length = 0;
      expect(generateClientPendingPdf({ client: { id: group.clientId, name: group.clientName }, vendas, clientes })).toBe(true);
      expect(pdf.bodies[0].map((row) => row[1]).sort()).toEqual(group.sales.map((v) => v.product).sort());
    }
  });

  it('venda de cliente excluído não mostra o contato de um homônimo cadastrado', () => {
    const clientes = [{ ...cliente('k2', 'Ana'), contact: '9999-0000' }];
    const grupos = groupClientSales([venda('1', 'excluido', 'Ana'), venda('2', 'cli-general', 'ana')], '', clientes);
    expect(grupos.map((g) => [g.clientId, g.clientContact]).sort()).toEqual([['excluido', undefined], ['k2', '9999-0000']]);
  });

  it.each([[[]], [[cliente('k1', 'Cliente Direto')]]])('venda sem nome fica com o Cliente Direto na tela e no PDF', (clientes) => {
    const vendas = [venda('1', 'cli-general', ''), venda('2', 'cli-general', 'Cliente Direto'), venda('3', undefined, '  ')];
    const grupos = groupClientSales(vendas, '', clientes);
    expect(grupos.map((g) => g.sales.length)).toEqual([3]);
    for (const name of [grupos[0].clientName, '']) {
      pdf.bodies.length = 0;
      expect(generateClientPendingPdf({ client: { id: grupos[0].clientId, name }, vendas, clientes })).toBe(true);
      expect(pdf.bodies[0]).toHaveLength(3);
    }
  });

  it('com busca ativa, o PDF de cobrança ainda traz todas as vendas pendentes do cliente, e só dele', () => {
    const vendas = [venda('1', 'cli-general', 'Ana', { notes: 'entrega cedo' }), venda('2', 'cli-general', 'Ana'), venda('3', 'cli-general', 'Bia')];
    render(
      <TopBarProvider>
        <TopBarTarget side="end" />
        <GestaoClientesDashboard {...({ clientes: [], vendas, produtos: [], motoristas: [] } as any)} />
      </TopBarProvider>
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Gerar PDF' })[0]);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cedo' } });
    const botao = screen.getByRole('button', { name: 'Gerar PDF' });
    expect(botao.title).toMatch(/todas as vendas pendentes/);
    fireEvent.click(botao);
    expect(pdf.bodies.map((rows) => rows.map((row) => row[1]))).toEqual([['Produto 1', 'Produto 2'], ['Produto 1', 'Produto 2']]);
  });

  it('venda com frete e sem valor gravado mostra quantidade x tarifa, não R$ 0,00', () => {
    const vendas = [venda('1', 'cli-general', 'Ana', { quantity: 10, freightPayable: 'YES', driverPlate: 'João / ABC-1234' })];
    render(<GestaoClientesDashboard {...({ clientes: [], vendas, produtos: [], motoristas: [], freightRatePerTon: 22 } as any)} />);
    expect(screen.getByText(/220,00/)).toBeTruthy();
  });

  it('busca aceita data brasileira, nome sem acento e o nome atual do cliente', () => {
    const vendas = [venda('1', 'cli-general', 'José'), venda('2', 'k1', 'Nome Velho', { date: '2026-11-05' })];
    const clientes = [cliente('k1', 'Nome Novo')];
    expect(resumo(vendas, clientes, '10/12')).toEqual({ José: ['1'] });
    expect(resumo(vendas, clientes, 'jose')).toEqual({ José: ['1'] });
    expect(resumo(vendas, clientes, 'nome novo')).toEqual({ 'Nome Novo': ['2'] });
  });

  it('nome para exibir: atual pelo id, gravado quando não há cadastro', () => {
    const clientes = [cliente('k2', 'Ana'), cliente('k1', 'Ana Silva')];
    expect(clientDisplayName(venda('1', 'k1', 'Ana'), clientes)).toBe('Ana Silva');
    expect(clientDisplayName(venda('2', 'x', 'Fulano'), clientes)).toBe('Fulano');
    expect(clientDisplayName(venda('3', undefined, ''), clientes)).toBe('Cliente Direto');
  });
});

describe('cliente repetido', () => {
  const setup = (clientes: any[], vendas: any[] = []) => {
    const showToast = vi.fn();
    const hook = renderHook(() => {
      const [database, mutateDatabase] = useState<KlabinDatabase>({ ...regressionDatabase(), Clientes: clientes, Vendas: vendas });
      return { database, ...useClienteVendaHandlers({ database, mutateDatabase, showToast, isDateLocked: () => false }) };
    });
    return { ...hook, showToast, nomes: () => hook.result.current.database.Clientes!.map((c) => c.name) };
  };

  it('o handler recusa cadastro e edição com nome repetido', () => {
    const t = setup([cliente('k1', 'José Lima'), cliente('k2', 'Bia')]);
    let aceitos: unknown[] = [];
    act(() => { aceitos = [t.result.current.handleAddClient({ name: 'jose  lima' }), t.result.current.handleUpdateClient(cliente('k2', 'JOSÉ LIMA'))]; });
    expect(aceitos).toEqual([false, false]);
    expect(t.nomes()).toEqual(['José Lima', 'Bia']);
    expect(cloud.upsert).not.toHaveBeenCalled();
    expect(t.showToast.mock.calls[0][0]).toMatch(/José Lima/);
  });

  it('dois iguais já existentes: dá para editar o contato e excluir o que não tem vendas', () => {
    const t = setup([cliente('k1', 'Ana'), cliente('k2', 'Ana')], [venda('1', 'k1', 'Ana')]);
    let aceito: unknown;
    act(() => { aceito = t.result.current.handleUpdateClient({ ...cliente('k2', 'Ana'), contact: '9999' }); });
    expect(aceito).toBe(true);
    expect(t.result.current.database.Clientes![1].contact).toBe('9999');
    act(() => t.result.current.handleDeleteClient('k1'));
    expect(t.nomes()).toHaveLength(2);
    act(() => t.result.current.handleDeleteClient('k2'));
    expect(t.nomes()).toHaveLength(1);
  });

  it('o formulário fica aberto com o que foi digitado', () => {
    const onUpdateClient = vi.fn(() => false);
    const props: any = { clientes: [cliente('k1', 'Ana'), cliente('k2', 'Bia')], vendas: [], produtos: [], motoristas: [], onUpdateClient, activeSubTab: 'CLIENTS' };
    render(<GestaoClientesDashboard {...props} />);
    fireEvent.click(screen.getAllByTitle('Editar cliente')[1]);
    const nome = document.querySelector('.modal input') as HTMLInputElement;
    fireEvent.change(nome, { target: { value: 'ana' } });
    fireEvent.submit(document.querySelector('.modal form')!);
    expect(onUpdateClient).not.toHaveBeenCalled();
    expect(alertSpy.mock.calls[0][0]).toMatch(/Já existe/);
    expect(nome.value).toBe('ana');
    // Recusa vinda do handler também não fecha.
    fireEvent.change(nome, { target: { value: 'Bia Souza' } });
    fireEvent.submit(document.querySelector('.modal form')!);
    expect(onUpdateClient).toHaveBeenCalledTimes(1);
    expect(nome.isConnected).toBe(true);
  });
});
