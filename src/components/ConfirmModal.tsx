import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Dialog } from './shell/Dialog';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onClose: () => void;
  onConfirm: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  onClose,
  onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <Dialog
      title={title}
      icon={<AlertTriangle className="w-5 h-5 shrink-0 mt-1 text-danger" />}
      onCancel={onClose}
      size="sm"
      footer={
        <>
          <button
            onClick={onClose}
            className="btn-secondary"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            className="btn-danger"
          >
            Confirmar exclusão
          </button>
        </>
      }
    >
      <p className="text-fg-secondary">{message}</p>
    </Dialog>
  );
};
