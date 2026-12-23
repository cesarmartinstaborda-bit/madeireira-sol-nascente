import React from 'react';
import { Edit2, Trash2 } from 'lucide-react';
import { MaoDeObraTicketRecord } from '../../types';
import { formatBRL, formatDateBR, timestampToLocalDate } from '../../utils/formatters';
import { formatTons } from '../../utils/maoDeObra';

export type TicketStatusView = 'PENDING' | 'PAID';

interface TicketsListProps {
  view: TicketStatusView;
  /** Termo da busca (só para escolher o texto de lista vazia). */
  search: string;
  records: MaoDeObraTicketRecord[];
  isDateLocked: (dateStr?: string) => boolean;
  onEdit: (record: MaoDeObraTicketRecord) => void;
  onDelete: (record: MaoDeObraTicketRecord) => void;
  onPay: (record: MaoDeObraTicketRecord) => void;
  onRevert: (record: MaoDeObraTicketRecord) => void;
  notice: string;
}

/** Lista Pendentes/Quitados em folha simples; abas, busca e ações ficam na faixa. */
export const TicketsList: React.FC<TicketsListProps> = (p) => {
  const paidView = p.view === 'PAID';
  return (
    <div className="space-y-3">
      {p.notice && <p role="status" className="px-1 text-small text-fg-secondary">{p.notice}</p>}

      {p.records.length === 0 ? (
        <div className="sheet p-12 text-center text-fg-secondary">
          {p.search ? 'Nenhum lançamento encontrado para esta pesquisa.' : paidView ? 'Nenhum lançamento quitado.' : 'Nenhum lançamento pendente.'}
        </div>
      ) : (
        <div className="sheet overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr className="table-head">
                <th>Data</th>
                <th>Ticket</th>
                <th>Tipo</th>
                <th className="num">Toneladas</th>
                <th className="num">Preço/t</th>
                <th className="num">Valor total</th>
                {paidView && <th>Quitado em</th>}
                <th>Situação</th>
                <th className="center cell-actions">Ações</th>
              </tr>
            </thead>
            <tbody>
              {p.records.map((r) => {
                const locked = p.isDateLocked(r.date);
                return (
                  <tr key={r.id} className="table-row">
                    <td className="tabular-nums">{formatDateBR(r.date)}</td>
                    <td className="tabular-nums" title={r.notes || undefined}><span className="cell-clamp-2 wrap-anywhere">{r.ticket || '-'}</span></td>
                    <td>{r.isTora ? 'Tora' : 'Só mão de obra'}</td>
                    <td className="num">{formatTons(r.quantityTons)}</td>
                    <td className="num cell-secondary">{formatBRL(r.pricePerTon)}</td>
                    <td className="num">{formatBRL(r.totalValue)}</td>
                    {paidView && (
                      <td className="cell-secondary tabular-nums">{r.paidAt ? formatDateBR(timestampToLocalDate(r.paidAt)) : '-'}</td>
                    )}
                    <td>
                      <div className="inline-flex items-center gap-3">
                        {paidView ? (
                          <>
                            <span>Pago</span>
                            <button
                              type="button"
                              onClick={() => p.onRevert(r)}
                              className="text-action"
                              title="Reverter este lançamento para Pendente"
                            >
                              Reverter
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-2">
                              <span className="status-dot-warning" aria-hidden="true" />
                              Pendente
                            </span>
                            <button
                              type="button"
                              onClick={() => p.onPay(r)}
                              className="text-action"
                              title="Clique para marcar como PAGO / QUITADO"
                            >
                              Quitar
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
                          onClick={() => p.onEdit(r)}
                          className="row-action"
                          title={locked ? 'Período trancado' : 'Editar lançamento'}
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => p.onDelete(r)}
                          className="row-action"
                          title={locked ? 'Período trancado' : 'Excluir lançamento'}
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
};
