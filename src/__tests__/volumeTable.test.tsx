import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardOverview } from '../components/DashboardOverview';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';

afterEach(cleanup);

const longProduct =
  'Tora selecionada de reflorestamento para processamento industrial no beneficiamento das Araucárias';

describe('Painel / Volumes por madeira', () => {
  it('limita o nome do produto a duas linhas com o nome inteiro no title', () => {
    const database = {
      appSettings: {},
      Cargas: [
        { id: 'c1', date: '2026-12-03', product: longProduct, quantityTons: 4, totalValue: 60000 },
        { id: 'c2', date: '2026-12-03', product: 'Pinus Fina', quantityTons: 38, totalValue: 7220 },
      ],
      Depositos_Klabin: [],
      Frete: [],
      Clientes: [],
      Vendas: [],
      Produtos: [],
      Motoristas: [],
      MaoDeObra_Tickets: [],
    } as any;
    render(
      <TopBarProvider>
        <TopBarTarget side="start" />
        <TopBarTarget side="end" />
        <DashboardOverview database={database} onNavigate={vi.fn()} onToggleLockMonth={vi.fn()} />
      </TopBarProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Volumes por madeira' }));

    const name = screen.getByText(longProduct);
    expect(name.tagName).toBe('SPAN');
    expect(name.className).toBe('cell-clamp-2');
    expect(name.getAttribute('title')).toBe(longProduct);
    expect(name.closest('td')).not.toBeNull();
  });
});
