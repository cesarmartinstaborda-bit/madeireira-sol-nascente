import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GestaoClientesDashboard } from '../components/GestaoClientesDashboard';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';
import { useSalesController } from '../components/sales/useSalesController';
import { todayIsoDate } from '../utils/formatters';

const alertSpy = vi.fn();
beforeEach(() => { alertSpy.mockClear(); vi.stubGlobal('alert', alertSpy); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const clientes = [{ id: 'k1', name: 'Ana', contact: '', notes: '', createdAt: '' }, { id: 'k2', name: 'Bia', contact: '', notes: '', createdAt: '' }];
const produtos = [
  { id: 'p1', name: 'Refil', unitOfMeasure: 'ton', referencePrice: 130, status: 'ACTIVE' as const, createdAt: '' },
  { id: 'p2', name: 'Tábua', unitOfMeasure: 'pc', referencePrice: 20, status: 'ACTIVE' as const, createdAt: '' },
];
const motoristas = [
  { id: 'm0', name: 'Sem Placa', licensePlate: '', status: 'ACTIVE' as const },
  { id: 'm1', name: 'João', licensePlate: 'ABC-1234', status: 'ACTIVE' as const },
  { id: 'm2', name: 'Pedro', licensePlate: 'XYZ-9999', status: 'ACTIVE' as const },
];
const hoje = todayIsoDate();
const venda = (over = {}): any => ({ id: 'v1', date: hoje, clientId: 'k1', clientName: 'Ana', product: 'Refil', productId: 'p1', quantity: 10, unitPrice: 130, totalValue: 1300, status: 'PENDING', notes: '', createdAt: '2026-01-01T12:00:00Z', ...over });
const comFrete = (over = {}) => venda({ freightPayable: 'YES', freightCost: 150, freightStatus: 'PENDING', driverId: 'm1', motoristaId: 'm1', driverPlate: 'João / ABC-1234', licensePlate: 'ABC-1234', ...over });
const pago = (over = {}) => comFrete({ freightStatus: 'PAID', freightPaidAt: '2026-11-12T12:00:00Z', ...over });

const setup = (v?: any, over: any = {}) => {
  const onAddVenda = vi.fn();
  const onUpdateVenda = vi.fn();
  const hook = renderHook((props: any) => useSalesController(props), {
    initialProps: { clientes, vendas: v ? [v] : [], produtos, motoristas, onAddVenda, onUpdateVenda, ...over },
  });
  const { result } = hook;
  act(() => result.current.openVendaModal(v));
  const select = (value: string) => ({ target: { value } }) as any;
  return {
    ...hook, onAddVenda, onUpdateVenda,
    produto: (id: string) => act(() => result.current.handleVendaProductSelectChange(select(id))),
    motorista: (id: string) => act(() => result.current.handleVendaDriverSelectChange(select(id))),
    quantidade: (q: string) => act(() => result.current.handleVendaQuantityChange(q)),
    frete: (valor: string) => act(() => result.current.setVendaFreightCost(valor)),
    save: () => act(() => result.current.handleSaveVendaModal({ preventDefault() {} } as any)),
  };
};

describe('venda nova sem escolhas prontas', () => {
  it('abre sem cliente, sem produto e sem preço, e exige os dois', () => {
    const t = setup();
    expect([t.result.current.vendaClientId, t.result.current.vendaProductId, t.result.current.vendaUnitPrice]).toEqual(['', '', '']);
    t.produto('p1');
    t.save();
    expect(alertSpy.mock.calls[0][0]).toMatch(/cliente/i);
    act(() => t.result.current.setVendaClientId('k2'));
    t.produto('');
    t.save();
    expect(alertSpy.mock.calls[1][0]).toMatch(/produto/i);
    t.produto('p1');
    t.save();
    expect(t.onAddVenda.mock.calls).toEqual([[expect.objectContaining({ clientId: 'k2', clientName: 'Bia', productId: 'p1', unitPrice: 130 })]]);
  });

  it('sem cliente cadastrado continua valendo o Cliente Direto', () => {
    const t = setup(undefined, { clientes: [] });
    t.produto('p1');
    t.save();
    expect(t.onAddVenda.mock.calls[0][0].clientName).toBe('Cliente Direto');
  });

  it('a tela mostra "Selecione um cliente..." e "Selecione um produto..." obrigatórios', () => {
    render(
      <TopBarProvider>
        <TopBarTarget side="end" />
        <GestaoClientesDashboard {...({ clientes, vendas: [], produtos, motoristas } as any)} />
      </TopBarProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Nova Venda' }));
    const campos = [...document.querySelectorAll<HTMLSelectElement>('.modal select[required]')];
    expect(campos.map((el) => [el.selectedOptions[0].text, el.checkValidity()])).toEqual([['Selecione um cliente...', false], ['Selecione um produto...', false]]);
  });
});

describe('frete acompanha a quantidade só enquanto for o sugerido', () => {
  it('venda nova: acompanha até ser digitado', () => {
    const t = setup(undefined, { defaultSaleFreightPayable: true });
    t.quantidade('10');
    expect(t.result.current.vendaFreightCost).toBe('150,00');
    t.frete('200');
    t.quantidade('20');
    expect(t.result.current.vendaFreightCost).toBe('200');
  });

  it.each([['igual à tarifa', 150, '300,00'], ['combinado', 90, '90,00']])('edição com frete %s', (_nome, freightCost, esperado) => {
    const t = setup(comFrete({ freightCost }));
    t.quantidade('20');
    expect(t.result.current.vendaFreightCost).toBe(esperado);
  });

  it('frete combinado sobrevive a trocar para "Não" e voltar para "Sim"', () => {
    const t = setup(comFrete({ freightCost: 90 }));
    act(() => t.result.current.setVendaFreightPayable('NO'));
    act(() => t.result.current.setVendaFreightPayable('YES'));
    expect(t.result.current.vendaFreightCost).toBe('90,00');
  });

  it('ligar o frete em uma venda sem frete sugere a tarifa da quantidade atual', () => {
    const t = setup(venda({ freightPayable: 'NO', freightCost: 0 }));
    t.quantidade('4');
    act(() => t.result.current.setVendaFreightPayable('YES'));
    expect(t.result.current.vendaFreightCost).toBe('60,00');
  });
});

describe('frete já pago', () => {
  it('mudar a quantidade não muda o frete pago', () => {
    const t = setup(pago());
    t.quantidade('20');
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ quantity: 20, freightCost: 150, freightStatus: 'PAID', driverId: 'm1' });
  });

  it('trocar motorista ou valor é recusado', () => {
    const motorista = setup(pago());
    motorista.motorista('m2');
    motorista.save();
    const valor = setup(pago());
    valor.frete('999');
    valor.save();
    expect(motorista.onUpdateVenda).not.toHaveBeenCalled();
    expect(valor.onUpdateVenda).not.toHaveBeenCalled();
    expect(alertSpy.mock.calls.map(([m]) => m)).toEqual([expect.stringMatching(/Reverta o pagamento/), expect.stringMatching(/Reverta o pagamento/)]);
  });

  it('a tela trava os dois campos e explica o motivo', () => {
    render(<GestaoClientesDashboard {...({ clientes, vendas: [pago()], produtos, motoristas } as any)} />);
    fireEvent.click(screen.getByTitle('Editar venda'));
    const campos = [...document.querySelectorAll<HTMLInputElement>('.modal select, .modal input')].filter((el) => el.disabled);
    expect(campos.map((el) => el.value)).toEqual(['m1', '150,00']);
    expect(screen.getByText(/Reverta o pagamento/)).toBeTruthy();
  });

  it('frete pago por outro computador com o formulário aberto não volta a pendente', () => {
    const t = setup(comFrete());
    t.rerender({ clientes, vendas: [pago()], produtos, motoristas, onUpdateVenda: t.onUpdateVenda });
    act(() => t.result.current.setVendaNotes('obs'));
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ notes: 'obs', freightStatus: 'PAID', freightPaidAt: '2026-11-12T12:00:00Z' });
  });

  it('frete pago antigo sem motorista aceita a identificação, sem mudar o valor', () => {
    const t = setup(pago({ driverId: undefined, motoristaId: undefined, driverPlate: undefined, licensePlate: undefined }));
    t.save();
    expect(alertSpy.mock.calls[0][0]).toMatch(/motorista/);
    t.motorista('m2');
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ driverId: 'm2', freightCost: 150, freightStatus: 'PAID' });
  });

  it('frete novo nunca nasce pago por sobra de um status antigo', () => {
    const t = setup(venda({ freightPayable: 'NO', freightCost: 0, freightStatus: 'PAID' }));
    act(() => t.result.current.setVendaFreightPayable('YES'));
    t.motorista('m1');
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ freightCost: 150, freightStatus: 'PENDING' });
  });
});

describe('valor e motorista do frete', () => {
  it.each(['0', '', 'abc', '-5'])('recusa frete a pagar com valor "%s"', (valor) => {
    const t = setup(comFrete());
    t.frete(valor);
    t.save();
    expect(t.onUpdateVenda).not.toHaveBeenCalled();
    expect(alertSpy.mock.calls[0][0]).toMatch(/frete/);
  });

  it('exige motorista também na edição de venda antiga sem motorista, e aceita avulso', () => {
    const t = setup(comFrete({ driverId: undefined, motoristaId: undefined, driverPlate: '  ', licensePlate: undefined }));
    t.save();
    expect(t.onUpdateVenda).not.toHaveBeenCalled();
    expect(alertSpy.mock.calls[0][0]).toMatch(/motorista/);
    act(() => t.result.current.setVendaDriverPlate('Carlos / QQQ-0000'));
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ driverPlate: 'Carlos / QQQ-0000', driverId: undefined });
  });

  it.each([
    ['Carlos / QQQ-0000', ''],
    ['Carlos / ABC-12345', ''],
    ['João - abc-1234', 'm1'],
  ])('avulso "%s" só vira cadastrado com placa exata', (driverPlate, esperado) => {
    const t = setup(comFrete({ driverId: undefined, motoristaId: undefined, licensePlate: undefined, driverPlate }));
    expect(t.result.current.vendaDriverId).toBe(esperado);
    expect(t.result.current.vendaDriverPlate).toBe(driverPlate);
  });
});

describe('valores gravados', () => {
  // 10 x 33,335 = 333,35; o total combinado na época foi 333,3.
  const antiga = { unitPrice: 33.335, totalValue: 333.3, freightCost: 150.125 };

  it('salvar sem mudar nada mantém preço, total e frete, inclusive com 3 casas', () => {
    const t = setup(comFrete(antiga));
    expect(t.result.current.vendaTotal).toBe(333.3);
    act(() => t.result.current.setVendaNotes('obs'));
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ ...antiga, notes: 'obs' });
  });

  it('frete pago com 3 casas não impede salvar', () => {
    const t = setup(pago({ freightCost: 151.845 }));
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ freightCost: 151.845, freightStatus: 'PAID' });
  });

  it('mudar a quantidade recalcula com o preço gravado', () => {
    const t = setup(venda(antiga));
    t.quantidade('20');
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ unitPrice: 33.335, totalValue: 666.7 });
  });

  it('trocar o produto e voltar devolve o nome e o preço da venda', () => {
    const t = setup(venda({ product: 'Refil antigo', unitPrice: 77.777, totalValue: 777.77 }));
    t.produto('p2');
    expect(t.result.current.vendaUnitPrice).toBe('20,00');
    t.produto('p1');
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ productId: 'p1', product: 'Refil antigo', unitPrice: 77.777, totalValue: 777.77 });
  });

  it('outro produto com o mesmo preço não herda o total gravado do anterior', () => {
    const t = setup(venda({ unitPrice: 20, quantity: 10, totalValue: 777 }));
    t.produto('p2');
    t.save();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ productId: 'p2', unitPrice: 20, totalValue: 200 });
  });

  it('na tela: o produto inativo da venda continua na lista, o preço sai em reais e a prévia é em centavos', () => {
    const inativo = [{ ...produtos[0], name: 'Refil ', referencePrice: 1250.5, status: 'INACTIVE' }, produtos[1]];
    render(<GestaoClientesDashboard {...({ clientes, vendas: [venda()], produtos: inativo, motoristas } as any)} />);
    fireEvent.click(screen.getByTitle('Editar venda'));
    const produto = document.querySelectorAll<HTMLSelectElement>('.modal select')[1];
    fireEvent.change(produto, { target: { value: 'p2' } });
    expect([...produto.options].map((o) => o.text.replace(/\s/g, ' '))).toEqual(['Tábua, R$ 20,00/pc', 'Refil (inativo), R$ 1.250,50/ton']);
    const [quantidade, preco] = document.querySelectorAll<HTMLInputElement>('.modal .grid input');
    fireEvent.change(quantidade, { target: { value: '1.15' } });
    fireEvent.change(preco, { target: { value: '100,10' } });
    expect(screen.getByText('Total da Venda (Qtd × Preço):').nextElementSibling!.textContent).toMatch(/115,12/);
  });
});

describe('motorista sem placa com frete pago', () => {
  const semPlaca = { ...motoristas[0], id: 'mb', name: 'Beto' };

  it.each([
    ['com id', { driverId: 'mb', motoristaId: 'mb' }, [semPlaca]],
    ['sem cadastro', { driverId: undefined, motoristaId: undefined }, []],
  ])('%s, "Beto / " e "Beto /" são o mesmo motorista', (_nome, ids, cadastro) => {
    const t = setup(pago({ ...ids, driverPlate: undefined, licensePlate: undefined, ...(cadastro.length ? {} : { driverPlate: 'Beto  /' }) }), { motoristas: cadastro });
    act(() => t.result.current.setVendaDriverPlate(cadastro.length ? 'Beto /' : 'beto / '));
    t.save();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(t.onUpdateVenda.mock.calls[0][0]).toMatchObject({ freightCost: 150, freightStatus: 'PAID' });
  });
});

describe('avisos antes de salvar', () => {
  it('quantidade suspeita pergunta e só grava depois de confirmar', () => {
    const t = setup(venda());
    t.quantidade('10000');
    t.save();
    expect(t.onUpdateVenda).not.toHaveBeenCalled();
    expect(t.result.current.vendaSaveWarning).toMatch(/toneladas.*salvar mesmo assim/);
    act(() => t.result.current.setVendaSaveWarning(null));
    expect(t.result.current.showVendaModal).toBe(true);
    t.save();
    act(() => t.result.current.handleConfirmVendaWarning());
    expect(t.onUpdateVenda.mock.calls[0][0].quantity).toBe(10000);
    expect([t.result.current.showVendaModal, t.result.current.vendaSaveWarning]).toEqual([false, null]);
  });

  it('usa a unidade do produto e avisa data suspeita', () => {
    const t = setup();
    act(() => t.result.current.setVendaClientId('k1'));
    t.produto('p2');
    t.quantidade('500');
    act(() => t.result.current.setVendaDate('2062-01-05'));
    t.save();
    expect(t.result.current.vendaSaveWarning).toMatch(/05\/01\/2062/);
    expect(t.result.current.vendaSaveWarning).not.toMatch(/toneladas/);
  });

  it('na edição não avisa de novo sobre o que não mudou', () => {
    const t = setup(venda({ quantity: 500, date: '2010-01-05' }));
    act(() => t.result.current.setVendaNotes('obs'));
    t.save();
    expect(t.onUpdateVenda).toHaveBeenCalledTimes(1);
  });

  it('a pergunta aparece na tela com "Salvar mesmo assim"', () => {
    const onUpdateVenda = vi.fn();
    render(<GestaoClientesDashboard {...({ clientes, vendas: [venda()], produtos, motoristas, onUpdateVenda } as any)} />);
    fireEvent.click(screen.getByTitle('Editar venda'));
    fireEvent.change(document.querySelector('.modal input[type=number]')!, { target: { value: '10000' } });
    fireEvent.submit(document.querySelector('.modal form')!);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar mesmo assim' }));
    expect(onUpdateVenda).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.modal')).toBeNull();
  });
});
