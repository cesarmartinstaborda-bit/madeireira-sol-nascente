import React from 'react';
import { Edit2, HardHat, Lock, Trash2 } from 'lucide-react';
import { MaoDeObraTicketRecord } from '../../types';
import { formatBRL, formatDateBR } from '../../utils/formatters';
import { formatTons } from '../../utils/maoDeObra';

interface TicketsTableProps {
  title: string;
  records: MaoDeObraTicketRecord[];
  isDateLocked: (dateStr?: string) => boolean;
  onSetStatus: (id: string, status: 'PENDING' | 'PAID') => void;
  onEdit: (record: MaoDeObraTicketRecord) => void;
  onDelete: (record: MaoDeObraTicketRecord) => void;
}

export const TicketsTable: React.FC<TicketsTableProps> = ({ title, records, isDateLocked, onSetStatus, onEdit, onDelete }) => (
  <div className="glass-card-static overflow-hidden">
    <div className="p-4 border-b border-[var(--graphite-border-subtle)] flex items-center justify-between">
      <h2 className="text-sm font-bold text-white flex items-center space-x-2">
        <HardHat className="w-4 h-4 text-blue-400" />
        <span>{title} ({records.length})</span>
      </h2>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="mac-table-header">
            <th className="py-2.5 px-3">Data</th>
            <th className="py-2.5 px-3">Ticket</th>
            <th className="py-2.5 px-3 text-right">Toneladas</th>
            <th className="py-2.5 px-3">Tipo</th>
            <th className="py-2.5 px-3 text-right">Valor/t</th>
            <th className="py-2.5 px-3 text-right">Valor Total</th>
            <th className="py-2.5 px-3 text-center">Pago</th>
            <th className="py-2.5 px-3 text-center">Ações</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--graphite-border-subtle)] text-slate-300">
          {records.length === 0 ? (
            <tr>
              <td colSpan={8} className="p-8 text-center text-slate-500 font-medium">Nenhum lançamento neste filtro.</td>
            </tr>
          ) : (
            records.map((r) => {
              const locked = isDateLocked(r.date);
              const paid = r.status === 'PAID';
              return (
                <tr key={r.id} className="mac-table-row">
                  <td className="py-2.5 px-3 font-medium text-slate-200 whitespace-nowrap">
                    <div className="flex items-center space-x-1">
                      {locked && <Lock className="w-3 h-3 text-amber-400" aria-label="Competência trancada" />}
                      <span>{formatDateBR(r.date)}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono">{r.ticket || '—'}</td>
                  <td className="py-2.5 px-3 text-right font-bold text-slate-200 font-mono">{formatTons(r.quantityTons)}</td>
                  <td className="py-2.5 px-3">
                    <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${r.isTora ? 'bg-amber-950/80 text-amber-300 border-amber-800' : 'bg-[#1a1d24] text-slate-300 border-[var(--graphite-border-subtle)]'}`}>
                      {r.isTora ? 'Tora' : 'Só mão de obra'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-400 font-mono">{formatBRL(r.pricePerTon)}</td>
                  <td className="py-2.5 px-3 text-right font-extrabold text-emerald-400 font-mono">{formatBRL(r.totalValue)}</td>
                  <td className="py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      checked={paid}
                      onChange={() => onSetStatus(r.id, paid ? 'PENDING' : 'PAID')}
                      aria-label={paid ? 'Marcar como em aberto' : 'Marcar como pago'}
                      className="accent-[var(--graphite-accent-blue)] cursor-pointer"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <div className="flex items-center justify-center space-x-1">
                      <button
                        onClick={() => onEdit(r)}
                        disabled={locked}
                        className="p-1 text-slate-400 hover:text-blue-400 hover:bg-[var(--graphite-surface-2)] rounded-md transition-all disabled:opacity-40 disabled:pointer-events-none"
                        title="Editar lançamento"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDelete(r)}
                        disabled={locked}
                        className="p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 rounded-md transition-all disabled:opacity-40 disabled:pointer-events-none"
                        title="Excluir lançamento"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  </div>
);
