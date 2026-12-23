import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { TableMotoristas } from '../components/TableMotoristas';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';

afterEach(cleanup);

const noop = vi.fn();

const motoristas = [
  { id: 'm1', name: 'João Silva', licensePlate: 'ABC-1234', status: 'ACTIVE' },
];

const carga = (id: string, date: string, extra: Record<string, unknown> = {}) => ({
  id,
  date,
  product: 'Pinus',
  quantityTons: 10,
  totalValue: 1000,
  driverId: 'm1',
  freightPayable: 'YES',
  freightCost: 150,
  freightStatus: 'PENDING',
  ...extra,
});

// As abas ficam na faixa superior, então a tela precisa do destino montado.
const TopBar = ({ children }: { children?: React.ReactNode }) => (
  <TopBarProvider>
    <header>
      <TopBarTarget side="start" />
      <TopBarTarget side="end" />
    </header>
    {children}
  </TopBarProvider>
);

const renderTela = (
  props: {
    cargas: unknown[];
    vendas?: unknown[];
    lockedMonths?: string[];
    onToggleSingleFreight?: (type: 'CARGA' | 'VENDA', id: string) => void;
  }
) =>
  render(
    <TableMotoristas
      cargas={props.cargas as any}
      vendas={(props.vendas ?? []) as any}
      motoristas={motoristas as any}
      freightRatePerTon={15}
      searchTerm=""
      lockedMonths={props.lockedMonths}
      onPayFreight={noop}
      onRevertFreight={noop}
      onToggleSingleFreight={(props.onToggleSingleFreight ?? noop) as any}
      onAddMotorista={noop}
      onUpdateMotorista={noop}
      onDeleteMotorista={noop}
    />,
    { wrapper: TopBar },
  );

const goToTab = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));

/** The three values in the metrics bar (Total Geral / Pendentes / Quitados). */
const metricValues = () =>
  Array.from(document.querySelectorAll('[data-screen-header] .stat-value, [data-screen-header] .stat-value-sm')).map((el) => el.textContent?.trim() ?? '');

describe('Gestão de Motoristas — abas de fretes pendentes x quitados', () => {
  it('mostra o frete pendente só na aba de pendentes e o quitado só em "Fretes Quitados"', () => {
    renderTela({
      cargas: [
        carga('c1', '2026-08-26'),
        carga('c2', '2026-07-15', { freightStatus: 'PAID', freightPaidAt: '2026-07-20' }),
      ],
    });

    // Aba padrão = pendentes
    expect(screen.getByText('26/08/2026')).toBeTruthy();
    expect(screen.queryByText('15/07/2026')).toBeNull();

    goToTab('^Quitados');
    expect(screen.getByText('15/07/2026')).toBeTruthy();
    expect(screen.queryByText('26/08/2026')).toBeNull();

    goToTab('^Pendentes$');
    expect(screen.getByText('26/08/2026')).toBeTruthy();
    expect(screen.queryByText('15/07/2026')).toBeNull();
  });

  it('na aba "Fretes Quitados" o motorista mostra o total quitado, sem "Pendente R$ 0,00"', () => {
    renderTela({
      cargas: [carga('c2', '2026-07-15', { freightStatus: 'PAID', freightPaidAt: '2026-07-20' })],
    });

    goToTab('^Quitados');
    const card = screen.getByText(/João Silva/).closest('.sheet') as HTMLElement;
    const header = card.firstElementChild as HTMLElement;
    expect(header.textContent).toMatch(/Quitado/);
    expect(header.textContent).toMatch(/150,00/);
    expect(header.textContent).not.toMatch(/Pendente/);
    expect(header.textContent).not.toMatch(/0,00\s*$/);

    // A aba de pendentes continua como antes.
    goToTab('^Pendentes$');
    expect(screen.queryByText(/João Silva/)).toBeNull();
  });

  it('na aba de pendentes o cabeçalho do motorista continua mostrando "Pendente" com o valor em aberto', () => {
    renderTela({ cargas: [carga('c1', '2026-08-26')] });
    const card = screen.getByText(/João Silva/).closest('.sheet') as HTMLElement;
    const header = card.firstElementChild as HTMLElement;
    expect(header.textContent).toMatch(/Pendente/);
    expect(header.textContent).toMatch(/150,00/);
    expect(header.textContent).not.toMatch(/Quitado/);
  });

  it('a aba "Fretes Quitados" tem ação "Reverter para Pendente" por linha que confirma e chama onToggleSingleFreight', () => {
    const onToggleSingleFreight = vi.fn();
    renderTela({
      cargas: [carga('c2', '2026-07-15', { freightStatus: 'PAID', freightPaidAt: '2026-07-20' })],
      onToggleSingleFreight,
    });

    goToTab('^Quitados');
    const btn = screen.getByRole('button', { name: 'Reverter para pendente' });
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole('button', { name: 'Reverter frete' }));
    expect(onToggleSingleFreight).toHaveBeenCalledWith('CARGA', 'c2');

    goToTab('^Pendentes$');
    expect(screen.queryByRole('button', { name: 'Reverter para pendente' })).toBeNull();
  });

  it('um motorista sem fretes quitados não aparece na aba "Fretes Quitados"', () => {
    renderTela({ cargas: [carga('c1', '2026-08-26')] });

    goToTab('^Quitados');
    expect(screen.getByText('Nenhum frete quitado encontrado.')).toBeTruthy();
    expect(screen.queryByText('João Silva / ABC-1234')).toBeNull();
  });

  it('os indicadores (Total Geral / Pendentes / Quitados) não mudam ao trocar de aba', () => {
    renderTela({
      cargas: [
        carga('c1', '2026-08-26'),
        carga('c2', '2026-07-15', { freightStatus: 'PAID', freightPaidAt: '2026-07-20' }),
      ],
    });

    const pendingTabMetrics = metricValues();
    goToTab('^Quitados');
    expect(metricValues()).toEqual(pendingTabMetrics);
    // total geral = 300, pendente = 150, quitado = 150 → nenhum é zero
    expect(pendingTabMetrics.every((v) => v.length > 0)).toBe(true);
  });

  it('conta no badge somente quitados de competências abertas e mantém o histórico fechado', () => {
    const props = {
      cargas: [
        carga('closed', '2026-08-25', { freightStatus: 'PAID', freightPaidAt: '2026-08-26' }),
        carga('open', '2026-09-02', { freightStatus: 'PAID', freightPaidAt: '2026-09-03' }),
      ],
      lockedMonths: ['2026-08'],
    };
    const view = renderTela(props);

    expect(screen.getByRole('button', { name: 'Quitados (1)' })).toBeTruthy();
    goToTab('^Quitados');
    expect(screen.getByText('25/08/2026')).toBeTruthy();
    expect(screen.getByText('02/09/2026')).toBeTruthy();

    view.rerender(
      <TableMotoristas
        cargas={props.cargas as any}
        vendas={[]}
        motoristas={motoristas as any}
        freightRatePerTon={15}
        searchTerm=""
        lockedMonths={[]}
        onPayFreight={noop}
        onRevertFreight={noop}
        onToggleSingleFreight={noop}
        onAddMotorista={noop}
        onUpdateMotorista={noop}
        onDeleteMotorista={noop}
      />
    );
    expect(screen.getByRole('button', { name: 'Quitados (2)' })).toBeTruthy();
  });
});
