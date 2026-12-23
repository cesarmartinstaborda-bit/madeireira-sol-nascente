import React, { useRef } from 'react';
import { TableType } from '../types';
import {
  LayoutDashboard,
  Building2,
  HardHat,
  Users,
  Truck,
  Settings,
  Archive,
  type LucideIcon,
} from 'lucide-react';
import defaultLogo from '@/assets/icon.png';
import { checkLogoFile } from '../utils/logoFile';

interface SidebarProps {
  activeTable: TableType;
  onSelectTable: (table: TableType) => void;
  counts: {
    Cargas: number;
    Depositos_Klabin: number;
    Motoristas: number;
    Clientes: number;
    Vendas: number;
    Produtos: number;
    Historico: number;
    MaoDeObra: number;
  };
  customLogo?: string;
  onUpdateCustomLogo: (logoBase64: string | undefined) => void;
  companyName?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTable,
  onSelectTable,
  counts,
  customLogo,
  onUpdateCustomLogo,
  companyName,
}) => {
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Exactly the 5 main modules
  const menuItems: {
    id: TableType;
    label: string;
    sublabel: string;
    icon: LucideIcon;
    count?: number;
  }[] = [
    {
      id: 'Dashboard',
      label: 'Painel Consolidado',
      sublabel: 'Visão Geral & Indicadores',
      icon: LayoutDashboard,
    },
    {
      id: 'Klabin',
      label: 'Klabin',
      sublabel: 'Cargas & Depósitos',
      icon: Building2,
      count: counts.Cargas + counts.Depositos_Klabin,
    },
    {
      id: 'MaoDeObra',
      label: 'Mão de Obra',
      sublabel: 'Toneladas & Quitação',
      icon: HardHat,
      count: counts.MaoDeObra,
    },
    {
      id: 'Clientes_Produtos',
      label: 'Clientes & Produtos',
      sublabel: 'Vendas & Catálogo',
      icon: Users,
      count: counts.Clientes + counts.Produtos,
    },
    {
      id: 'Motoristas',
      label: 'Gestão de Motoristas',
      sublabel: 'Fretes & Cadastro',
      icon: Truck,
      count: counts.Motoristas,
    },
    {
      id: 'Historico',
      label: 'Histórico',
      sublabel: 'Competências Encerradas',
      icon: Archive,
      count: counts.Historico,
    },
    {
      id: 'Configuracoes',
      label: 'Configurações e Ajustes',
      sublabel: 'Backups & Sistema',
      icon: Settings,
    },
  ];

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      const error = checkLogoFile(file);
      if (error) {
        alert(error);
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        onUpdateCustomLogo(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  // Determine active module including compatibility with sub-tab routes
  const isItemActive = (itemId: TableType) => {
    if (activeTable === itemId) return true;
    if (itemId === 'Klabin' && (activeTable === 'Cargas' || activeTable === 'Depositos_Klabin')) return true;
    if (itemId === 'Clientes_Produtos' && (activeTable === 'Gestao_Clientes' || activeTable === 'Vendas' || activeTable === 'Produtos')) return true;
    return false;
  };

  return (
    <aside className="sidebar floating-surface">
      {/* Brand & Logo Header */}
      <div className="sidebar-brand">
        <img
          src={customLogo || defaultLogo}
          alt="Madeireira Sol Nascente"
          className="sidebar-brand-logo"
          onClick={() => logoInputRef.current?.click()}
          title="Clique para alterar a logo"
        />
        <span className="sidebar-brand-name" title={companyName || 'Sol Nascente'}>
          {companyName || 'Sol Nascente'}
        </span>

        <input
          ref={logoInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleLogoUpload}
        />
      </div>

      {/* Navigation Links */}
      <nav className="sidebar-nav">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const active = isItemActive(item.id);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTable(item.id)}
              title={`${item.label}: ${item.sublabel}`}
              aria-current={active ? 'page' : undefined}
              className={`nav-item${active ? ' nav-item-active' : ''}`}
            >
              <Icon size={18} strokeWidth={1.6} aria-hidden="true" />
              <span className="nav-label">{item.label}</span>
              {item.count !== undefined && item.count > 0 && (
                <span className="nav-count">{item.count}</span>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
};
