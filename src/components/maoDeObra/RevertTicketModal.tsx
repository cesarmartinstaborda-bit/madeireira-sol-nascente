import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { MaoDeObraTicketRecord } from '../../types';
import { formatBRL, formatDateBR } from '../../utils/formatters';
import { Dialog } from '../shell/Dialog';

interface RevertTicketModalProps {
  ticket: MaoDeObraTicketRecord | null;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Mesmo padrão de "Reverter venda para pendente?". */
export const RevertTicketModal: React.FC<RevertTicketModalProps> = ({ ticket, onCancel, onConfirm }) => {
  if (!ticket) return null;
  return (
    <Dialog
      title="Reverter lançamento para pendente?"
      description="Ele voltará a aparecer na lista de valores a receber."
      icon={<AlertCircle className="w-5 h-5 shrink-0 mt-1 text-warning" />}
      onCancel={onCancel}
      footer={
        <>
          <button type="button" onClick={onCancel} className="btn-secondary">Cancelar</button>
          <button
            type="button"
            onClick={onConfirm}
            className="btn-primary"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reverter para pendente</span>
          </button>
        </>
      }
    >
      <div className="notice flex-col items-stretch gap-1">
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
    </Dialog>
  );
};
