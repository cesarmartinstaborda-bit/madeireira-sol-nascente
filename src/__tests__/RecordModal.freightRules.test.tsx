import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordModal } from '../components/RecordModal';
import { todayIsoDate } from '../utils/formatters';

const alertSpy = vi.fn();
beforeEach(() => { alertSpy.mockClear(); vi.stubGlobal('alert', alertSpy); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const today = todayIsoDate();
const motoristas = [
  { id: 'sem-placa', name: 'Sem Placa', licensePlate: '', status: 'ACTIVE' },
  { id: 'curta', name: 'Placa Curta', licensePlate: 'ABC', status: 'ACTIVE' },
  { id: 'm1', name: 'João', licensePlate: 'ABC-1234', status: 'ACTIVE' },
  { id: 'm2', name: 'Pedro', licensePlate: 'DEF-5678', status: 'ACTIVE' },
] as any;
const base = {
  isOpen: true,
  tableType: 'Cargas' as const,
  onClose: vi.fn(),
  produtos: [{ id: 'p1', name: 'Pinus', unitOfMeasure: 'ton', referencePrice: 100, status: 'ACTIVE' }] as any,
  clientes: [],
  motoristas,
  freightRatePerTon: 15,
};
const carga = (over: Record<string, unknown> = {}) => ({
  id: 'c1', date: today, product: 'Pinus', productId: 'p1', quantityTons: 10, valuePerTon: 100, totalValue: 1000,
  driverId: 'm1', motoristaId: 'm1', driverPlate: 'João / ABC-1234', licensePlate: 'ABC-1234',
  freightPayable: true, freightCost: 150, freightStatus: 'PENDING', deductFromBalance: true, ...over,
});
const PAID = { freightStatus: 'PAID', freightPaidAt: '2026-12-01T12:00:00Z', transactionKey: 'pix-1' };
const NO_DRIVER = { driverId: undefined, motoristaId: undefined, driverPlate: undefined, licensePlate: undefined };

const open = (recordToEdit: unknown, props: Record<string, unknown> = {}) => {
  const onSave = vi.fn((_record: any) => true);
  const view = render(<RecordModal {...base} {...props} recordToEdit={recordToEdit} onSave={onSave} />);
  const rerender = (next: Record<string, unknown>) =>
    view.rerender(<RecordModal {...base} {...props} {...next} recordToEdit={recordToEdit} onSave={onSave} />);
  return { onSave, rerender };
};
const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } });
const quantity = () => document.querySelector('input[type=number]') as HTMLInputElement;
const dateInput = () => document.querySelector('input[type=date]') as HTMLInputElement;
const freight = () => screen.getByLabelText('Custo Frete (R$)') as HTMLInputElement;
const driver = () => screen.getByLabelText('Motorista do Transporte') as HTMLSelectElement;
const submit = () => fireEvent.submit(document.querySelector('form')!);
const confirmAnyway = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar mesmo assim' }));

describe('frete ao mudar as toneladas', () => {
  it('carga nova: o frete acompanha até o usuário digitar um valor', () => {
    const { onSave } = open(null);
    type(driver(), 'm1');
    type(quantity(), '20');
    expect(freight().value).toBe('300,00');
    type(freight(), '500');
    type(quantity(), '30');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ quantityTons: 30, freightCost: 500, freightPayable: 'YES' });
  });

  it('edição com o frete sugerido continua acompanhando', () => {
    const { onSave } = open(carga());
    type(quantity(), '20');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ freightCost: 300 });
  });

  it.each([['pendente', {}], ['pago', PAID]])('frete combinado %s fica como está', (_nome, status) => {
    const { onSave } = open(carga({ freightCost: 500, ...status }));
    type(quantity(), '10.5');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ quantityTons: 10.5, freightCost: 500, ...status });
  });

  it('frete pago igual ao sugerido também não muda', () => {
    const { onSave } = open(carga(PAID));
    type(quantity(), '20');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ freightCost: 150, ...PAID });
  });
});

describe('frete já pago', () => {
  it('trava motorista e valor, com aviso, e mantém os dados do pagamento ao salvar', () => {
    const { onSave } = open(carga(PAID));
    expect([driver().disabled, freight().disabled]).toEqual([true, true]);
    expect(screen.getByText(/Reverta o pagamento/)).toBeTruthy();
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ driverId: 'm1', driverPlate: 'João / ABC-1234', freightCost: 150, ...PAID });
  });

  it.each([
    ['motorista', () => type(driver(), 'm2')],
    ['valor', () => type(freight(), '999')],
  ])('salvar com o %s trocado é recusado', (_nome, change) => {
    const { onSave } = open(carga(PAID));
    change();
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('já foi pago'));
  });

  it('pagamento feito em outro computador com o formulário aberto não é perdido', () => {
    const { onSave, rerender } = open(carga(), { cargas: [carga()] });
    rerender({ cargas: [carga(PAID)] });
    expect(driver().disabled).toBe(true);
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ freightCost: 150, ...PAID });
  });
});

describe('frete zero, vazio e inválido', () => {
  it('zero grava zero, sem frete a pagar e sem perder o motorista', () => {
    const { onSave } = open(carga());
    type(freight(), '0');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ driverId: 'm1', freightCost: 0, freightPayable: 'NO' });
  });

  it.each(['', 'abc', '-5', '1.2.3'])('"%s" bloqueia com mensagem', (value) => {
    const { onSave } = open(carga());
    type(freight(), value);
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('frete'));
  });
});

describe('carga sem frete com motorista', () => {
  const semFrete = { freightPayable: false, freightCost: 0 };

  it('continua sem frete ao editar, mesmo mudando as toneladas', () => {
    const { onSave } = open(carga(semFrete));
    expect(freight().value).toBe('0,00');
    type(quantity(), '20');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ driverId: 'm1', freightPayable: 'NO', freightCost: 0 });
  });

  it('só passa a ter frete se o usuário digitar, e nasce pendente mesmo com situação PAID antiga', () => {
    const { onSave } = open(carga({ ...semFrete, ...PAID }));
    type(freight(), '400');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ freightPayable: 'YES', freightCost: 400, freightStatus: 'PENDING' });
    // As chaves precisam ir vazias (e não sumir) para o pagamento antigo ser apagado também na nuvem.
    expect(Object.keys(onSave.mock.calls[0][0])).toEqual(expect.arrayContaining(['freightPaidAt', 'transactionKey']));
    expect(onSave.mock.calls[0][0].freightPaidAt).toBeUndefined();
  });

  it('escolher motorista em carga que não tinha nenhum sugere a tarifa', () => {
    const { onSave } = open(carga({ ...NO_DRIVER, ...semFrete }));
    type(driver(), 'm1');
    expect(freight().value).toBe('150,00');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ driverId: 'm1', freightPayable: 'YES', freightCost: 150 });
  });

  it.each([['com motorista', {}], ['sem motorista', NO_DRIVER]])('carga antiga Pro Cabos %s continua com frete zero', (_nome, over) => {
    const { onSave } = open(carga({ ...over, ...semFrete, proCabos: true }));
    type(driver(), 'm2');
    expect([freight().value, freight().disabled]).toEqual(['0,00', true]);
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ driverId: 'm2', freightPayable: 'NO', freightCost: 0, proCabos: true });
  });
});

describe('carga com frete e sem motorista', () => {
  const semMotorista = (over = {}) => carga({ ...NO_DRIVER, freightCost: 777, ...over });

  it.each([['gravado', 777, '777,00'], ['pela tarifa', undefined, '150,00']])('mostra o frete %s e não apaga ao salvar', (_nome, freightCost, valor) => {
    const { onSave } = open(semMotorista({ freightCost }));
    expect(freight().value).toBe(valor);
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('Informe o motorista do frete'));
    type(screen.getByPlaceholderText(/Ou digite Motorista/), 'Zé Avulso');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ driverPlate: 'Zé Avulso', freightPayable: 'YES', freightCost: freightCost ?? 150 });
  });

  it('digitar 0 é a forma de deixar sem frete', () => {
    const { onSave } = open(semMotorista());
    type(freight(), '0');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ freightPayable: 'NO', freightCost: 0 });
  });
});

describe('motorista excluído do cadastro', () => {
  const excluido = { driverId: 'm9', motoristaId: 'm9', driverPlate: 'Rui / GGG-7777', licensePlate: 'GGG-7777' };

  it('aparece como "sem cadastro" e continua gravado', () => {
    const { onSave } = open(carga(excluido));
    expect(driver().selectedOptions[0].text).toBe('Rui / GGG-7777 (sem cadastro)');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ driverId: 'm9', driverPlate: 'Rui / GGG-7777', freightCost: 150 });
  });
});

describe('valores gravados e prévia do total', () => {
  const totalNaTela = () => screen.getByText('Total da Carga (Qtd × R$/Ton):').nextElementSibling!.textContent!.replace(/\s/g, ' ');
  const price = () => document.querySelectorAll<HTMLInputElement>('.grid input')[1];
  // 10 x 33,335 = 333,35; o total combinado na época foi 333,3.
  const antiga = { valuePerTon: 33.335, totalValue: 333.3, freightCost: 150.125 };

  it('salvar sem mudar nada mantém preço, total e frete, inclusive com 3 casas', () => {
    const { onSave } = open(carga(antiga));
    expect(totalNaTela()).toBe('R$ 333,30');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject(antiga);
  });

  it('mudar as toneladas recalcula com o preço gravado', () => {
    const { onSave } = open(carga(antiga));
    type(quantity(), '20');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ valuePerTon: 33.335, totalValue: 666.7, freightCost: 150.125 });
  });

  it('a prévia mostra o mesmo total que é gravado', () => {
    // 1,15 x 100,10 é 115,11499... no ponto flutuante.
    const { onSave } = open(carga());
    type(quantity(), '1.15');
    type(price(), '100,10');
    submit();
    expect(onSave.mock.calls[0][0].totalValue).toBe(115.12);
    expect(totalNaTela()).toBe('R$ 115,12');
  });
});

describe('produto da carga', () => {
  const doisProdutos = [
    { id: 'p1', name: 'Pinus ', unitOfMeasure: 'ton', referencePrice: 1250.5, status: 'INACTIVE' },
    { id: 'p2', name: 'Eucalipto', unitOfMeasure: 'ton', referencePrice: 90, status: 'ACTIVE' },
    { id: 'p3', name: 'Cedro', unitOfMeasure: 'ton', referencePrice: 80, status: 'ACTIVE' },
  ];
  const product = () => [...document.querySelectorAll('select')].find((el) => /ton$/.test(el.options[el.options.length - 1].text))!;

  it('trocar e voltar ao produto original, mesmo inativo, devolve o nome e o preço gravados', () => {
    const { onSave } = open(carga({ valuePerTon: 77.777, totalValue: 777.77 }), { produtos: doisProdutos });
    type(product(), 'p2');
    type(product(), 'p1');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ productId: 'p1', product: 'Pinus', valuePerTon: 77.777, totalValue: 777.77 });
  });

  it('outro produto com o mesmo preço não herda o total gravado do anterior', () => {
    const { onSave } = open(carga({ valuePerTon: 90, totalValue: 1600 }), { produtos: doisProdutos });
    type(product(), 'p2');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ productId: 'p2', valuePerTon: 90, totalValue: 900 });
  });

  it('a lista mostra o preço em reais', () => {
    open(carga(), { produtos: doisProdutos });
    expect([...product().options].map((o) => o.text.replace(/\s/g, ' '))).toEqual(['Eucalipto, R$ 90,00/ton', 'Cedro, R$ 80,00/ton', 'Pinus (inativo), R$ 1.250,50/ton']);
  });

  it('carga nova abre sem produto nem toneladas, e os dois são obrigatórios', () => {
    const { onSave } = open(null, { produtos: doisProdutos });
    expect([product().value, product().selectedOptions[0].text, product().required]).toEqual(['', 'Selecione um produto...', true]);
    expect([quantity().value, quantity().required]).toEqual(['', true]);
    submit();
    type(product(), 'p2');
    submit();
    expect(alertSpy.mock.calls.map(([m]) => m)).toEqual([expect.stringMatching(/produto/), expect.stringMatching(/toneladas/)]);
    type(quantity(), '10');
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ productId: 'p2', quantityTons: 10, valuePerTon: 90, totalValue: 900 });
  });

  it('o único produto ativo já vem escolhido', () => {
    open(null);
    expect(product().value).toBe('p1');
  });
});

describe('motorista avulso', () => {
  it.each(['Zé Avulso / XYZ-9999', 'Zé Avulso / ABC-9999', 'Zé Avulso'])('"%s" não vira motorista cadastrado', (driverPlate) => {
    const { onSave } = open(carga({ ...NO_DRIVER, driverPlate }));
    submit();
    expect(onSave.mock.calls[0][0].driverId).toBeUndefined();
    expect(onSave.mock.calls[0][0].driverPlate).toBe(driverPlate);
  });

  it.each(['João / abc1234', 'João - ABC-1234'])('placa exata em "%s" encontra o cadastro', (driverPlate) => {
    const { onSave } = open(carga({ ...NO_DRIVER, driverPlate }));
    submit();
    expect(onSave.mock.calls[0][0].driverId).toBe('m1');
  });
});

describe('avisos antes de salvar', () => {
  it('quantidade em quilos pede confirmação; cancelar volta ao formulário', () => {
    const { onSave } = open(null);
    type(quantity(), '21720');
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/não foi digitada em quilos/)).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Salvar mesmo assim' })).toBeNull();
    expect(quantity().value).toBe('21720');
    submit();
    confirmAnyway();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].quantityTons).toBe(21720);
  });

  it('na edição só avisa do campo que mudou', () => {
    const { onSave } = open(carga({ date: '2010-01-05', quantityTons: 500, invoiceNumber: '77' }), {
      cargas: [carga({ id: 'c2', invoiceNumber: '77' })],
    });
    submit();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it.each(['Cargas', 'Depositos_Klabin'] as const)('data suspeita pede confirmação em %s', (tableType) => {
    const { onSave } = open(null, { tableType });
    if (tableType === 'Depositos_Klabin') type(screen.getByLabelText('Valor do Depósito (R$) *'), '100');
    else type(quantity(), '40');
    type(dateInput(), '2062-12-10');
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/10\/12\/2062/)).toBeTruthy();
    confirmAnyway();
    expect(onSave.mock.calls[0][0].date).toBe('2062-12-10');
  });

  it('sem data não salva', () => {
    const { onSave } = open(null);
    type(dateInput(), '');
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });
});

describe('nota fiscal', () => {
  const invoice = () => screen.getByLabelText('Nota fiscal') as HTMLInputElement;

  it('é opcional, abre com o valor gravado e pode ser apagada', () => {
    const { onSave } = open(carga({ invoiceNumber: '4567' }));
    expect(invoice().value).toBe('4567');
    type(invoice(), ' 8901 ');
    submit();
    type(invoice(), '');
    submit();
    expect(onSave.mock.calls.map(([record]) => record.invoiceNumber)).toEqual(['8901', '']);
  });

  it('não vaza de uma carga para outra', () => {
    const view = render(<RecordModal {...base} recordToEdit={carga({ invoiceNumber: '4567' })} onSave={() => true} />);
    view.rerender(<RecordModal {...base} recordToEdit={carga({ id: 'c2' })} onSave={() => true} />);
    expect(invoice().value).toBe('');
  });

  it('nota repetida avisa com data e toneladas da outra carga', () => {
    const { onSave } = open(null, { cargas: [carga({ id: 'outra', date: '2026-12-10', quantityTons: 21.72, invoiceNumber: 'NF 4567' })] });
    type(quantity(), '40');
    type(invoice(), 'nf-4567');
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/10\/12\/2026.*21,72 toneladas/)).toBeTruthy();
    confirmAnyway();
    expect(onSave.mock.calls[0][0].invoiceNumber).toBe('nf-4567');
  });
});
