import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaoDeObraTicketRecord } from '../types';

const reports = vi.hoisted(() => ({ pdf: vi.fn(() => true) }));
vi.mock('../utils/pdf/maoDeObra', () => ({ generateMaoDeObraOpenPdf: reports.pdf }));

import { MaoDeObraDashboard } from '../components/maoDeObra/MaoDeObraDashboard';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';
import { formatDateBR, todayIsoDate } from '../utils/formatters';
import { maoDeObraCsvRows } from '../utils/maoDeObra';

const ticket = (patch: Partial<MaoDeObraTicketRecord>): MaoDeObraTicketRecord => ({
  id: 'x', date: todayIsoDate(), ticket: '1', weightKg: null, quantityTons: 10, isTora: false, status: 'PENDING', paidAt: null, clientName: null,
  pricePerTon: 110, laborPerTon: 110, toraPerTon: 0, priceManual: false, totalValue: 1100, notes: null,
  createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z', ...patch,
});

const mount = (tickets: MaoDeObraTicketRecord[] = [], over: Record<string, unknown> = {}) => {
  const props = { tickets, produtos: [], settings: {}, isDateLocked: () => false, onSaveTicket: vi.fn(() => null), onDeleteTicket: vi.fn(), onSetTicketStatus: vi.fn(), onUpdateSettings: vi.fn(), ...over } as any;
  render(
    <TopBarProvider>
      <TopBarTarget side="start" />
      <TopBarTarget side="end" />
      <MaoDeObraDashboard {...props} />
    </TopBarProvider>
  );
  return props;
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const DATE = 'Data do Lançamento *';
const TONS = 'Quantidade (Toneladas) *';
const PRICE = 'Valor por Tonelada (R$) *';
const save = () => click(/Salvar lançamento/);
const plain = (el: HTMLElement) => (el.textContent || '').replace(/\u00a0/g, ' ');
const warning = () => screen.queryByRole('button', { name: 'Salvar mesmo assim' })?.closest('[role="dialog"]') as HTMLElement | undefined;
const openPaid = () => { click(/Quitados/); fireEvent.click(screen.getByTitle('Editar lançamento')); };

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('aviso antes de salvar o ticket', () => {
  it('"17.460" é lido como 17.460 toneladas: pergunta antes, e cancelar mantém o que foi digitado', () => {
    const props = mount();
    click('Novo lançamento');
    type('Ticket (opcional)', '555');
    type(TONS, '17.460');
    save();
    expect(props.onSaveTicket).not.toHaveBeenCalled();
    expect(plain(warning()!)).toContain('17.460,00 toneladas');
    fireEvent.click(within(warning()!).getByRole('button', { name: 'Cancelar' }));
    expect(warning()).toBeUndefined();
    expect(value('Ticket (opcional)')).toBe('555');
    expect(value(TONS)).toBe('17.460');
    type(TONS, '17,460');
    save();
    expect(props.onSaveTicket).toHaveBeenCalledWith(expect.objectContaining({ ticket: '555', quantityTons: 17.46 }), undefined);
  });

  it('confirmar salva mesmo assim; erro do salvamento volta para a janela', () => {
    const props = mount([], { onSaveTicket: vi.fn().mockReturnValueOnce('Competência trancada.').mockReturnValue(null) });
    click('Novo lançamento');
    type(TONS, '40000');
    save();
    click('Salvar mesmo assim');
    expect(warning()).toBeUndefined();
    expect(screen.getByRole('alert').textContent).toBe('Competência trancada.');
    expect(value(TONS)).toBe('40000');
    save();
    click('Salvar mesmo assim');
    expect(props.onSaveTicket).toHaveBeenLastCalledWith(expect.objectContaining({ quantityTons: 40000 }), undefined);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('data com ano errado pergunta antes; ano de cinco dígitos é recusado', () => {
    const props = mount();
    click('Novo lançamento');
    type(TONS, '10');
    type(DATE, '2062-12-10');
    save();
    expect(warning()!.textContent).toContain('10/12/2062');
    fireEvent.click(within(warning()!).getByRole('button', { name: 'Cancelar' }));
    type(DATE, '20262-12-10');
    save();
    expect(warning()).toBeUndefined();
    expect(screen.getByRole('alert').textContent).toBe('Informe uma data válida.');
    expect(props.onSaveTicket).not.toHaveBeenCalled();
  });

  it('na edição só avisa do campo que mudou', () => {
    const props = mount([ticket({ id: 'old', date: '2010-01-05', quantityTons: 150, totalValue: 16500 })]);
    fireEvent.click(screen.getByTitle('Editar lançamento'));
    type('Observações (opcional)', 'ok');
    save();
    expect(props.onSaveTicket).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTitle('Editar lançamento'));
    type(TONS, '160');
    save();
    expect(plain(warning()!)).toContain('160,00 toneladas');
    expect(warning()!.textContent).not.toContain('05/01/2010');
    expect(props.onSaveTicket).toHaveBeenCalledTimes(1);
  });
});

describe('ticket já recebido', () => {
  const paid = ticket({ id: 'p', ticket: '9', status: 'PAID', paidAt: '2026-11-21T10:00:00.000Z' });

  it('mudar toneladas ou preço mostra o valor recebido antes e depois', () => {
    const props = mount([paid]);
    openPaid();
    type(TONS, '12');
    save();
    expect(props.onSaveTicket).not.toHaveBeenCalled();
    expect(plain(warning()!)).toContain('já foi recebido: o valor passa de R$ 1.100,00 para R$ 1.320,00');
    fireEvent.click(within(warning()!).getByRole('button', { name: 'Cancelar' }));
    type(TONS, '10');
    type(PRICE, '100,00');
    save();
    expect(plain(warning()!)).toContain('de R$ 1.100,00 para R$ 1.000,00');
    click('Salvar mesmo assim');
    expect(props.onSaveTicket).toHaveBeenCalledWith(expect.objectContaining({ manualPricePerTon: 100 }), 'p');
  });

  it('mudar só o ticket ou a observação salva direto, mesmo com total combinado', () => {
    const props = mount([{ ...paid, totalValue: 1099.5 }]);
    openPaid();
    type('Ticket (opcional)', '10');
    save();
    expect(props.onSaveTicket).toHaveBeenCalledTimes(1);
  });

  it('excluir avisa que o valor sai do Recebido; pendente mantém o texto normal', () => {
    mount([paid, ticket({ id: 'o', ticket: '2' })]);
    fireEvent.click(screen.getByTitle('Excluir lançamento'));
    expect(screen.getByRole('dialog').textContent).not.toContain('já foi recebido');
    click('Cancelar');
    click(/Quitados/);
    fireEvent.click(screen.getByTitle('Excluir lançamento'));
    expect(plain(screen.getByRole('dialog'))).toContain('já foi recebido: R$ 1.100,00');
  });
});

it('editar a observação não arredonda toneladas gravadas com mais de três casas', () => {
  const props = mount([ticket({ quantityTons: 17.4605, totalValue: 1920.66 })]);
  fireEvent.click(screen.getByTitle('Editar lançamento'));
  type('Observações (opcional)', 'ok');
  save();
  expect(props.onSaveTicket).toHaveBeenCalledWith(expect.objectContaining({ quantityTons: 17.4605 }), 'x');
});

it('peso em kg que não bate com as toneladas gravadas não muda a quantidade ao editar', () => {
  const props = mount([ticket({ id: 'a', weightKg: 9000, quantityTons: 10 })]);
  fireEvent.click(screen.getByTitle('Editar lançamento'));
  type('Observações (opcional)', 'ok');
  save();
  expect(props.onSaveTicket).toHaveBeenCalledWith(expect.objectContaining({ weightKg: null, quantityTons: 10 }), 'a');
});

it('o PDF recebe as configurações da empresa', () => {
  const appSettings = { company: { name: 'Serraria', cnpj: '11222333000181', city: 'Telêmaco Borba', state: 'PR' } };
  const list = [ticket({})];
  mount(list, { appSettings });
  click('Gerar PDF');
  expect(reports.pdf).toHaveBeenCalledWith(list, appSettings);
});

it('busca aceita dia e mês, sem acento', () => {
  mount([ticket({ id: 'a', ticket: '101', date: '2026-12-10', notes: 'José' }), ticket({ id: 'b', ticket: '102', date: '2026-11-19' })]);
  const rows = () => [...document.querySelectorAll('tbody tr')].map((r) => r.textContent);
  for (const term of ['10/12', 'jose', ' JOSÉ ', '2026-12-10']) {
    type('Buscar lançamentos', term);
    expect(rows(), term).toHaveLength(1);
    expect(rows()[0]).toContain(formatDateBR('2026-12-10'));
  }
});

it('CSV mostra o dia local do pagamento, igual à tela', () => {
  const paidAt = new Date(2026, 9, 31, 22, 30).toISOString();
  expect(maoDeObraCsvRows([ticket({ status: 'PAID', paidAt })])[0].paidAt).toBe('2026-10-31');
});
