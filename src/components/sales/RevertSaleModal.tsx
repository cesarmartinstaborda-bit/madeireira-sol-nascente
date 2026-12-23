import { AlertCircle, RotateCcw } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';
import { clientDisplayName } from '../../utils/sales/clientDisplayName';
import { Dialog } from '../shell/Dialog';
import type { useSalesController } from './useSalesController';

type Props = {
  model: Pick<ReturnType<typeof useSalesController>,
    'vendaToRevert'
    | 'clientes'
    | 'setVendaToRevert'
    | 'handleConfirmRevert'
  >;
};

export function RevertSaleModal({ model }: Props) {
  const { vendaToRevert, clientes, setVendaToRevert, handleConfirmRevert } = model;
  if (!vendaToRevert) return null;
  return (
    <Dialog
      title="Reverter venda para pendente?"
      description="Ela voltará a aparecer na lista de cobranças."
      icon={<AlertCircle className="w-5 h-5 shrink-0 mt-1 text-warning" />}
      onCancel={() => setVendaToRevert(null)}
      footer={
        <>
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
        </>
      }
    >
      <div className="notice flex-col items-stretch gap-1">
        <div className="flex justify-between">
          <span>Cliente:</span>
          <span className="font-medium text-fg">{clientDisplayName(vendaToRevert, clientes)}</span>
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
    </Dialog>
  );
}
