import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaoDeObraTicketRecord } from '../types';

const reports = vi.hoisted(() => ({ png: vi.fn().mockResolvedValue(true), pdf: vi.fn(() => true) }));
vi.mock('../utils/maoDeObraImage', () => ({ downloadOpenTicketsPng: reports.png }));
vi.mock('../utils/pdf/maoDeObra', () => ({ generateMaoDeObraOpenPdf: reports.pdf }));

import React from 'react';
import { MaoDeObraDashboard } from '../components/maoDeObra/MaoDeObraDashboard';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';

// Abas, busca e ações ficam na faixa superior, então a tela precisa do destino montado.
const TopBar = ({ children }: { children?: React.ReactNode }) => (
  <TopBarProvider>
    <header>
      <TopBarTarget side="start" />
      <TopBarTarget side="end" />
    </header>
    {children}
  </TopBarProvider>
);

const produtos: any[] = [{ id: 'p-tora', name: 'Tora', unitOfMeasure: 'ton', referencePrice: 340, status: 'ACTIVE', createdAt: '2026-01-01' }];
const settings = { clientName: 'Cliente Fixo', toraProductId: 'p-tora' };
const t = (patch: Partial<MaoDeObraTicketRecord>): MaoDeObraTicketRecord => ({
  id: 'x', date: '2026-11-20', ticket: '1', weightKg: null, quantityTons: 10, isTora: false, status: 'PENDING', paidAt: null, clientName: null,
  pricePerTon: 110, laborPerTon: 110, toraPerTon: 0, priceManual: false, totalValue: 1100, notes: null,
  createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z', ...patch,
});
const tickets = [
  t({ id: 'a', ticket: '101', date: '2026-11-18' }),
  t({ id: 'b', ticket: '102', date: '2026-11-19', isTora: true, pricePerTon: 450, laborPerTon: 110, toraPerTon: 340, totalValue: 4500, notes: 'carga da manhã' }),
  t({ id: 'c', ticket: '103', date: '2026-10-05', status: 'PAID', paidAt: '2026-10-06T10:00:00.000Z', pricePerTon: 100, laborPerTon: 100, totalValue: 1000 }),
];

const mount = (over: Record<string, unknown> = {}) => {
  const props = { tickets, produtos, settings, isDateLocked: () => false, onSaveTicket: vi.fn(() => null), onDeleteTicket: vi.fn(), onSetTicketStatus: vi.fn(), onUpdateSettings: vi.fn(), ...over } as any;
  render(<MaoDeObraDashboard {...props} />, { wrapper: TopBar });
  return props;
};
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const rows = () => [...document.querySelectorAll('tbody tr')].map((r) => (r.textContent || '').replace(/ /g, ' '));
const dialog = () => within(screen.getByRole('dialog'));
const openNew = () => fireEvent.click(screen.getByRole('button', { name: /Novo lançamento/ }));
const text = (el: HTMLElement) => (el.textContent || '').replace(/ /g, ' ');

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Tela principal do módulo Mão de Obra', () => {
  it('três números de destaque (A receber, Recebido e Total) e a divisão do total em linha secundária', () => {
    mount();
    const header = document.querySelector('[data-screen-header]') as HTMLElement;
    const stats = [...header.querySelectorAll('.stat')];
    expect(stats).toHaveLength(3);
    const stat = (label: string) => text(within(header).getByText(label).parentElement!);
    expect(stat('A receber')).toContain('R$ 5.600,00');
    expect(stat('Recebido')).toContain('R$ 1.000,00');
    expect(stat('Total')).toContain('R$ 6.600,00');
    const footnote = text(header.querySelector('.stat-footnote') as HTMLElement);
    expect(footnote).toContain('30,00 t');
    expect(footnote).toContain('Mão de obra R$ 3.200,00');
    expect(footnote).toContain('Tora R$ 3.400,00');
  });

  it('abas Lançamentos e Cadastro; sem formulário fixo, filtro de mês nem seletor kg/t', () => {
    mount();
    expect(screen.getByRole('button', { name: /^Lançamentos/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Cadastro/ })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Novo lançamento' })).toBeNull();
    expect(screen.queryByLabelText('Filtrar por mês')).toBeNull();
    expect(screen.queryByRole('button', { name: 'kg' })).toBeNull();
    expect(screen.getByRole('button', { name: /Pendentes \(2\)/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Quitados \(1\)/ })).toBeTruthy();
  });

  it('Pendentes: colunas, tipo em texto, ação Quitar e total a receber no destaque', () => {
    mount();
    const headers = [...document.querySelectorAll('thead th')].map((h) => h.textContent);
    expect(headers).toEqual(['Data', 'Ticket', 'Tipo', 'Toneladas', 'Preço/t', 'Valor total', 'Situação', 'Ações']);
    expect(rows()).toHaveLength(2);
    expect(rows().join('|')).toContain('Tora');
    expect(rows().join('|')).toContain('Só mão de obra');
    expect(screen.getAllByRole('button', { name: 'Quitar' })).toHaveLength(2);
    expect(screen.getAllByTitle('Clique para marcar como PAGO / QUITADO')).toHaveLength(2);
    expect(rows().join('|')).toContain('Pendente');
    expect(text(screen.getByTestId('total-a-receber'))).toBe('R$ 5.600,00');
    expect(screen.getByRole('button', { name: /Gerar imagem/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Gerar PDF/ })).toBeTruthy();
  });

  it('Quitados: coluna Quitado em, estado Pago e Reverter; sem imagem e PDF', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Quitados/ }));
    const headers = [...document.querySelectorAll('thead th')].map((h) => h.textContent);
    expect(headers).toContain('Quitado em');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain('06/10/2026');
    expect(rows()[0]).toContain('Pago');
    expect(screen.getByRole('button', { name: /Reverter/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Gerar imagem/ })).toBeNull();
  });

  it('busca por ticket, tipo e observação', () => {
    mount();
    const search = screen.getByLabelText('Buscar lançamentos');
    type(search, '102');
    expect(rows()).toHaveLength(1);
    type(search, 'so mao');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain('101');
    type(search, 'manhã');
    expect(rows()).toHaveLength(1);
    type(search, 'zzz');
    expect(screen.getByText('Nenhum lançamento encontrado para esta pesquisa.')).toBeTruthy();
  });

  it('Quitar vai direto; Reverter pede confirmação com data, ticket e valor', () => {
    const props = mount();
    fireEvent.click(screen.getAllByRole('button', { name: 'Quitar' })[0]);
    expect(props.onSetTicketStatus).toHaveBeenCalledWith('b', 'PAID');
    fireEvent.click(screen.getByRole('button', { name: /Quitados/ }));
    fireEvent.click(screen.getByRole('button', { name: /Reverter/ }));
    expect(props.onSetTicketStatus).toHaveBeenCalledTimes(1);
    const d = dialog();
    expect(d.getByText('Reverter lançamento para pendente?')).toBeTruthy();
    expect(text(screen.getByRole('dialog'))).toContain('05/10/2026');
    expect(text(screen.getByRole('dialog'))).toContain('103');
    expect(text(screen.getByRole('dialog'))).toContain('R$ 1.000,00');
    fireEvent.click(d.getByRole('button', { name: 'Cancelar' }));
    expect(props.onSetTicketStatus).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Reverter/ }));
    fireEvent.click(screen.getByRole('button', { name: /Reverter para pendente/ }));
    expect(props.onSetTicketStatus).toHaveBeenLastCalledWith('c', 'PENDING');
  });

  it('excluir pede confirmação', () => {
    const props = mount();
    fireEvent.click(screen.getAllByTitle('Excluir lançamento')[0]);
    expect(props.onDeleteTicket).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Confirmar|Excluir$/ }));
    expect(props.onDeleteTicket).toHaveBeenCalledWith('b');
  });

  it('gera imagem e PDF só dos pendentes', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Gerar imagem/ }));
    const report = reports.png.mock.calls[0][0];
    expect(report.rows).toHaveLength(2);
    expect(report.total).toBe(5600);
    fireEvent.click(screen.getByRole('button', { name: /Gerar PDF/ }));
    expect(reports.pdf).toHaveBeenCalled();
  });

  it('Cadastro continua igual: salva cliente fixo, produto tora e faixas; recusa faixas inválidas', () => {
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

describe('Janela Novo Lançamento', () => {
  it('campos na ordem pedida, sem campo de pago', () => {
    mount();
    openNew();
    const form = screen.getByRole('dialog');
    const order = ['Data do Lançamento *', 'Tipo *', 'Ticket (opcional)', 'Quantidade (Toneladas) *', 'Valor por Tonelada (R$) *', 'Observações (opcional)'];
    const labels = [...form.querySelectorAll('label')].map((l) => l.textContent);
    expect(labels).toEqual(order);
    expect(within(form).queryByLabelText('Pago')).toBeNull();
    expect(within(form).getByRole('button', { name: /Salvar lançamento/ })).toBeTruthy();
    expect(within(form).getByRole('button', { name: 'Cancelar' })).toBeTruthy();
  });

  it('lista de tipo mostra o preço de cada tipo para a data e atualiza ao mudar a data', () => {
    mount();
    openNew();
    type(dialog().getByLabelText('Data do Lançamento *'), '2026-11-20');
    const options = () => [...(dialog().getByLabelText('Tipo *') as HTMLSelectElement).options].map((o) => text(o));
    expect(options()).toEqual(['Só mão de obra · R$ 110,00/ton', 'Tora + mão de obra · R$ 450,00/ton']);
    type(dialog().getByLabelText('Data do Lançamento *'), '2026-11-10');
    expect(options()).toEqual(['Só mão de obra · R$ 100,00/ton', 'Tora + mão de obra · R$ 440,00/ton']);
  });

  it('valor/t vem preenchido pelo tipo; total na hora; salvar manda os campos e nunca marca pago', () => {
    const props = mount();
    openNew();
    const d = dialog();
    type(d.getByLabelText('Data do Lançamento *'), '2026-11-20');
    type(d.getByLabelText('Quantidade (Toneladas) *'), '17,46');
    expect((d.getByLabelText('Valor por Tonelada (R$) *') as HTMLInputElement).value).toBe('110,00');
    expect(text(d.getByLabelText('Tipo *').closest('form')!)).toContain('R$ 1.920,60');
    type(d.getByLabelText('Tipo *'), 'TORA');
    expect((d.getByLabelText('Valor por Tonelada (R$) *') as HTMLInputElement).value).toBe('450,00');
    expect(text(d.getByLabelText('Tipo *').closest('form')!)).toContain('R$ 7.857,00');
    type(d.getByLabelText('Ticket (opcional)'), '777');
    type(d.getByLabelText('Observações (opcional)'), 'obs');
    fireEvent.click(d.getByRole('button', { name: /Salvar lançamento/ }));
    expect(props.onSaveTicket).toHaveBeenCalledWith(
      { date: '2026-11-20', ticket: '777', weightKg: null, quantityTons: 17.46, isTora: true, notes: 'obs', manualPricePerTon: null },
      undefined
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('valor/t editado vira manual; igual ao automático não vira', () => {
    const props = mount();
    openNew();
    const d = dialog();
    type(d.getByLabelText('Data do Lançamento *'), '2026-11-20');
    type(d.getByLabelText('Quantidade (Toneladas) *'), '10');
    type(d.getByLabelText('Valor por Tonelada (R$) *'), '95,00');
    fireEvent.click(d.getByRole('button', { name: /Salvar lançamento/ }));
    expect(props.onSaveTicket.mock.calls[0][0]).toMatchObject({ manualPricePerTon: 95 });
    openNew();
    const d2 = dialog();
    type(d2.getByLabelText('Data do Lançamento *'), '2026-11-20');
    type(d2.getByLabelText('Quantidade (Toneladas) *'), '10');
    type(d2.getByLabelText('Valor por Tonelada (R$) *'), '110,00');
    fireEvent.click(d2.getByRole('button', { name: /Salvar lançamento/ }));
    expect(props.onSaveTicket.mock.calls[1][0]).toMatchObject({ manualPricePerTon: null });
  });

  it('ticket repetido avisa na hora e bloqueia o botão', () => {
    const props = mount();
    openNew();
    const d = dialog();
    type(d.getByLabelText('Ticket (opcional)'), '101');
    type(d.getByLabelText('Quantidade (Toneladas) *'), '1');
    expect(screen.getByRole('alert').textContent).toContain('Já existe um lançamento com o ticket 101');
    expect((d.getByRole('button', { name: /Salvar lançamento/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(d.getByLabelText('Tipo *').closest('form')!);
    expect(props.onSaveTicket).not.toHaveBeenCalled();
  });

  it('Tora sem produto configurado avisa e bloqueia', () => {
    mount({ settings: {} });
    openNew();
    const d = dialog();
    type(d.getByLabelText('Tipo *'), 'TORA');
    expect(screen.getByRole('alert').textContent).toBe('Defina o produto Tora e o preço dele em Mão de Obra → Cadastro.');
    expect((d.getByRole('button', { name: /Salvar lançamento/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('erro devolvido pelo salvamento fica na janela, que não fecha', () => {
    mount({ onSaveTicket: vi.fn(() => 'Competência trancada: lançamentos desse mês não podem ser alterados.') });
    openNew();
    const d = dialog();
    type(d.getByLabelText('Quantidade (Toneladas) *'), '5');
    fireEvent.click(d.getByRole('button', { name: /Salvar lançamento/ }));
    expect(screen.getByRole('alert').textContent).toContain('trancada');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('lápis abre a mesma janela preenchida; mudar a data não muda o valor gravado nem manda valor manual', () => {
    const props = mount();
    fireEvent.click(screen.getAllByTitle('Editar lançamento')[0]);
    const d = dialog();
    expect(screen.getByText('Editar lançamento de mão de obra')).toBeTruthy();
    expect((d.getByLabelText('Quantidade (Toneladas) *') as HTMLInputElement).value).toBe('10');
    expect((d.getByLabelText('Valor por Tonelada (R$) *') as HTMLInputElement).value).toBe('450,00');
    expect((d.getByLabelText('Observações (opcional)') as HTMLTextAreaElement).value).toBe('carga da manhã');
    type(d.getByLabelText('Data do Lançamento *'), '2026-11-05');
    expect((d.getByLabelText('Valor por Tonelada (R$) *') as HTMLInputElement).value).toBe('450,00');
    fireEvent.click(d.getByRole('button', { name: /Salvar lançamento/ }));
    expect(props.onSaveTicket).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-11-05', manualPricePerTon: null, isTora: true }), 'b');
  });

  it('Cancelar fecha sem salvar', () => {
    const props = mount();
    openNew();
    fireEvent.click(dialog().getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.onSaveTicket).not.toHaveBeenCalled();
  });
});
