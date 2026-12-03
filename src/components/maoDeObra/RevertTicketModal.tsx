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
    <div className="modal-backdrop">
      <div role="dialog" aria-label="Reverter lançamento para pendente" className="modal max-w-md">
        <div className="flex items-start gap-2 mb-4">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-warning" />
          <div>
            <h3 className="text-lg font-semibold text-fg">Reverter lançamento para pendente?</h3>
            <p className="text-fg-secondary">Ele voltará a aparecer na lista de valores a receber.</p>
          </div>
        </div>

        <div className="notice flex-col items-stretch gap-1 mb-5">
          <div className="flex justify-between">
            <span>Data:</span>
            <span className="font-medium text-fg">{formatDateBR(ticket.date)}</span>
          </div>
          <div className="flex justify-between">
            <span>Ticket:</span>
            <span className="text-fg">{ticket.ticket || '-'}</span>
          </div>
          <div className="flex justify-between">
            <span>Valor:</span>
            <span className="font-medium text-fg">{formatBRL(ticket.totalValue)}</span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onCancel} className="btn-secondary">Cancelar</button>
          <button
            type="button"
            onClick={onConfirm}
            className="btn-primary"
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
