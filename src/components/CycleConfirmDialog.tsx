import React from 'react';
import { Lock, Unlock } from 'lucide-react';
import { Dialog } from './shell/Dialog';
import { formatMonthYearBR } from '../utils/formatters';

interface CycleConfirmDialogProps {
  mode: 'LOCK' | 'UNLOCK';
  monthKey: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Confirmação de fechar ou reabrir um mês, igual no Painel e em Configurações. */
export const CycleConfirmDialog: React.FC<CycleConfirmDialogProps> = ({ mode, monthKey, onCancel, onConfirm }) => (
  <Dialog
    title={mode === 'LOCK' ? `Fechar ${formatMonthYearBR(monthKey)}?` : `Reabrir ${formatMonthYearBR(monthKey)}?`}
    icon={mode === 'LOCK' ? (
      <Lock className="w-4 h-4 shrink-0 mt-1.5 text-fg-secondary" aria-hidden="true" />
    ) : (
      <Unlock className="w-4 h-4 shrink-0 mt-1.5 text-fg-secondary" aria-hidden="true" />
    )}
    onCancel={onCancel}
    footer={
      <>
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancelar
        </button>
        <button type="button" onClick={onConfirm} className="btn-primary">
          {mode === 'LOCK' ? 'Fechar ciclo' : 'Reabrir ciclo'}
        </button>
      </>
    }
  >
    <p className="text-fg-secondary">
      {mode === 'LOCK'
        ? 'Após o fechamento, registros desse período não poderão ser editados ou excluídos até que o ciclo seja reaberto. O saldo Klabin do mês, positivo ou negativo, passa para o mês seguinte.'
        : 'As movimentações desse período voltarão a permitir alterações, inclusões e exclusões.'}
    </p>
  </Dialog>
);
