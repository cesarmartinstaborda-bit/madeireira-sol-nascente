import React from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { MaoDeObraTicketRecord } from '../../types';
import { formatBRL, formatDateBR } from '../../utils/formatters';

interface RevertTicketModalProps {
  ticket: MaoDeObraTicketRecord | null;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Mesmo padrão de "Reverter venda para pendente?". */
export const RevertTicketModal: React.FC<RevertTicketModalProps> = ({ ticket, onCancel, onConfirm }) => {
  if (!ticket || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div role="dialog" aria-label="Reverter lançamento para pendente" className="bg-[#181c23] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[var(--graphite-border-base)]">
        <div className="flex items-center space-x-3 mb-4">
          <div className="p-2.5 bg-amber-950/80 border border-amber-700 rounded-xl text-amber-400">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Reverter lançamento para pendente?</h3>
            <p className="text-xs text-slate-400">Ele voltará a aparecer na lista de valores a receber.</p>
          </div>
        </div>

        <div className="p-3 bg-[var(--graphite-surface-2)] rounded-xl border border-[var(--graphite-border-subtle)] space-y-1 mb-4 text-xs">
          <div className="flex justify-between text-slate-300">
            <span>Data:</span>
            <span className="font-bold text-white">{formatDateBR(ticket.date)}</span>
          </div>
          <div className="flex justify-between text-slate-300">
            <span>Ticket:</span>
            <span className="text-slate-200 font-mono">{ticket.ticket || '-'}</span>
          </div>
          <div className="flex justify-between text-slate-300">
            <span>Valor:</span>
            <span className="font-bold text-emerald-400 font-mono">{formatBRL(ticket.totalValue)}</span>
          </div>
        </div>

        <div className="flex items-center justify-end space-x-2">
          <button type="button" onClick={onCancel} className="mac-button-secondary">Cancelar</button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white rounded-xl transition-all shadow-md flex items-center space-x-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reverter para pendente</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
