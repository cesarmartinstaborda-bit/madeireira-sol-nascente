import React, { useEffect, useState } from 'react';
import { ClientRecord, VendaRecord, ProdutoRecord, MotoristaRecord, AppSettings } from '../types';
import { GestaoClientesDashboard } from './GestaoClientesDashboard';
import { TableProdutos } from './TableProdutos';
import { TopBarSlot } from './shell/TopBar';
import { ScreenHeader } from './shell/ScreenHeader';

type MainTab = 'VENDAS' | 'CLIENTES' | 'PRODUTOS';

interface ClientesProdutosDashboardProps {
  clientes: ClientRecord[];
  vendas: VendaRecord[];
  produtos: ProdutoRecord[];
  motoristas?: MotoristaRecord[];
  freightRatePerTon?: number;
  defaultSaleFreightPayable?: boolean;
  searchTerm: string;
  /** Cadastro e edição: `false` = recusado, o formulário continua aberto. */
  onAddClient: (client: Partial<ClientRecord>) => boolean | void;
  onUpdateClient: (client: ClientRecord) => boolean | void;
  onDeleteClient: (id: string) => void;
  onAddVenda: (venda: Partial<VendaRecord>) => void;
  onUpdateVenda: (venda: VendaRecord) => void;
  onDeleteVenda: (id: string) => void;
  onToggleVendaStatus: (id: string) => void;
  onAddProduto: (prod: Partial<ProdutoRecord>) => boolean | void;
  onUpdateProduto: (prod: ProdutoRecord) => boolean | void;
  onDeleteProduto: (id: string) => void;
  lockedMonths?: string[];
  initialSubTab?: 'CLIENTES_VENDAS' | 'PRODUTOS';
  appSettings?: AppSettings;
  customLogo?: string;
  onSearchChange?: (term: string) => void;
  /** Diz qual aba está aberta (o botão CSV exporta o que ela mostra). */
  onTabShown?: (tab: 'Vendas' | 'Clientes' | 'Produtos') => void;
}

export const ClientesProdutosDashboard: React.FC<ClientesProdutosDashboardProps> = ({
  clientes,
  vendas,
  produtos,
  motoristas = [],
  freightRatePerTon = 15,
  defaultSaleFreightPayable = false,
  searchTerm,
  onAddClient,
  onUpdateClient,
  onDeleteClient,
  onAddVenda,
  onUpdateVenda,
  onDeleteVenda,
  onToggleVendaStatus,
  onAddProduto,
  onUpdateProduto,
  onDeleteProduto,
  lockedMonths = [],
  initialSubTab = 'CLIENTES_VENDAS',
  appSettings,
  customLogo,
  onSearchChange,
  onTabShown,
}) => {
  const [mainTab, setMainTab] = useState<MainTab>(initialSubTab === 'PRODUTOS' ? 'PRODUTOS' : 'VENDAS');
  useEffect(() => {
    onTabShown?.(mainTab === 'PRODUTOS' ? 'Produtos' : mainTab === 'CLIENTES' ? 'Clientes' : 'Vendas');
  }, [mainTab]);

  const tabButton = (tab: MainTab, label: string) => (
    <button
      type="button"
      onClick={() => {
        // Vendas tem busca própria: a de Produtos não pode ficar guardada e filtrar na volta.
        if (tab !== mainTab) onSearchChange?.('');
        setMainTab(tab);
      }}
      className={`segmented-item${mainTab === tab ? ' segmented-item-active' : ''}`}
    >
      {label}
    </button>
  );

  const mainTabs = (
    <div className="segmented floating-surface">
      {tabButton('VENDAS', `Vendas (${vendas.length})`)}
      {tabButton('CLIENTES', `Clientes (${clientes.length})`)}
      {tabButton('PRODUTOS', `Produtos (${produtos.length})`)}
    </div>
  );

  if (mainTab === 'PRODUTOS') {
    return (
      <div>
        <TopBarSlot side="start">{mainTabs}</TopBarSlot>
        <ScreenHeader title="Clientes & Produtos" />
        <TableProdutos
          records={produtos}
          searchTerm={searchTerm}
          onAddRecord={onAddProduto}
          onUpdateRecord={onUpdateProduto}
          onDeleteRecord={onDeleteProduto}
          onSearchChange={onSearchChange}
        />
      </div>
    );
  }

  return (
    <GestaoClientesDashboard
      mainTabs={mainTabs}
      activeSubTab={mainTab === 'CLIENTES' ? 'CLIENTS' : 'SALES'}
      onActiveSubTabChange={(tab) => setMainTab(tab === 'CLIENTS' ? 'CLIENTES' : 'VENDAS')}
      clientes={clientes}
      vendas={vendas}
      produtos={produtos}
      motoristas={motoristas}
      freightRatePerTon={freightRatePerTon}
      defaultSaleFreightPayable={defaultSaleFreightPayable}
      onAddClient={onAddClient}
      onUpdateClient={onUpdateClient}
      onDeleteClient={onDeleteClient}
      onAddVenda={onAddVenda}
      onUpdateVenda={onUpdateVenda}
      onDeleteVenda={onDeleteVenda}
      onToggleVendaStatus={onToggleVendaStatus}
      lockedMonths={lockedMonths}
      appSettings={appSettings}
      customLogo={customLogo}
    />
  );
};
