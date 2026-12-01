import React from 'react';
import { CheckCircle2, Edit2, FileImage, FileText, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { MaoDeObraTicketRecord } from '../../types';
import { formatBRL, formatDateBR } from '../../utils/formatters';
import { formatTons } from '../../utils/maoDeObra';

export type TicketStatusView = 'PENDING' | 'PAID';

interface TicketsListProps {
  view: TicketStatusView;
  onViewChange: (view: TicketStatusView) => void;
  pendingCount: number;
  paidCount: number;
  /** Total a receber de todos os pendentes (não muda com a busca). */
  openTotal: number;
  search: string;
  onSearchChange: (value: string) => void;
  records: MaoDeObraTicketRecord[];
  isDateLocked: (dateStr?: string) => boolean;
  onNew: () => void;
  onEdit: (record: MaoDeObraTicketRecord) => void;
  onDelete: (record: MaoDeObraTicketRecord) => void;
  onPay: (record: MaoDeObraTicketRecord) => void;
  onRevert: (record: MaoDeObraTicketRecord) => void;
  onImage: () => void;
  onPdf: () => void;
  notice: string;
}

/** Lista Pendentes/Quitados no padrão da lista de vendas de Clientes & Produtos. */
export const TicketsList: React.FC<TicketsListProps> = (p) => {
  const paidView = p.view === 'PAID';
  return (
    <div className="glass-card-static overflow-hidden">
      <div className="p-4 border-b border-[var(--graphite-border-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="mac-segmented-control">
          <button
            type="button"
            onClick={() => p.onViewChange('PENDING')}
            className={`mac-segmented-item ${p.view === 'PENDING' ? 'mac-segmented-item-active text-amber-300' : 'text-slate-400'}`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            <span>Pendentes ({p.pendingCount})</span>
          </button>
          <button
            type="button"
            onClick={() => p.onViewChange('PAID')}
            className={`mac-segmented-item ${p.view === 'PAID' ? 'mac-segmented-item-active text-emerald-300' : 'text-slate-400'}`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>Quitados ({p.paidCount})</span>
          </button>
        </div>

        <div className="flex items-center space-x-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Buscar lançamentos"
              value={p.search}
              onChange={(e) => p.onSearchChange(e.target.value)}
              placeholder={paidView ? 'Buscar em quitados...' : 'Buscar em pendentes...'}
              className="pl-8 pr-3 py-1.5 bg-[#12151a] border border-[var(--graphite-border-base)] rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[var(--graphite-accent-blue)] w-48 sm:w-60"
            />
          </div>
          <button type="button" onClick={p.onNew} className="mac-button-primary whitespace-nowrap">
            <Plus className="w-3.5 h-3.5" />
            <span>Novo lançamento</span>
          </button>
        </div>
      </div>

      {!paidView && (
        <div className="px-4 py-3 border-b border-[var(--graphite-border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400 font-medium">
            Total a receber:{' '}
            <span className="text-base font-extrabold text-amber-300 font-mono" data-testid="total-a-receber">{formatBRL(p.openTotal)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={p.onImage} disabled={p.pendingCount === 0} className="mac-button-secondary inline-flex items-center gap-1.5 disabled:opacity-40">
              <FileImage className="w-3.5 h-3.5" /> Gerar imagem
            </button>
            <button type="button" onClick={p.onPdf} disabled={p.pendingCount === 0} className="mac-button-secondary inline-flex items-center gap-1.5 disabled:opacity-40">
              <FileText className="w-3.5 h-3.5" /> Gerar PDF
            </button>
          </div>
        </div>
      )}
      {p.notice && <p role="status" className="px-4 pt-3 text-[11px] text-slate-400">{p.notice}</p>}

      <div className="p-4">
        {p.records.length === 0 ? (
          <div className="p-12 text-center text-slate-500 font-medium bg-[#12151a]/50 rounded-2xl border border-[var(--graphite-border-subtle)]">
            {p.search ? 'Nenhum lançamento encontrado para esta pesquisa.' : paidView ? 'Nenhum lançamento quitado.' : 'Nenhum lançamento pendente.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[var(--graphite-border-base)]">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="mac-table-header">
                  <th className="py-2.5 px-3">Data</th>
                  <th className="py-2.5 px-3">Ticket</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3 text-right">Toneladas</th>
                  <th className="py-2.5 px-3 text-right">Preço/t</th>
                  <th className="py-2.5 px-3 text-right">Valor total</th>
                  {paidView && <th className="py-2.5 px-3 text-center">Quitado em</th>}
                  <th className="py-2.5 px-3 text-center">Situação</th>
                  <th className="py-2.5 px-3 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--graphite-border-subtle)] text-slate-300">
                {p.records.map((r) => {
                  const locked = p.isDateLocked(r.date);
                  return (
                    <tr key={r.id} className="mac-table-row">
                      <td className="py-2.5 px-3 font-medium text-slate-200 whitespace-nowrap">{formatDateBR(r.date)}</td>
                      <td className="py-2.5 px-3 font-mono" title={r.notes || undefined}>{r.ticket || '-'}</td>
                      <td className="py-2.5 px-3">
                        <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${r.isTora ? 'bg-amber-950/80 text-amber-300 border-amber-800' : 'bg-[#1a1d24] text-slate-300 border-[var(--graphite-border-subtle)]'}`}>
                          {r.isTora ? 'Tora' : 'Só mão de obra'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-200 font-mono">{formatTons(r.quantityTons)}</td>
                      <td className="py-2.5 px-3 text-right text-slate-400 font-mono">{formatBRL(r.pricePerTon)}</td>
                      <td className="py-2.5 px-3 text-right font-extrabold text-emerald-400 font-mono">{formatBRL(r.totalValue)}</td>
                      {paidView && (
                        <td className="py-2.5 px-3 text-center text-slate-400 whitespace-nowrap font-mono text-[11px]">
                          {r.paidAt ? formatDateBR(r.paidAt.split('T')[0]) : '-'}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-center">
                        {paidView ? (
                          <div className="inline-flex items-center space-x-1.5">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-800">PAGO</span>
                            <button
                              type="button"
                              onClick={() => p.onRevert(r)}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold transition-all bg-[#232832] hover:bg-amber-950/60 text-slate-300 hover:text-amber-300 border border-[var(--graphite-border-subtle)] hover:border-amber-800 flex items-center space-x-1"
                              title="Reverter este lançamento para Pendente"
                            >
                              <RotateCcw className="w-3 h-3 text-amber-400" />
                              <span>Reverter</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => p.onPay(r)}
                            className="px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all bg-amber-950/80 hover:bg-emerald-900 text-amber-300 hover:text-emerald-200 border border-amber-800 hover:border-emerald-700 flex items-center space-x-1 mx-auto"
                            title="Clique para marcar como PAGO / QUITADO"
                          >
                            <CheckCircle2 className="w-3 h-3 text-amber-400" />
                            <span>PENDENTE (Quitar)</span>
                          </button>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center space-x-1">
                          <button
                            type="button"
                            disabled={locked}
                            onClick={() => p.onEdit(r)}
                            className="p-1 text-slate-400 hover:text-blue-400 hover:bg-[var(--graphite-surface-2)] rounded-md transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                            title={locked ? 'Período trancado' : 'Editar lançamento'}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={locked}
                            onClick={() => p.onDelete(r)}
                            className="p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 rounded-md transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                            title={locked ? 'Período trancado' : 'Excluir lançamento'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
    </div>
  );
};
