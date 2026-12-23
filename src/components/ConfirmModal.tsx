import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Dialog } from './shell/Dialog';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  /** Texto do botão de confirmação. */
  confirmLabel?: string;
  /** `primary` para ações que não apagam nada (quitar, salvar mesmo assim). */
  tone?: 'danger' | 'primary';
  onClose: () => void;
  onConfirm: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirmar exclusão',
  tone = 'danger',
  onClose,
  onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <Dialog
      title={title}
      icon={<AlertTriangle className={`w-5 h-5 shrink-0 mt-1 ${tone === 'danger' ? 'text-danger' : 'text-fg-secondary'}`} />}
      onCancel={onClose}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={tone === 'danger' ? 'btn-danger' : 'btn-primary'}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-fg-secondary">{message}</p>
    </Dialog>
  );
};
