import React from 'react';
import { TableType } from '../../types';

export const getScreenTitle = (activeTable: TableType): { title: string; subtitle: string } => {
  switch (activeTable) {
    case 'Dashboard':
      return {
        title: 'Painel Consolidado',
        subtitle: 'Visão unificada de saldos, cargas, fretes e movimentações',
      };
    case 'Klabin':
    case 'Cargas':
    case 'Depositos_Klabin':
      return {
        title: 'Módulo Klabin',
        subtitle: 'Controle de Cargas Fornecidas e Depósitos de Adiantamento Klabin S.A.',
      };
    case 'MaoDeObra':
      return {
        title: 'Módulo Mão de Obra',
        subtitle: 'Tickets de pesagem cobrados por tonelada: valores em aberto e pagos',
      };
    case 'Clientes_Produtos':
    case 'Gestao_Clientes':
    case 'Vendas':
    case 'Produtos':
      return {
        title: 'Clientes & Produtos',
        subtitle: 'Gestão comercial de vendas a terceiros e catálogo de produtos',
      };
    case 'Motoristas':
      return {
        title: 'Gestão de Motoristas',
        subtitle: 'Controle de fretes a pagar, quitações e cadastro de veículos',
      };
    case 'Historico':
      return {
        title: 'Histórico',
        subtitle: 'Competências encerradas do módulo Klabin — consulta e emissão de PDF por mês',
      };
    case 'Configuracoes':
      return {
        title: 'Configurações e Ajustes',
        subtitle: 'Cópias de segurança, tarifa padrão de frete e auditoria',
      };
    default:
      return {
        title: 'Painel Geral',
        subtitle: 'Madeireira Sol Nascente - Sistema de Gestão',
      };
  }
};

/** Título e subtítulo provisórios da tela, até cada tela montar o seu. */
export const ScreenTitle: React.FC<{ activeTable: TableType }> = ({ activeTable }) => {
  const { title, subtitle } = getScreenTitle(activeTable);
  return (
    <div className="shell-title" data-shell-title="">
      <h1 className="page-title">{title}</h1>
      <p className="shell-subtitle">{subtitle}</p>
    </div>
  );
};
