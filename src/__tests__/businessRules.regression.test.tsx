import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';
import { useSalesController } from '../components/sales/useSalesController';
import { useCargaDepositoHandlers } from '../hooks/useCargaDepositoHandlers';
import { useClienteVendaHandlers } from '../hooks/useClienteVendaHandlers';
import { useFreightHandlers } from '../hooks/useFreightHandlers';
import { getPendingFreightTotal } from '../utils/freightUtils';
import type { KlabinDatabase, VendaRecord } from '../types';

const cloud = vi.hoisted(() => ({ upsert: vi.fn(), remove: vi.fn() }));
vi.mock('../utils/firebaseSync', () => ({ upsertFirestoreRecord: cloud.upsert, deleteFirestoreRecord: cloud.remove }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const agostoTrancado = (date?: string) => Boolean(date?.startsWith('2026-08'));
function setup<R>(hook: (params: any) => R, db: KlabinDatabase, isDateLocked: (date?: string) => boolean = () => false) {
  const state = { db };
  const showToast = vi.fn();
  const mutateDatabase = (update: (prev: KlabinDatabase) => KlabinDatabase) => (state.db = update(state.db));
  const { result } = renderHook(() => hook({ database: db, mutateDatabase, showToast, isDateLocked }));
  return { state, showToast, result };
}
const comVenda = (over: Partial<VendaRecord>) => {
  const db = regressionDatabase();
  return { ...db, Cargas: [], Vendas: [{ ...db.Vendas![0], ...over }] };
};

describe('mês trancado vale também para a data já gravada', () => {
  it('carga e depósito não saem do mês pela troca de data', () => {
    const db = regressionDatabase();
    const { state, result } = setup(useCargaDepositoHandlers, db, agostoTrancado);
    let salvou: unknown;
    act(() => { salvou = result.current.handleSaveCargaOrDeposito('Cargas', { ...db.Cargas[0], date: '2026-09-01' }); });
    expect(salvou).toBe(false);
    act(() => { salvou = result.current.handleSaveCargaOrDeposito('Depositos_Klabin', { ...db.Depositos_Klabin[0], date: '2026-09-01' }); });
    expect(salvou).toBe(false);
    act(() => result.current.handleUpdateCargaRecord({ ...db.Cargas[0], date: '2026-09-01' }));
    act(() => result.current.handleUpdateDepositoRecord({ ...db.Depositos_Klabin[0], date: '2026-09-01' }));
    expect(state.db).toBe(db);
    expect(cloud.upsert).not.toHaveBeenCalled();
  });

  it('venda não sai do mês pela troca de data', () => {
    const db = regressionDatabase();
    const { state, result } = setup(useClienteVendaHandlers, db, agostoTrancado);
    act(() => result.current.handleUpdateVenda({ ...db.Vendas![0], date: '2026-09-01' }));
    expect(state.db).toBe(db);
    expect(cloud.upsert).not.toHaveBeenCalled();
  });

  it('mês trancado com a confirmação de exclusão aberta impede a exclusão', () => {
    const db = regressionDatabase();
    let trancado = false;
    const { state, result } = setup(useCargaDepositoHandlers, db, () => trancado);
    act(() => result.current.handleDeleteCarga('c1'));
    trancado = true;
    act(() => { result.current.handleConfirmDelete(); });
    expect(state.db).toBe(db);
    expect(cloud.remove).not.toHaveBeenCalled();
  });
});

describe('cliente e venda', () => {
  it.each([['pelo id', {}], ['só pelo nome', { clientId: '', clientName: ' cliente teste ' }]])('cliente com venda ligada %s não é excluído', (_caso, over) => {
    const { state, showToast, result } = setup(useClienteVendaHandlers, comVenda(over));
    act(() => result.current.handleDeleteClient('cl1'));
    expect(state.db.Clientes).toHaveLength(1);
    expect(cloud.remove).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/não pode ser excluído/));
  });

  it('venda nova com quantidade ou preço zerados é recusada', () => {
    const { state, result } = setup(useClienteVendaHandlers, regressionDatabase());
    const nova = { date: '2026-09-01', clientId: 'cl1', clientName: 'Cliente Teste', product: 'Pinus Teste' };
    act(() => result.current.handleAddVenda({ ...nova, quantity: 0, unitPrice: 10 }));
    act(() => result.current.handleAddVenda({ ...nova, quantity: 1, unitPrice: 0 }));
    expect(state.db.Vendas).toHaveLength(1);
  });
});

describe('venda cancelada', () => {
  const cancelada = () => comVenda({ status: 'CANCELLED' });

  it('não gera frete a pagar, valor a receber nem receita', () => {
    const db = cancelada();
    const { result } = renderHook(() => useSalesController({ clientes: [], vendas: db.Vendas, produtos: [], motoristas: [] } as any));
    expect(getPendingFreightTotal(db)).toBe(0);
    expect([result.current.totalPendingVendas, result.current.totalVendaSum]).toEqual([0, 0]);
  });

  it('não volta a ser paga pelo botão de situação nem pela quitação do motorista', () => {
    const db = cancelada();
    const vendas = setup(useClienteVendaHandlers, db);
    act(() => vendas.result.current.handleToggleVendaStatus('v1'));
    expect(vendas.state.db.Vendas![0].status).toBe('CANCELLED');
    const fretes = setup(useFreightHandlers, db);
    act(() => fretes.result.current.handlePayFreightForDriver('m1'));
    expect(fretes.state.db.Vendas![0].freightStatus).toBe('PENDING');
    expect(cloud.upsert).not.toHaveBeenCalled();
  });
});
