import { AlertCircle, RotateCcw } from 'lucide-react';
import { createPortal } from 'react-dom';
import { formatCurrency } from '../../utils/formatters';
import type { useSalesController } from './useSalesController';

type Props = {
  model: Pick<ReturnType<typeof useSalesController>,
    'vendaToRevert'
    | 'setVendaToRevert'
    | 'handleConfirmRevert'
  >;
};

export function RevertSaleModal({ model }: Props) {
  const { vendaToRevert, setVendaToRevert, handleConfirmRevert } = model;
  return <>{vendaToRevert && typeof document !== 'undefined' && createPortal(
        <div className="modal-backdrop">
          <div className="modal max-w-md">
            <div className="flex items-start gap-2 mb-4">
              <div>
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-warning" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-fg">Reverter venda para pendente?</h3>
                <p className="text-fg-secondary">Ela voltará a aparecer na lista de cobranças.</p>
              </div>
            </div>

            <div className="notice flex-col items-stretch gap-1 mb-5">
              <div className="flex justify-between">
                <span>Cliente:</span>
                <span className="font-medium text-fg">{vendaToRevert.clientName}</span>
              </div>
              <div className="flex justify-between">
                <span>Produto:</span>
                <span className="text-fg">{vendaToRevert.product}</span>
              </div>
              <div className="flex justify-between">
                <span>Valor:</span>
                <span className="font-medium text-fg">{formatCurrency(vendaToRevert.totalValue)}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setVendaToRevert(null)}
                className="btn-secondary"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRevert}
                className="btn-primary"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reverter para pendente</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}</>;
}
