import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaoDeObraTicketRecord } from '../types';

const reports = vi.hoisted(() => ({ png: vi.fn().mockResolvedValue(true), pdf: vi.fn(() => true) }));
vi.mock('../utils/maoDeObraImage', () => ({ downloadOpenTicketsPng: reports.png }));
vi.mock('../utils/pdf/maoDeObra', () => ({ generateMaoDeObraOpenPdf: reports.pdf }));

import { MaoDeObraDashboard } from '../components/maoDeObra/MaoDeObraDashboard';

const produtos: any[] = [{ id: 'p-tora', name: 'Tora', unitOfMeasure: 'ton', referencePrice: 340, status: 'ACTIVE', createdAt: '2026-01-01' }];
const settings = { clientName: 'Cliente Fixo', toraProductId: 'p-tora' };
const t = (patch: Partial<MaoDeObraTicketRecord>): MaoDeObraTicketRecord => ({
  id: 'x', date: '2026-11-20', ticket: '1', weightKg: null, quantityTons: 10, isTora: false, status: 'PENDING', paidAt: null, clientName: null,
  pricePerTon: 110, laborPerTon: 110, toraPerTon: 0, priceManual: false, totalValue: 1100, createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z', ...patch,
});
const tickets = [
  t({ id: 'a', ticket: '101', date: '2026-11-18' }),
  t({ id: 'b', ticket: '102', date: '2026-11-19', isTora: true, pricePerTon: 450, laborPerTon: 110, toraPerTon: 340, totalValue: 4500 }),
  t({ id: 'c', ticket: '103', date: '2026-10-05', status: 'PAID', paidAt: '2026-10-06T10:00:00.000Z', pricePerTon: 100, laborPerTon: 100, totalValue: 1000 }),
];

const mount = (over: Record<string, unknown> = {}) => {
  const props = { tickets, produtos, settings, isDateLocked: () => false, onSaveTicket: vi.fn(() => null), onDeleteTicket: vi.fn(), onSetTicketStatus: vi.fn(), onUpdateSettings: vi.fn(), ...over } as any;
  render(<MaoDeObraDashboard {...props} />);
  return props;
};
const form = () => within(screen.getByRole('form', { name: 'Novo lançamento' }));
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const rows = () => [...document.querySelectorAll('tbody tr')].map((r) => r.textContent || '');

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Módulo Mão de Obra', () => {
  it('painel: toneladas, total, divisão, falta receber e destaque Total a receber (só em aberto, dos dois tipos)', () => {
    mount();
    const card = (label: string) => within(screen.getByLabelText('Totais')).getByText(label).parentElement!.textContent!.replace(/\u00a0/g, ' ');
    expect(card('Toneladas')).toContain('30,00 t');
    expect(card('Total')).toContain('R$ 6.600,00');
    expect(card('Total')).toContain('Mão de obra R$ 3.200,00');
    expect(card('Total')).toContain('Tora R$ 3.400,00');
    expect(card('Falta receber')).toContain('R$ 5.600,00');
    expect(card('Total a receber')).toContain('R$ 5.600,00');
  });

  it('lista abre em "Em aberto", com etiqueta de tipo; filtros Pagos/Todos e por mês', () => {
    mount();
    expect(rows()).toHaveLength(2);
    expect(rows().join('|')).toContain('Tora');
    expect(rows().join('|')).toContain('Só mão de obra');
    fireEvent.click(screen.getByRole('button', { name: 'Pagos' }));
    expect(rows()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
    expect(rows()).toHaveLength(3);
    type(screen.getByLabelText('Filtrar por mês'), '2026-10');
    expect(rows()).toHaveLength(1);
  });

  it('mostra a conta antes de lançar e grava com os campos informados', () => {
    const props = mount();
    type(form().getByLabelText(/Peso líquido/), '17460');
    expect(form().getByText(/17,46 t × R\$\s?110,00 = R\$\s?1\.920,60/)).toBeTruthy();
    fireEvent.click(form().getByLabelText('Tora'));
    expect(form().getByText(/17,46 t × R\$\s?450,00 = R\$\s?7\.857,00/)).toBeTruthy();
    type(form().getByLabelText('Ticket'), '777');
    fireEvent.click(form().getByRole('button', { name: 'Lançar' }));
    expect(props.onSaveTicket).toHaveBeenCalledWith(expect.objectContaining({ ticket: '777', weightKg: 17460, isTora: true, paid: false, manualPricePerTon: null }));
  });

  it('ticket repetido avisa na hora e bloqueia o botão', () => {
    const props = mount();
    type(form().getByLabelText('Ticket'), '101');
    type(form().getByLabelText(/Peso líquido/), '1000');
    expect(screen.getByRole('alert').textContent).toContain('Já existe um lançamento com o ticket 101');
    expect((form().getByRole('button', { name: 'Lançar' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(screen.getByRole('form', { name: 'Novo lançamento' }));
    expect(props.onSaveTicket).not.toHaveBeenCalled();
  });

  it('Tora sem produto configurado avisa e bloqueia', () => {
    mount({ settings: {} });
    fireEvent.click(form().getByLabelText('Tora'));
    expect(screen.getByRole('alert').textContent).toBe('Defina o produto Tora e o preço dele em Configurações.');
    expect((form().getByRole('button', { name: 'Lançar' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('valor/t manual é repassado ao salvar', () => {
    const props = mount();
    type(form().getByLabelText(/Peso líquido/), '10000');
    type(form().getByLabelText('Valor/t (R$)'), '95,00');
    fireEvent.click(form().getByRole('button', { name: 'Lançar' }));
    expect(props.onSaveTicket).toHaveBeenCalledWith(expect.objectContaining({ manualPricePerTon: 95 }));
  });

  it('alterna pago direto na linha', () => {
    const props = mount();
    fireEvent.click(screen.getAllByLabelText('Marcar como pago')[0]);
    expect(props.onSetTicketStatus).toHaveBeenCalledWith(expect.any(String), 'PAID');
  });

  it('excluir pede confirmação', () => {
    const props = mount();
    fireEvent.click(screen.getAllByTitle('Excluir lançamento')[0]);
    expect(props.onDeleteTicket).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Confirmar|Excluir$/ }));
    expect(props.onDeleteTicket).toHaveBeenCalled();
  });

  it('gera imagem e PDF só dos em aberto', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Imagem em aberto/ }));
    const report = reports.png.mock.calls[0][0];
    expect(report.rows).toHaveLength(2);
    expect(report.total).toBe(5600);
    fireEvent.click(screen.getByRole('button', { name: /PDF em aberto/ }));
    expect(reports.pdf).toHaveBeenCalled();
  });

  it('Cadastro: salva cliente fixo, produto tora e faixas; recusa faixas inválidas', () => {
    const props = mount();
    fireEvent.click(screen.getByRole('button', { name: /^Cadastro/ }));
    type(screen.getByLabelText('Cliente'), ' Novo Cliente ');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar cadastro' }));
    expect(props.onUpdateSettings).toHaveBeenCalledWith({
      clientName: 'Novo Cliente',
      toraProductId: 'p-tora',
      laborRates: [{ from: '1900-01-01', ratePerTon: 100 }, { from: '2026-11-17', ratePerTon: 110 }],
    });
    fireEvent.click(screen.getByRole('button', { name: /Nova faixa/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar cadastro' }));
    expect(screen.getByRole('alert').textContent).toContain('Preencha a data');
  });
});
