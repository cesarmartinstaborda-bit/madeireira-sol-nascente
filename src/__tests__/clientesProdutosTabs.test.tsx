import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientesProdutosDashboard } from '../components/ClientesProdutosDashboard';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';

afterEach(cleanup);

const noop = vi.fn();
const cliente = { id: 'cl1', name: 'Cliente A', contact: '', notes: '', createdAt: '2026-01-01T00:00:00Z' };
const venda = { id: 'v1', date: '2026-09-02', clientId: 'cl1', clientName: 'Cliente A', product: 'Pinus', quantity: 1, unitPrice: 100, totalValue: 100, status: 'PAID', paidAt: '2026-09-02T12:00:00Z', notes: '', createdAt: '2026-09-02T12:00:00Z' };
const produto = { id: 'p1', name: 'Pinus', unitOfMeasure: 'ton', referencePrice: 100, status: 'ACTIVE', createdAt: '2026-01-01T00:00:00Z' };

const TopBar = ({ children }: { children?: React.ReactNode }) => (
  <TopBarProvider>
    <header>
      <TopBarTarget side="start" />
      <TopBarTarget side="end" />
    </header>
    {children}
  </TopBarProvider>
);

const renderScreen = (initialSubTab: 'CLIENTES_VENDAS' | 'PRODUTOS' = 'CLIENTES_VENDAS') =>
  render(
    <ClientesProdutosDashboard
      clientes={[cliente] as any}
      vendas={[venda] as any}
      produtos={[produto] as any}
      searchTerm=""
      initialSubTab={initialSubTab}
      onAddClient={noop}
      onUpdateClient={noop}
      onDeleteClient={noop}
      onAddVenda={noop}
      onUpdateVenda={noop}
      onDeleteVenda={noop}
      onToggleVendaStatus={noop}
      onAddProduto={noop}
      onUpdateProduto={noop}
      onDeleteProduto={noop}
    />,
    { wrapper: TopBar },
  );

const tab = (name: RegExp) => screen.getByRole('button', { name });
const isActive = (name: RegExp) => tab(name).className.includes('segmented-item-active');

describe('Clientes & Produtos — voltar da aba Produtos', () => {
  it('volta para Vendas com a lista recomeçando em Pendentes, como antes da migração', () => {
    renderScreen();
    fireEvent.click(tab(/^Quitadas/));
    expect(isActive(/^Quitadas/)).toBe(true);

    fireEvent.click(tab(/^Produtos \(/));
    expect(isActive(/^Produtos \(/)).toBe(true);
    expect(screen.queryByRole('button', { name: /^Pendentes/ })).toBeNull();

    fireEvent.click(tab(/^Vendas \(/));
    expect(isActive(/^Vendas \(/)).toBe(true);
    expect(isActive(/^Pendentes/)).toBe(true);
  });

  it('a rota Produtos abre a aba Produtos e o retorno leva à aba Vendas', () => {
    renderScreen('PRODUTOS');
    expect(isActive(/^Produtos \(/)).toBe(true);
    fireEvent.click(tab(/^Vendas \(/));
    expect(isActive(/^Vendas \(/)).toBe(true);
    expect(isActive(/^Clientes \(/)).toBe(false);
  });
});
