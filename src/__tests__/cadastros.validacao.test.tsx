import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';
import { TableProdutos } from '../components/TableProdutos';
import { TableMotoristas } from '../components/TableMotoristas';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';
import { useProdutoHandlers } from '../hooks/useProdutoHandlers';
import { useMotoristaHandlers } from '../hooks/useMotoristaHandlers';
import type { KlabinDatabase } from '../types';

const cloud = vi.hoisted(() => ({ upsert: vi.fn(), remove: vi.fn() }));
vi.mock('../utils/firebaseSync', () => ({ upsertFirestoreRecord: cloud.upsert, deleteFirestoreRecord: cloud.remove }));

const TopBar = ({ children }: { children?: React.ReactNode }) => (
  <TopBarProvider><header><TopBarTarget side="start" /><TopBarTarget side="end" /></header>{children}</TopBarProvider>
);
const alertMock = vi.fn();
beforeEach(() => { vi.stubGlobal('alert', alertMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const toast = vi.fn();
function setup(patch: Partial<KlabinDatabase> = {}) {
  return renderHook(() => {
    const [database, mutateDatabase] = useState<KlabinDatabase>({ ...regressionDatabase(), ...patch });
    const params = { database, mutateDatabase, showToast: toast };
    return { database, ...useProdutoHandlers(params), ...useMotoristaHandlers(params) };
  });
}
const run = <T,>(fn: () => T): T => { let value!: T; act(() => { value = fn(); }); return value; };

const produto = (id: string, name: string, extra = {}) =>
  ({ id, name, unitOfMeasure: 'ton', referencePrice: 100, status: 'ACTIVE' as const, createdAt: '2026-08-01T12:00:00Z', ...extra });
const motorista = (id: string, name: string, licensePlate: string, extra = {}) =>
  ({ id, name, licensePlate, status: 'ACTIVE' as const, createdAt: '2026-08-01T12:00:00Z', ...extra });

describe('produto: preço de referência', () => {
  it.each([undefined, 0, -5, NaN])('o handler recusa preço %s, em vez de gravar R$ 250 ou R$ 0', (referencePrice) => {
    const { result } = setup();
    expect(run(() => result.current.handleAddProduto({ name: 'Eucalipto', referencePrice }))).toBe(false);
    expect(run(() => result.current.handleUpdateProduto(produto('p1', 'Pinus Teste', { referencePrice })))).toBe(false);
    expect(result.current.database.Produtos).toEqual(regressionDatabase().Produtos);
    expect(cloud.upsert).not.toHaveBeenCalled();
  });

  const renderTable = (props = {}) => {
    const onAddRecord = vi.fn(); const onUpdateRecord = vi.fn();
    render(<TableProdutos records={[produto('p1', 'Pinus Teste')]} searchTerm="" onAddRecord={onAddRecord} onUpdateRecord={onUpdateRecord} onDeleteRecord={vi.fn()} {...props} />, { wrapper: TopBar });
    return { onAddRecord, onUpdateRecord };
  };
  const priceField = () => document.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
  const submit = () => fireEvent.submit(document.querySelector('form')!);

  it('o produto novo começa sem preço e o formulário não fecha com preço inválido', () => {
    const { onAddRecord } = renderTable();
    fireEvent.click(screen.getByRole('button', { name: 'Novo Produto' }));
    expect(priceField().value).toBe('');
    fireEvent.change(screen.getByPlaceholderText('Ex: Eucalipto Tora'), { target: { value: 'Eucalipto' } });
    for (const value of ['', '0', 'abc', '-10']) {
      fireEvent.change(priceField(), { target: { value } });
      submit();
    }
    expect(alertMock).toHaveBeenCalledTimes(4);
    expect(onAddRecord).not.toHaveBeenCalled();
    fireEvent.change(priceField(), { target: { value: '180,50' } });
    submit();
    expect(onAddRecord).toHaveBeenCalledWith(expect.objectContaining({ name: 'Eucalipto', referencePrice: 180.5 }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a edição com preço vazio não grava R$ 0', () => {
    const { onUpdateRecord } = renderTable();
    fireEvent.click(screen.getByTitle('Editar produto'));
    fireEvent.change(priceField(), { target: { value: '' } });
    submit();
    expect(onUpdateRecord).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('o formulário fica aberto quando o handler recusa', () => {
    renderTable({ onUpdateRecord: () => false });
    fireEvent.click(screen.getByTitle('Editar produto'));
    submit();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('a busca ignora acento', () => {
    renderTable({ records: [produto('p1', 'Pínus Tratado'), produto('p2', 'Eucalipto')], searchTerm: 'pinus' });
    expect(screen.getByText('Pínus Tratado')).toBeTruthy();
    expect(screen.queryByText('Eucalipto')).toBeNull();
  });
});

describe('cadastros repetidos', () => {
  it('produto com o mesmo nome é bloqueado ao criar e ao renomear', () => {
    const { result } = setup({ Produtos: [produto('p1', 'Pinus Teste'), produto('p2', 'Eucalipto')] });
    expect(run(() => result.current.handleAddProduto({ name: ' PÍNUS  teste', referencePrice: 90 }))).toBe(false);
    expect(run(() => result.current.handleUpdateProduto(produto('p2', 'pinus teste')))).toBe(false);
    expect(result.current.database.Produtos!.map((p) => p.name)).toEqual(['Pinus Teste', 'Eucalipto']);
    expect(cloud.upsert).not.toHaveBeenCalled();
    expect(run(() => result.current.handleAddProduto({ name: 'Cedro', referencePrice: 90 }))).toBe(true);
  });

  it('produtos que já são repetidos ainda aceitam mudar o preço', () => {
    const { result } = setup({ Produtos: [produto('p1', 'Pinus'), produto('p2', 'pinus')] });
    expect(run(() => result.current.handleUpdateProduto(produto('p2', 'pinus', { referencePrice: 130 })))).toBe(true);
    expect(result.current.database.Produtos![1].referencePrice).toBe(130);
  });

  it('motorista com a mesma placa é bloqueado, mesmo inativo; o mesmo nome com outra placa é aceito', () => {
    const { result } = setup({ Motoristas: [motorista('m1', 'João', 'ABC-1234', { status: 'INACTIVE' })] });
    expect(run(() => result.current.handleAddMotorista(motorista('m2', 'Pedro', 'abc1234')))).toBe(false);
    expect(alertMock).toHaveBeenLastCalledWith(expect.stringContaining('inativo'));
    expect(result.current.database.Motoristas).toHaveLength(1);
    expect(run(() => result.current.handleAddMotorista(motorista('m3', 'João', 'XYZ-9999')))).toBe(true);
    expect(run(() => result.current.handleUpdateMotorista(motorista('m3', 'João', 'ABC 1234')))).toBe(false);
    expect(result.current.database.Motoristas!.map((m) => m.licensePlate)).toEqual(['ABC-1234', 'XYZ-9999']);
  });

  it('mesmo nome sem placa nos dois é recusado; com placa ou nome que diferencie, passa', () => {
    const { result } = setup({ Motoristas: [motorista('m1', 'Zé Beto', ''), motorista('m2', 'Ana', '')] });
    expect(run(() => result.current.handleAddMotorista(motorista('m3', 'ze  beto', 'SEM PLACA')))).toBe(false);
    expect(toast).toHaveBeenLastCalledWith(expect.stringContaining('Informe a placa ou um nome que diferencie'));
    expect(run(() => result.current.handleUpdateMotorista(motorista('m2', 'Zé Beto', '')))).toBe(false);
    expect(cloud.upsert).not.toHaveBeenCalled();
    expect(run(() => result.current.handleAddMotorista(motorista('m3', 'Zé Beto', 'ABC-1234')))).toBe(true);
    expect(run(() => result.current.handleAddMotorista(motorista('m4', 'Zé Beto Filho', '')))).toBe(true);
  });

  it('homônimos sem placa já cadastrados continuam editáveis', () => {
    const { result } = setup({ Motoristas: [motorista('m1', 'Beto', ''), motorista('m2', 'Beto', '')] });
    expect(run(() => result.current.handleUpdateMotorista(motorista('m2', 'Beto', '', { pixKey: 'x' })))).toBe(true);
    expect(run(() => result.current.handleUpdateMotorista(motorista('m2', 'Beto', 'ABC-1234')))).toBe(true);
  });

  it('dois motoristas "SEM PLACA" são aceitos', () => {
    const { result } = setup({ Motoristas: [motorista('m1', 'João', 'SEM PLACA')] });
    expect(run(() => result.current.handleAddMotorista(motorista('m2', 'Pedro', 'SEM PLACA')))).toBe(true);
    expect(result.current.database.Motoristas).toHaveLength(2);
  });

  it('motoristas que já têm a placa repetida ainda aceitam mudar o telefone', () => {
    const { result } = setup({ Motoristas: [motorista('m1', 'João', 'ABC-1234'), motorista('m2', 'Pedro', 'ABC-1234')] });
    expect(run(() => result.current.handleUpdateMotorista(motorista('m2', 'Pedro', 'ABC-1234', { phone: '42 9999' })))).toBe(true);
    expect(result.current.database.Motoristas![1].phone).toBe('42 9999');
  });

  const renderDrivers = (motoristas: any[], props = {}) => {
    render(<TableMotoristas cargas={[]} vendas={[]} motoristas={motoristas} freightRatePerTon={15} searchTerm="" onPayFreight={vi.fn()} onRevertFreight={vi.fn()} onToggleSingleFreight={vi.fn()} onAddMotorista={vi.fn()} onUpdateMotorista={vi.fn()} onDeleteMotorista={vi.fn()} {...props} />, { wrapper: TopBar });
    fireEvent.click(screen.getByRole('button', { name: /^Motoristas \(/ }));
  };

  it('o formulário de motorista não fecha quando o handler recusa', () => {
    renderDrivers([], { onAddMotorista: () => false });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar Motorista' }));
    fireEvent.change(screen.getByPlaceholderText('Ex: João da Silva'), { target: { value: 'Pedro' } });
    fireEvent.submit(document.querySelector('form')!);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByDisplayValue('Pedro')).toBeTruthy();
  });

  it('motorista inativo pode ser reativado pela edição', () => {
    const onUpdateMotorista = vi.fn();
    renderDrivers([motorista('m1', 'João', 'ABC-1234', { status: 'INACTIVE' })], { onUpdateMotorista });
    fireEvent.click(screen.getByTitle('Editar motorista'));
    fireEvent.change(screen.getByDisplayValue('Inativo'), { target: { value: 'ACTIVE' } });
    fireEvent.submit(document.querySelector('form')!);
    expect(onUpdateMotorista).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1', status: 'ACTIVE' }));
  });
});

describe('exclusão de motorista', () => {
  const carga = (extra: object) => [{ ...regressionDatabase().Cargas[0], driverId: undefined, driverPlate: undefined, ...extra }] as any;
  const excluir = (driver: any, extra: object, others: any[] = []) => {
    const { result } = setup({ Motoristas: [driver, ...others], Cargas: carga(extra), Vendas: [] });
    act(() => result.current.handleDeleteDriver(driver.id));
    return result.current.database.Motoristas!.find((m) => m.id === driver.id)?.status;
  };

  it.each([
    [{ licensePlate: 'abc1234' }],
    [{ driverPlate: 'joao silva / abc-1234' }],
    [{ driverPlate: 'JOÃO SILVA - ABC-1234' }],
    [{ driverPlate: 'João Silva / OLD-0001' }],
    [{ driverPlate: 'joão silva' }],
    [{ motoristaId: 'm9' }],
  ])('com frete vinculado (%o) é inativado, não apagado', (extra) => {
    expect(excluir(motorista('m9', 'João Silva', 'ABC-1234'), extra)).toBe('INACTIVE');
    expect(cloud.remove).not.toHaveBeenCalled();
    expect(toast.mock.lastCall![0]).not.toMatch(/soft delete/i);
  });

  it('sem placa e sem frete próprio é apagado, mesmo havendo cargas sem placa', () => {
    expect(excluir(motorista('m9', 'João Silva', ''), { licensePlate: '', driverPlate: '' })).toBeUndefined();
    expect(cloud.remove).toHaveBeenCalledWith('motoristas', 'm9');
  });

  it('carga que já é de outro motorista cadastrado com o mesmo nome não conta como vínculo', () => {
    expect(excluir(motorista('m9', 'João Silva', 'XYZ-0000'), { driverId: 'm1', driverPlate: 'João Silva / ABC-1234' }, [motorista('m1', 'João Silva', 'ABC-1234')])).toBeUndefined();
  });
});
