import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';
import { computeDashboardMetrics } from '../utils/dashboard/computedMetrics';
import { getFreightRecords } from '../utils/freightUtils';
import { sanitizeDatabase } from '../utils/storage/sanitizeDatabase';
import { toFirestoreCollectionName } from '../utils/firebaseSync';

const fb = vi.hoisted(() => ({ upsert: vi.fn(), remove: vi.fn() }));
vi.mock('../utils/firebaseSync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/firebaseSync')>()),
  upsertFirestoreRecord: fb.upsert,
  deleteFirestoreRecord: fb.remove,
}));

import { useMaoDeObraHandlers } from '../hooks/useMaoDeObraHandlers';

function setup(lockedMonths: string[] = []) {
  let database: any = regressionDatabase();
  database.Produtos = [...database.Produtos, { id: 'p-tora', name: 'Tora', unitOfMeasure: 'ton', referencePrice: 340, status: 'ACTIVE', createdAt: '2026-01-01' }];
  database.appSettings.maoDeObra = { clientName: 'Cliente Fixo', toraProductId: 'p-tora' };
  const mutateDatabase = vi.fn((updater: (prev: any) => any) => { database = updater(database); return database; });
  const showToast = vi.fn();
  const isDateLocked = (d?: string) => Boolean(d && lockedMonths.includes(d.slice(0, 7)));
  const hook = renderHook(() => useMaoDeObraHandlers({ database, mutateDatabase, showToast, isDateLocked }));
  return { ...hook, showToast, db: () => database };
}

const input = (patch: any = {}) => ({ date: '2026-11-20', ticket: '1001', weightKg: 17460, quantityTons: null, isTora: true, notes: null, manualPricePerTon: null, ...patch });

beforeEach(() => vi.clearAllMocks());

describe('useMaoDeObraHandlers', () => {
  it('cria lançamento Tora de 17.460 kg: R$ 450/t, total R$ 7.857,00, cliente fixo e sync na coleção própria', () => {
    const h = setup();
    let msg: string | null = 'x';
    act(() => { msg = h.result.current.handleSaveTicket(input()); });
    expect(msg).toBeNull();
    const [t] = h.db().MaoDeObra_Tickets;
    expect(t).toMatchObject({ ticket: '1001', weightKg: 17460, quantityTons: 17.46, isTora: true, pricePerTon: 450, laborPerTon: 110, toraPerTon: 340, totalValue: 7857, status: 'PENDING', clientName: 'Cliente Fixo' });
    expect(fb.upsert).toHaveBeenCalledWith('maoDeObraTickets', t);
  });

  it('observações: grava aparadas, vazio vira null, editar preserva situação e altera o texto', () => {
    const h = setup();
    act(() => { h.result.current.handleSaveTicket(input({ notes: '  retirada na serraria  ' })); });
    const id = h.db().MaoDeObra_Tickets[0].id;
    expect(h.db().MaoDeObra_Tickets[0].notes).toBe('retirada na serraria');
    h.rerender();
    act(() => h.result.current.handleSetTicketStatus(id, 'PAID'));
    h.rerender();
    act(() => { h.result.current.handleSaveTicket(input({ notes: '   ', ticket: '1001' }), id); });
    expect(h.db().MaoDeObra_Tickets[0]).toMatchObject({ notes: null, status: 'PAID', paidAt: expect.any(String) });
  });

  it('editar sem mudar quantidade nem preço mantém o total gravado', () => {
    const h = setup();
    act(() => { h.result.current.handleSaveTicket(input()); });
    // Total combinado na época, diferente de 17,46 x 450 = 7.857,00.
    const ticket = h.db().MaoDeObra_Tickets[0];
    ticket.totalValue = 7850.005;
    h.rerender();
    act(() => { h.result.current.handleSaveTicket(input({ notes: 'obs' }), ticket.id); });
    expect(h.db().MaoDeObra_Tickets[0]).toMatchObject({ notes: 'obs', totalValue: 7850.005 });
    h.rerender();
    act(() => { h.result.current.handleSaveTicket(input({ weightKg: 10000 }), ticket.id); });
    expect(h.db().MaoDeObra_Tickets[0].totalValue).toBe(4500);
  });

  it('lançamento novo entra sempre pendente', () => {
    const h = setup();
    act(() => { h.result.current.handleSaveTicket(input()); });
    expect(h.db().MaoDeObra_Tickets[0]).toMatchObject({ status: 'PENDING', paidAt: null });
  });

  it('aceita toneladas direto e o valor manual R$ 440 (desconto na mão de obra)', () => {
    const h = setup();
    act(() => { h.result.current.handleSaveTicket(input({ weightKg: null, quantityTons: 10, manualPricePerTon: 440, ticket: null })); });
    expect(h.db().MaoDeObra_Tickets[0]).toMatchObject({ quantityTons: 10, weightKg: null, pricePerTon: 440, laborPerTon: 100, toraPerTon: 340, priceManual: true, totalValue: 4400, ticket: null });
  });

  it('ticket repetido é bloqueado na hora e nada é gravado; ticket vazio pode repetir', () => {
    const h = setup();
    act(() => { h.result.current.handleSaveTicket(input()); });
    h.rerender();
    fb.upsert.mockClear();
    let msg: string | null = null;
    act(() => { msg = h.result.current.handleSaveTicket(input({ ticket: ' 1001 ', date: '2026-11-21' })); });
    expect(msg).toContain('Já existe um lançamento com o ticket 1001');
    expect(h.db().MaoDeObra_Tickets).toHaveLength(1);
    expect(fb.upsert).not.toHaveBeenCalled();
    act(() => { h.result.current.handleSaveTicket(input({ ticket: null })); });
    h.rerender();
    act(() => { h.result.current.handleSaveTicket(input({ ticket: null })); });
    expect(h.db().MaoDeObra_Tickets).toHaveLength(3);
  });

  it('Tora sem produto configurado é bloqueada com a mensagem pedida', () => {
    const h = setup();
    h.db().appSettings.maoDeObra = {};
    let msg: string | null = null;
    act(() => { msg = h.result.current.handleSaveTicket(input()); });
    expect(msg).toBe('Defina o produto Tora e o preço dele em Mão de Obra → Cadastro.');
    expect(h.db().MaoDeObra_Tickets).toBeUndefined();
  });

  it('preço gravado não muda quando o catálogo e as faixas mudam depois; editar a data não recalcula', () => {
    const h = setup();
    act(() => { h.result.current.handleSaveTicket(input({ date: '2026-11-10' })); });
    const id = h.db().MaoDeObra_Tickets[0].id;
    expect(h.db().MaoDeObra_Tickets[0]).toMatchObject({ laborPerTon: 100, pricePerTon: 440 });
    h.db().Produtos.find((p: any) => p.id === 'p-tora').referencePrice = 500;
    h.rerender();
    act(() => { h.result.current.handleSaveTicket(input({ date: '2026-11-25', ticket: '1002' }), id); });
    expect(h.db().MaoDeObra_Tickets[0]).toMatchObject({ date: '2026-11-25', laborPerTon: 100, toraPerTon: 340, pricePerTon: 440, totalValue: 7682.4 });
  });

  it('mês trancado bloqueia criar, editar e excluir, mas pagar/reverter continua permitido', () => {
    const h = setup(['2026-11']);
    let msg: string | null = null;
    act(() => { msg = h.result.current.handleSaveTicket(input()); });
    expect(msg).toContain('trancada');
    expect(h.db().MaoDeObra_Tickets).toBeUndefined();

    const open = setup();
    act(() => { open.result.current.handleSaveTicket(input()); });
    const id = open.db().MaoDeObra_Tickets[0].id;
    const locked = renderHook(() => useMaoDeObraHandlers({ database: open.db(), mutateDatabase: (u: any) => u(open.db()), showToast: vi.fn(), isDateLocked: () => true }));
    act(() => locked.result.current.handleDeleteTicket(id));
    expect(fb.remove).not.toHaveBeenCalled();
    act(() => locked.result.current.handleSetTicketStatus(id, 'PAID'));
    expect(fb.upsert).toHaveBeenLastCalledWith('maoDeObraTickets', expect.objectContaining({ id, status: 'PAID' }));
  });

  it('alterna pago e em aberto, e exclui sincronizando a remoção', () => {
    const h = setup();
    act(() => { h.result.current.handleSaveTicket(input()); });
    const id = h.db().MaoDeObra_Tickets[0].id;
    h.rerender();
    act(() => h.result.current.handleSetTicketStatus(id, 'PAID'));
    expect(h.db().MaoDeObra_Tickets[0]).toMatchObject({ status: 'PAID', paidAt: expect.any(String) });
    h.rerender();
    act(() => h.result.current.handleSetTicketStatus(id, 'PENDING'));
    expect(h.db().MaoDeObra_Tickets[0]).toMatchObject({ status: 'PENDING', paidAt: null });
    h.rerender();
    act(() => h.result.current.handleDeleteTicket(id));
    expect(h.db().MaoDeObra_Tickets).toEqual([]);
    expect(fb.remove).toHaveBeenCalledWith('maoDeObraTickets', id);
  });
});

describe('independência do módulo e fim do Pro Cabos', () => {
  const withTickets = () => {
    const db: any = regressionDatabase();
    db.MaoDeObra_Tickets = [{ id: 't1', date: '2026-11-20', ticket: '1', weightKg: null, quantityTons: 20, isTora: true, status: 'PENDING', paidAt: null, clientName: null, pricePerTon: 450, laborPerTon: 110, toraPerTon: 340, priceManual: false, totalValue: 9000, notes: null, createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' }];
    return db;
  };

  it('saldo Klabin, estoque, fretes e caixa são idênticos com ou sem lançamentos de mão de obra', () => {
    const base = regressionDatabase();
    const a = computeDashboardMetrics(base);
    const b = computeDashboardMetrics(withTickets());
    expect(b).toEqual(a);
    expect(getFreightRecords(withTickets())).toEqual(getFreightRecords(base));
  });

  it('carga antiga marcada como Pro Cabos continua carga Klabin sem frete, com valores e saldo iguais', () => {
    const legacy: any = regressionDatabase();
    legacy.Cargas = [{ ...legacy.Cargas[0], id: 'pc', date: '2026-10-05', quantityTons: 21.48, valuePerTon: 300, totalValue: 6444, proCabos: true, proCabosLaborRatePerTon: 115, proCabosStatus: 'PAID', freightPayable: undefined, freightCost: undefined }];
    const clean = sanitizeDatabase(legacy);
    expect(clean.Cargas[0]).toMatchObject({ freightPayable: false, freightCost: 0, totalValue: 6444, quantityTons: 21.48, deductFromBalance: true });
    // O campo órfão fica no documento (nada é apagado), mas nenhum cálculo o usa.
    expect(clean.Cargas[0]).toMatchObject({ proCabos: true, proCabosStatus: 'PAID' });
    expect(getFreightRecords(clean).some((r) => r.id === 'pc')).toBe(false);
  });

  it('nenhuma função de saldo, estoque, frete ou caixa referencia o módulo novo nem o Pro Cabos', async () => {
    const fs = await import('node:fs');
    const files = ['../utils/klabinBalance.ts', '../utils/freightUtils.ts', '../utils/dashboard/computedMetrics.ts'];
    for (const f of files) {
      const text = fs.readFileSync(new URL(f, import.meta.url), 'utf8');
      expect(text, f).not.toMatch(/maoDeObra|MaoDeObra|proCabos|ProCabos/);
    }
  });

  it('as coleções antigas do módulo não são mapeadas; só maoDeObraTickets', () => {
    expect(toFirestoreCollectionName('MaoDeObra_Tickets')).toBe('maoDeObraTickets');
    expect(toFirestoreCollectionName('maoDeObraTickets')).toBe('maoDeObraTickets');
  });
});
