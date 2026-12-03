import React from 'react';
import { formatCurrency } from '../utils/formatters';
import { TopBarSlot } from './shell/TopBar';
import { ScreenHeader } from './shell/ScreenHeader';
import { ClientModal } from './sales/ClientModal';
import { ClientsPanel } from './sales/ClientsPanel';
import { RevertSaleModal } from './sales/RevertSaleModal';
import { SaleModal } from './sales/SaleModal';
import { SalesPanel } from './sales/SalesPanel';
import { useSalesController, type GestaoClientesDashboardProps } from './sales/useSalesController';

type Props = GestaoClientesDashboardProps & {
  /** Abas principais da tela (Vendas | Clientes | Produtos), levadas à faixa junto com o filtro de status. */
  mainTabs?: React.ReactNode;
};

export const GestaoClientesDashboard: React.FC<Props> = ({ mainTabs, ...props }) => {
  const model = useSalesController(props);
  const {
    totalVendaSum,
    totalPaidVendas,
    totalPendingVendas,
    activeSubTab,
    vendaStatusFilter,
    setVendaStatusFilter,
    pendingVendasAll,
    openPaidVendasCount,
    vendaSearchTerm,
    setVendaSearchTerm,
    openVendaModal,
    openClientModal,
  } = model;

  return (
    <div>
      <TopBarSlot side="start">
        {mainTabs}
        {activeSubTab === 'SALES' && (
          <div className="segmented floating-surface">
            <button
              type="button"
              onClick={() => setVendaStatusFilter('PENDING')}
              className={`segmented-item${vendaStatusFilter === 'PENDING' ? ' segmented-item-active' : ''}`}
            >
              Pendentes ({pendingVendasAll.length})
            </button>
            <button
              type="button"
              onClick={() => setVendaStatusFilter('PAID')}
              className={`segmented-item${vendaStatusFilter === 'PAID' ? ' segmented-item-active' : ''}`}
            >
              Quitadas ({openPaidVendasCount})
            </button>
          </div>
        )}
      </TopBarSlot>

      <TopBarSlot side="end">
        {activeSubTab === 'SALES' ? (
          <>
            <input
              type="search"
              className="search capsule-search floating-surface"
              value={vendaSearchTerm}
              onChange={(e) => setVendaSearchTerm(e.target.value)}
              placeholder={vendaStatusFilter === 'PENDING' ? 'Buscar em pendentes...' : 'Buscar em quitadas...'}
              aria-label="Buscar"
            />
            <button type="button" onClick={() => openVendaModal()} className="capsule capsule-primary">
              Nova Venda
            </button>
          </>
        ) : (
          <button type="button" onClick={() => openClientModal()} className="capsule capsule-primary">
            Cadastrar Cliente
          </button>
        )}
      </TopBarSlot>

      <ScreenHeader
        title="Clientes & Produtos"
        stats={[
          { label: 'A receber', value: formatCurrency(totalPendingVendas), size: 'lg' },
          { label: 'Faturamento total', value: formatCurrency(totalVendaSum), size: 'md' },
          { label: 'Recebido', value: formatCurrency(totalPaidVendas), size: 'md' },
        ]}
      />

      <SalesPanel model={model} />
      <ClientsPanel model={model} />
      <RevertSaleModal model={model} />
      <ClientModal model={model} />
      <SaleModal model={model} />
    </div>
  );
};
