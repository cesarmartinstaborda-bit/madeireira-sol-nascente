import { describe, expect, it } from 'vitest';
import { MaoDeObraTicketRecord, ProdutoRecord } from '../types';
import {
  DEFAULT_LABOR_RATES,
  buildOpenTicketsReport,
  computeTicketPricing,
  findDuplicateTicket,
  getLaborRateForDate,
  maoDeObraCsvRows,
  repriceTicketForEdit,
  sanitizeMaoDeObraTickets,
  sumMaoDeObra,
  weightKgToTons,
} from '../utils/maoDeObra';

const tora: ProdutoRecord = { id: 'p-tora', name: 'Tora de eucalipto', unitOfMeasure: 'ton', referencePrice: 340, status: 'ACTIVE', createdAt: '2026-01-01' };
const settings = { clientName: 'Cliente X', toraProductId: 'p-tora' };

const ticket = (patch: Partial<MaoDeObraTicketRecord> = {}): MaoDeObraTicketRecord => ({
  id: 't1', date: '2026-11-20', ticket: '1001', weightKg: 17460, quantityTons: 17.46, isTora: false, status: 'PENDING', paidAt: null,
  clientName: 'Cliente X', pricePerTon: 110, laborPerTon: 110, toraPerTon: 0, priceManual: false, totalValue: 1920.6, notes: null,
  createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z', ...patch,
});

describe('vigência da mão de obra', () => {
  it('R$ 100/t até 16/11/2026 e R$ 110/t a partir de 17/11/2026', () => {
    expect(getLaborRateForDate(undefined, '2026-10-05')).toBe(100);
    expect(getLaborRateForDate(undefined, '2026-11-16')).toBe(100);
    expect(getLaborRateForDate(undefined, '2026-11-17')).toBe(110);
    expect(getLaborRateForDate(undefined, '2027-03-01')).toBe(110);
    expect(DEFAULT_LABOR_RATES).toHaveLength(2);
  });

  it('usa faixas configuradas, em qualquer ordem, e ignora faixas inválidas', () => {
    const s = { laborRates: [{ from: '2027-01-01', ratePerTon: 120 }, { from: '2026-11-17', ratePerTon: 110 }, { from: 'lixo', ratePerTon: 1 }] };
    expect(getLaborRateForDate(s, '2026-12-31')).toBe(110);
    expect(getLaborRateForDate(s, '2027-01-01')).toBe(120);
    expect(getLaborRateForDate(s, '2020-01-01')).toBe(110);
  });
});

describe('preço do lançamento', () => {
  it('só mão de obra usa a taxa da data do ticket', () => {
    const r = computeTicketPricing({ date: '2026-11-20', isTora: false, settings, produtos: [tora] });
    expect(r.pricing).toEqual({ pricePerTon: 110, laborPerTon: 110, toraPerTon: 0, priceManual: false });
    const old = computeTicketPricing({ date: '2026-11-10', isTora: false, settings, produtos: [tora] });
    expect(old.pricing!.pricePerTon).toBe(100);
  });

  it('tora = mão de obra + preço da tora do catálogo (R$ 450 = 110 + 340)', () => {
    const r = computeTicketPricing({ date: '2026-11-20', isTora: true, settings, produtos: [tora] });
    expect(r.pricing).toEqual({ pricePerTon: 450, laborPerTon: 110, toraPerTon: 340, priceManual: false });
  });

  it('valor manual R$ 440 com tora: o desconto sai da mão de obra (R$ 100) e a tora fica em R$ 340', () => {
    const r = computeTicketPricing({ date: '2026-11-20', isTora: true, manualPricePerTon: 440, settings, produtos: [tora] });
    expect(r.pricing).toEqual({ pricePerTon: 440, laborPerTon: 100, toraPerTon: 340, priceManual: true });
  });

  it('valor manual menor que a tora é bloqueado', () => {
    const r = computeTicketPricing({ date: '2026-11-20', isTora: true, manualPricePerTon: 300, settings, produtos: [tora] });
    expect(r.ok).toBe(false);
    expect(r.error).toContain('menor que o preço da tora');
  });

  it('tora sem produto configurado ou sem preço é bloqueada, nunca R$ 0', () => {
    const msg = 'Defina o produto Tora e o preço dele em Mão de Obra → Cadastro.';
    expect(computeTicketPricing({ date: '2026-11-20', isTora: true, settings: {}, produtos: [tora] }).error).toBe(msg);
    expect(computeTicketPricing({ date: '2026-11-20', isTora: true, settings, produtos: [] }).error).toBe(msg);
    expect(computeTicketPricing({ date: '2026-11-20', isTora: true, settings, produtos: [{ ...tora, referencePrice: 0 }] }).error).toBe(msg);
  });

  it('mudança futura de preço não altera lançamentos já gravados', () => {
    const saved = ticket({ isTora: true, pricePerTon: 450, laborPerTon: 110, toraPerTon: 340 });
    const novoCatalogo = { ...tora, referencePrice: 400 };
    const novasFaixas = { ...settings, laborRates: [{ from: '1900-01-01', ratePerTon: 150 }] };
    // Editar peso/data/ticket (mesmo tipo, sem valor manual) mantém o preço gravado.
    const same = repriceTicketForEdit(saved, { isTora: true, manualPricePerTon: null }, novasFaixas, [novoCatalogo]);
    expect(same.pricing).toMatchObject({ pricePerTon: 450, laborPerTon: 110, toraPerTon: 340 });
    // Já um lançamento novo usa os preços novos.
    expect(computeTicketPricing({ date: '2026-11-20', isTora: true, settings: novasFaixas, produtos: [novoCatalogo] }).pricing!.pricePerTon).toBe(550);
  });

  it('marcar Tora numa edição usa o preço atual da tora e a mão de obra gravada; desmarcar zera a tora', () => {
    const only = ticket();
    const up = repriceTicketForEdit(only, { isTora: true, manualPricePerTon: null }, settings, [tora]);
    expect(up.pricing).toMatchObject({ pricePerTon: 450, laborPerTon: 110, toraPerTon: 340 });
    const down = repriceTicketForEdit(ticket({ isTora: true, pricePerTon: 450, toraPerTon: 340 }), { isTora: false, manualPricePerTon: null }, settings, [tora]);
    expect(down.pricing).toMatchObject({ pricePerTon: 110, laborPerTon: 110, toraPerTon: 0 });
  });
});

describe('peso e total', () => {
  it('17.460 kg viram 17,46 t e o total é 17,46 × R$ 450 = R$ 7.857,00', () => {
    expect(weightKgToTons(17460)).toBe(17.46);
    const t = sumMaoDeObra([ticket({ quantityTons: 17.46, pricePerTon: 450, laborPerTon: 110, toraPerTon: 340, isTora: true, totalValue: 7857 })]);
    expect(t.total).toBe(7857);
  });
});

describe('ticket repetido', () => {
  const list = [ticket({ id: 'a', ticket: 'AB-1' }), ticket({ id: 'b', ticket: null })];
  it('bloqueia repetido, sem diferenciar maiúsculas nem espaços nas pontas', () => {
    expect(findDuplicateTicket(list, ' ab-1 ')?.id).toBe('a');
  });
  it('ignora o próprio registro na edição e permite ticket vazio repetido', () => {
    expect(findDuplicateTicket(list, 'AB-1', 'a')).toBeUndefined();
    expect(findDuplicateTicket(list, '')).toBeUndefined();
    expect(findDuplicateTicket(list, null)).toBeUndefined();
  });
});

describe('totais e relatório', () => {
  const list = [
    ticket({ id: '1', quantityTons: 10, pricePerTon: 110, laborPerTon: 110, totalValue: 1100 }),
    ticket({ id: '2', quantityTons: 10, isTora: true, pricePerTon: 450, laborPerTon: 110, toraPerTon: 340, totalValue: 4500, status: 'PAID' }),
    ticket({ id: '3', quantityTons: 5, isTora: true, pricePerTon: 450, laborPerTon: 110, toraPerTon: 340, totalValue: 2250 }),
  ];
  it('soma toneladas, total, em aberto e divisão mão de obra/tora', () => {
    expect(sumMaoDeObra(list)).toEqual({ tons: 25, total: 7850, open: 3350, paid: 4500, labor: 2750, tora: 5100, count: 3 });
  });
  it('relatório inclui só os em aberto, mais antigos primeiro, com o total a receber', () => {
    const rep = buildOpenTicketsReport([ticket({ id: 'x', date: '2026-11-25', totalValue: 100, quantityTons: 1 }), ...list.map((t, i) => ({ ...t, date: `2026-11-0${i + 1}` }))]);
    expect(rep.rows.map((r) => r.date)).toEqual(['2026-11-01', '2026-11-03', '2026-11-25']);
    expect(rep.total).toBe(3450);
  });
  it('CSV usa tipo e situação por extenso', () => {
    const [a, b] = maoDeObraCsvRows([list[0], list[1]]);
    expect(a).toMatchObject({ type: 'Só mão de obra', status: 'Pendente' });
    expect(b).toMatchObject({ type: 'Tora', status: 'Pago' });
  });
});

describe('sanitizeMaoDeObraTickets', () => {
  it('mantém observações aparadas e vazio vira null', () => {
    const base = { id: 'a', date: '2026-11-20', quantityTons: 2, pricePerTon: 110 };
    expect(sanitizeMaoDeObraTickets([{ ...base, notes: '  pago no PIX  ' }])[0].notes).toBe('pago no PIX');
    expect(sanitizeMaoDeObraTickets([{ ...base, notes: '   ' }])[0].notes).toBeNull();
  });

  it('descarta registros sem id ou toneladas e completa campos ausentes', () => {
    const out = sanitizeMaoDeObraTickets([{ id: 'a', date: '2026-11-20', quantityTons: 2, pricePerTon: 110, isTora: false }, { id: '', quantityTons: 1 }, { id: 'c', quantityTons: 0, pricePerTon: 1 }, null]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'a', notes: null, ticket: null, weightKg: null, status: 'PENDING', paidAt: null, laborPerTon: 110, toraPerTon: 0, totalValue: 220 });
  });
});
