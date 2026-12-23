import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordModal } from '../components/RecordModal';
import { useSalesController } from '../components/sales/useSalesController';
import { normalizeIsoDate, timestampToLocalDate } from '../utils/formatters';

const alertSpy = vi.fn();
beforeEach(() => { alertSpy.mockClear(); vi.stubGlobal('alert', alertSpy); });
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); });

// Cada chamada devolve listas novas, como acontece a cada snapshot da nuvem.
const produtos = () => [{ id: 'p1', name: 'Refil', unitOfMeasure: 'ton', referencePrice: 130, status: 'ACTIVE' as const, createdAt: '2026-01-01T00:00:00Z' }];
const base = { isOpen: true, tableType: 'Cargas' as const, clientes: [], onClose: () => {}, freightRatePerTon: 15 };
const carga = (over = {}) => ({ id: 'c1', date: '2026-12-01', product: 'Refil', productId: 'p1', quantityTons: 10, valuePerTon: 100, totalValue: 1000, ...over });
const notes = () => document.querySelector('textarea') as HTMLTextAreaElement;
const quantity = () => document.querySelector('input[type=number]') as HTMLInputElement;
const price = () => document.querySelector('input[inputmode=decimal]') as HTMLInputElement;

describe('formulário de carga e depósito', () => {
  it('a observação de uma carga não vaza para a próxima editada', () => {
    const primeira = carga({ notes: 'NOTA DA CARGA 1' });
    const view = render(<RecordModal {...base} motoristas={[]} produtos={produtos()} recordToEdit={primeira} onSave={() => true} />);
    expect(notes().value).toBe('NOTA DA CARGA 1');
    view.rerender(<RecordModal {...base} motoristas={[]} isOpen={false} produtos={produtos()} recordToEdit={primeira} onSave={() => true} />);
    view.rerender(<RecordModal {...base} motoristas={[]} produtos={produtos()} recordToEdit={carga({ id: 'c2' })} onSave={() => true} />);
    expect(notes().value).toBe('');
  });

  it('sincronização com o formulário aberto não apaga o que está sendo digitado', () => {
    const view = render(<RecordModal {...base} motoristas={[]} produtos={produtos()} recordToEdit={null} onSave={() => true} />);
    fireEvent.change(quantity(), { target: { value: '33.3' } });
    fireEvent.change(notes(), { target: { value: 'digitando' } });
    view.rerender(<RecordModal {...base} motoristas={[]} produtos={produtos()} recordToEdit={null} onSave={() => true} />);
    expect([quantity().value, notes().value]).toEqual(['33.3', 'digitando']);
  });

  it('reabrir para um lançamento novo começa em branco', () => {
    const view = render(<RecordModal {...base} motoristas={[]} produtos={produtos()} recordToEdit={null} onSave={() => true} />);
    fireEvent.change(notes(), { target: { value: 'rascunho abandonado' } });
    view.rerender(<RecordModal {...base} motoristas={[]} isOpen={false} produtos={produtos()} recordToEdit={null} onSave={() => true} />);
    view.rerender(<RecordModal {...base} motoristas={[]} produtos={produtos()} recordToEdit={null} onSave={() => true} />);
    expect(notes().value).toBe('');
  });

  it.each([['quantidade', quantity, '0'], ['preço', price, '0']])('recusa carga com %s zero, em vez de aceitar e descartar depois', (_nome, campo, valor) => {
    const onSave = vi.fn(() => true);
    render(<RecordModal {...base} motoristas={[]} produtos={produtos()} recordToEdit={null} onSave={onSave} />);
    fireEvent.change(quantity(), { target: { value: '10' } });
    fireEvent.change(campo(), { target: { value: valor } });
    fireEvent.submit(document.querySelector('form')!);
    expect(onSave).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it('aceita quantidade com duas ou três casas decimais', () => {
    render(<RecordModal {...base} motoristas={[]} produtos={produtos()} recordToEdit={null} onSave={() => true} />);
    quantity().focus();
    for (const value of ['21.72', '21.725']) {
      fireEvent.change(quantity(), { target: { value } });
      expect(quantity().checkValidity()).toBe(true);
    }
  });

  it('às 22h o lançamento novo sai com a data de hoje, não a de amanhã', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-31T22:00:00-03:00'));
    render(<RecordModal {...base} motoristas={[]} produtos={produtos()} recordToEdit={null} onSave={() => true} />);
    expect((document.querySelector('input[type=date]') as HTMLInputElement).value).toBe('2026-12-31');
    expect(normalizeIsoDate(undefined)).toBe('2026-12-31');
  });

  it('pagamento feito à noite aparece no dia certo; data sem hora não muda', () => {
    expect(timestampToLocalDate('2027-01-01T01:30:00.000Z')).toBe('2026-12-31');
    expect(timestampToLocalDate('2026-12-31T00:00:00.000Z')).toBe('2026-12-31');
    expect(timestampToLocalDate('2026-12-31')).toBe('2026-12-31');
  });
});

describe('formulário de venda', () => {
  const venda = (over = {}): any => ({ id: 'v1', date: '2026-11-10', clientId: 'k1', clientName: 'Fulano', product: 'Refil', quantity: 1, unitPrice: 10, totalValue: 10, status: 'PENDING', notes: '', createdAt: '2026-11-10T12:00:00Z', ...over });
  const setup = (v: any, over: any = {}) => {
    const onUpdateVenda = vi.fn();
    const { result } = renderHook(() => useSalesController({ clientes: [], vendas: [v], produtos: produtos(), motoristas: [], onUpdateVenda, ...over } as any));
    act(() => result.current.openVendaModal(v));
    return { result, onUpdateVenda, save: () => act(() => result.current.handleSaveVendaModal({ preventDefault() {} } as any)) };
  };

  it('editar venda de cliente sem cadastro mantém o nome gravado', () => {
    const { onUpdateVenda, save } = setup(venda());
    save();
    expect(onUpdateVenda.mock.calls[0][0]).toMatchObject({ clientId: 'k1', clientName: 'Fulano' });
  });

  it('arredonda o total para centavos', () => {
    const { result, onUpdateVenda, save } = setup(venda());
    act(() => { result.current.handleVendaQuantityChange('21.72'); result.current.setVendaUnitPrice('130,33'); });
    save();
    expect(onUpdateVenda.mock.calls[0][0].totalValue).toBe(2830.77);
  });

  it('recusa quantidade ou preço zerados', () => {
    const { result, onUpdateVenda, save } = setup(venda());
    act(() => result.current.handleVendaQuantityChange('0'));
    save();
    act(() => { result.current.handleVendaQuantityChange('2'); result.current.setVendaUnitPrice('0'); });
    save();
    expect(onUpdateVenda).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledTimes(2);
  });

  it('não deixa tirar o frete de uma venda cujo frete já foi pago', () => {
    const { result, onUpdateVenda, save } = setup(venda({ freightPayable: 'YES', freightCost: 50, freightStatus: 'PAID', freightPaidAt: '2026-11-12T12:00:00Z' }));
    act(() => result.current.setVendaFreightPayable('NO'));
    save();
    expect(onUpdateVenda).not.toHaveBeenCalled();
    expect(alertSpy.mock.calls[0][0]).toMatch(/já foi pago/);
  });

  it('não tira uma venda de mês trancado trocando a data', () => {
    const { result, onUpdateVenda, save } = setup(venda(), { lockedMonths: ['2026-11'] });
    act(() => result.current.setVendaDate('2026-12-05'));
    save();
    expect(onUpdateVenda).not.toHaveBeenCalled();
  });
});
