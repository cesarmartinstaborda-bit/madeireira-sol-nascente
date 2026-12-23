import { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronRight, Edit2, Lock, Trash2, X } from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { formatCurrency, formatDateBR, formatNumber, timestampToLocalDate } from '../../utils/formatters';
import { generateClientPendingPdf } from '../../utils/pdfGenerator';
import { isFreightPayable, storedFreightCost } from '../../utils/sales/saleFreight';
import type { useSalesController } from './useSalesController';

type Props = {
  model: Pick<ReturnType<typeof useSalesController>,
    'clientes'
    | 'vendas'
    | 'freightRatePerTon'
    | 'appSettings'
    | 'customLogo'
    | 'activeSubTab'
    | 'vendaStatusFilter'
    | 'vendaSearchTerm'
    | 'openVendaModal'
    | 'groupedClientVendas'
    | 'collapsedGroups'
    | 'setCollapsedGroups'
    | 'pdfNotification'
    | 'setPdfNotification'
    | 'toggleGroupCollapse'
    | 'isLocked'
    | 'handleMarkAsPaid'
    | 'setVendaToRevert'
    | 'onDeleteVenda'
  >;
};

export function SalesPanel({ model }: Props) {
  const {
    clientes,
    vendas,
    freightRatePerTon,
    appSettings,
    customLogo,
    activeSubTab,
    vendaStatusFilter,
    vendaSearchTerm,
    openVendaModal,
    groupedClientVendas,
    collapsedGroups,
    setCollapsedGroups,
    pdfNotification,
    setPdfNotification,
    toggleGroupCollapse,
    isLocked,
    handleMarkAsPaid,
    setVendaToRevert,
    onDeleteVenda,
  } = model;
  const [vendaToDelete, setVendaToDelete] = useState<string | null>(null);

  if (activeSubTab !== 'SALES') return null;

  const isPending = vendaStatusFilter === 'PENDING';
  const allCollapsed = groupedClientVendas.every((g) => collapsedGroups[g.key]);

  return (
    <div className="space-y-3">
      {groupedClientVendas.length === 0 ? (
        <div className="sheet p-12 text-center text-fg-secondary">
          {vendaSearchTerm
            ? 'Nenhuma venda encontrada para esta pesquisa.'
            : isPending
            ? 'Nenhuma venda pendente.'
            : 'Nenhuma venda quitada.'}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between px-1 text-small text-fg-secondary">
            <span>
              {groupedClientVendas.length} {groupedClientVendas.length === 1 ? 'cliente' : 'clientes'}{' '}
              {isPending ? 'com valores a receber' : 'com vendas quitadas'}
            </span>
            <button
              type="button"
              onClick={() => {
                const newMap: Record<string, boolean> = {};
                groupedClientVendas.forEach((g) => {
                  newMap[g.key] = !allCollapsed;
                });
                setCollapsedGroups(newMap);
              }}
              className="text-action"
            >
              {allCollapsed ? 'Expandir todos' : 'Recolher todos'}
            </button>
          </div>

          {pdfNotification && (
            <div className="notice items-center justify-between">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {pdfNotification}
              </span>
              <button type="button" onClick={() => setPdfNotification(null)} className="row-action" aria-label="Fechar aviso">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {groupedClientVendas.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.key]);
            return (
              <div key={group.key} className="sheet overflow-hidden">
                <div onClick={() => toggleGroupCollapse(group.key)} className="sheet-group-header">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-fg-secondary">
                      {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0">
                      <span className="font-semibold">{group.clientName}</span>
                      {group.clientContact && <span className="cell-sub">{group.clientContact}</span>}
                    </div>
                    <span className="text-small text-fg-secondary whitespace-nowrap">
                      {group.sales.length}{' '}
                      {group.sales.length === 1
                        ? isPending
                          ? 'venda pendente'
                          : 'venda quitada'
                        : isPending
                        ? 'vendas pendentes'
                        : 'vendas quitadas'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-small text-fg-secondary">{isPending ? 'Total a receber' : 'Total quitado'}</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(group.totalValue)}</span>
                    {isPending && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const success = generateClientPendingPdf({
                            client: { id: group.clientId, name: group.clientName },
                            // Todas as pendentes do cliente, mesmo com busca ativa: cobrança parcial cobra a menos.
                            vendas,
                            clientes,
                            appSettings,
                            customLogo,
                          });
                          if (!success) {
                            setPdfNotification('Este cliente não possui valores pendentes.');
                            setTimeout(() => setPdfNotification(null), 3500);
                          }
                        }}
                        className="btn-secondary"
                        title={vendaSearchTerm ? 'Gerar demonstrativo em PDF com todas as vendas pendentes deste cliente, não só as desta pesquisa' : 'Gerar demonstrativo em PDF para este cliente'}
                      >
                        Gerar PDF
                      </button>
                    )}
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="overflow-x-auto border-t border-divider-strong">
                    <table className="data-table">
                      <thead>
                        <tr className="table-head">
                          <th>Data</th>
                          <th>Produto</th>
                          <th className="num">Qtd</th>
                          <th className="num">Preço un.</th>
                          <th className="num">Total</th>
                          <th className="num">Frete</th>
                          {!isPending && <th>Quitado em</th>}
                          <th>Status</th>
                          <th className="center cell-actions">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.sales.map((v) => {
                          const locked = isLocked(v.date);
                          const hasFreight = isFreightPayable(v);
                          const freightPaid = v.freightStatus === 'PAID';
                          return (
                            <tr key={v.id} className="table-row">
                              <td>
                                <div className="flex items-center gap-1.5">
                                  {locked && <Lock className="w-3.5 h-3.5 text-fg-secondary" aria-label="Mês trancado" />}
                                  <span className="tabular-nums">{formatDateBR(v.date)}</span>
                                </div>
                              </td>
                              <td><span className="cell-clamp-2" title={v.product || undefined}>{v.product}</span></td>
                              <td className="num">{formatNumber(v.quantity, 2)}</td>
                              <td className="num cell-secondary">{formatCurrency(v.unitPrice)}</td>
                              <td className="num">{formatCurrency(v.totalValue)}</td>
                              <td className={hasFreight ? 'num' : 'num cell-secondary'}>
                                {hasFreight ? (
                                  <>
                                    {formatCurrency(storedFreightCost(v, freightRatePerTon))}
                                    <span className="cell-sub cell-truncate" title={v.driverPlate || undefined}>
                                      {!freightPaid && <span className="status-dot-warning inline-block mr-1.5 align-middle" aria-hidden="true" />}
                                      {freightPaid ? 'Pago' : 'Pendente'}
                                      {v.driverPlate ? ` · ${v.driverPlate}` : ''}
                                    </span>
                                  </>
                                ) : (
                                  'Sem frete'
                                )}
                              </td>
                              {!isPending && (
                                <td className="cell-secondary tabular-nums">
                                  {v.paidAt ? formatDateBR(timestampToLocalDate(v.paidAt)) : '-'}
                                </td>
                              )}
                              <td>
                                <div className="inline-flex items-center gap-3">
                                  {isPending ? (
                                    <>
                                      <span className="inline-flex items-center gap-2">
                                        <span className="status-dot-warning" aria-hidden="true" />
                                        Pendente
                                      </span>
                                      <button
                                        type="button"
                                        disabled={locked}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleMarkAsPaid(v);
                                        }}
                                        className="text-action"
                                        title={locked ? 'Período trancado' : 'Clique para marcar como PAGO / QUITADO'}
                                      >
                                        Quitar
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <span>Pago</span>
                                      <button
                                        type="button"
                                        disabled={locked}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setVendaToRevert(v);
                                        }}
                                        className="text-action"
                                        title={locked ? 'Período trancado' : 'Reverter esta venda para Pendente'}
                                      >
                                        Reverter
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                              <td className="center cell-actions">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={locked}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openVendaModal(v);
                                    }}
                                    className="row-action"
                                    title="Editar venda"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={locked}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setVendaToDelete(v.id);
                                    }}
                                    className="row-action"
                                    title="Excluir venda"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      <ConfirmModal
        isOpen={vendaToDelete !== null}
        title="Excluir venda"
        message="Excluir este lançamento de venda?"
        onClose={() => setVendaToDelete(null)}
        onConfirm={() => {
          if (vendaToDelete) onDeleteVenda(vendaToDelete);
          setVendaToDelete(null);
        }}
      />
    </div>
  );
}
