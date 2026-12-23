import { Dialog } from '../shell/Dialog';
import { ConfirmModal } from '../ConfirmModal';
import { formatBRL, formatCurrency } from '../../utils/formatters';
import type { useSalesController } from './useSalesController';

type Props = {
  model: Pick<ReturnType<typeof useSalesController>,
    'showVendaModal'
    | 'editingVenda'
    | 'handleSaveVendaModal'
    | 'vendaDate'
    | 'setVendaDate'
    | 'vendaClientId'
    | 'setVendaClientId'
    | 'clientes'
    | 'produtos'
    | 'vendaProductId'
    | 'handleVendaProductSelectChange'
    | 'originalProductId'
    | 'vendaTotal'
    | 'vendaQuantity'
    | 'handleVendaQuantityChange'
    | 'vendaUnitPrice'
    | 'setVendaUnitPrice'
    | 'vendaFreightPayable'
    | 'setVendaFreightPayable'
    | 'setVendaFreightCost'
    | 'vendaFreightPaid'
    | 'vendaDriverLocked'
    | 'vendaSaveWarning'
    | 'setVendaSaveWarning'
    | 'handleConfirmVendaWarning'
    | 'motoristas'
    | 'vendaDriverId'
    | 'vendaDriverPlate'
    | 'setVendaDriverPlate'
    | 'handleVendaDriverSelectChange'
    | 'vendaFreightCost'
    | 'vendaNotes'
    | 'setVendaNotes'
    | 'setShowVendaModal'
  >;
};

export function SaleModal({ model }: Props) {
  const {
    showVendaModal,
    editingVenda,
    handleSaveVendaModal,
    vendaDate,
    setVendaDate,
    vendaClientId,
    setVendaClientId,
    clientes,
    produtos,
    vendaProductId,
    handleVendaProductSelectChange,
    originalProductId,
    vendaTotal,
    vendaQuantity,
    handleVendaQuantityChange,
    vendaUnitPrice,
    setVendaUnitPrice,
    vendaFreightPayable,
    setVendaFreightPayable,
    setVendaFreightCost,
    vendaFreightPaid,
    vendaDriverLocked,
    vendaSaveWarning,
    setVendaSaveWarning,
    handleConfirmVendaWarning,
    motoristas,
    vendaDriverId,
    vendaDriverPlate,
    setVendaDriverPlate,
    handleVendaDriverSelectChange,
    vendaFreightCost,
    vendaNotes,
    setVendaNotes,
    setShowVendaModal,
  } = model;
  if (!showVendaModal) return null;
  return (
    <>
    <Dialog
      title={editingVenda ? 'Editar lançamento de venda' : 'Lançar nova venda'}
      onCancel={() => setShowVendaModal(false)}
      onSubmit={handleSaveVendaModal}
      bodyClassName="space-y-4"
      footer={
        <>
          <button
            type="button"
            onClick={() => setShowVendaModal(false)}
            className="btn-secondary"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="btn-primary"
          >
            Salvar Venda
          </button>
        </>
      }
    >
      <div>
        <label className="field-label">Data da Venda *</label>
        <input
          type="date"
          required
          value={vendaDate}
          onChange={(e) => setVendaDate(e.target.value)}
          className="field field-date"
        />
      </div>

      <div>
        <label className="field-label">Cliente *</label>
        <select
          required={!editingVenda && clientes.length > 0}
          value={vendaClientId}
          onChange={(e) => setVendaClientId(e.target.value)}
          className="field field-select"
        >
          {editingVenda && !clientes.some((c) => c.id === vendaClientId) && (
            <option value={vendaClientId}>{editingVenda.clientName} (sem cadastro)</option>
          )}
          {!editingVenda && clientes.length === 0 && <option value="">Nenhum cliente cadastrado</option>}
          {!editingVenda && clientes.length > 0 && !vendaClientId && <option value="">Selecione um cliente...</option>}
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="field-label">Produto Vendido *</label>
        {(() => {
          const activeVendaProducts = produtos.filter((p) => p.status === 'ACTIVE' || !p.status);
          const displayVendaProducts = [...activeVendaProducts];
          if (editingVenda) {
            const cur = produtos.find((p) => p.id === originalProductId);
            if (cur && cur.status === 'INACTIVE' && !displayVendaProducts.some((p) => p.id === cur.id)) {
              displayVendaProducts.push(cur);
            }
          }

          if (displayVendaProducts.length === 0) {
            return (
              <div className="notice notice-warning">
                Nenhum produto ativo cadastrado no catálogo.
              </div>
            );
          }

          return (
            <select
              required
              value={vendaProductId}
              onChange={handleVendaProductSelectChange}
              className="field field-select"
            >
              {!vendaProductId && <option value="">Selecione um produto...</option>}
              {displayVendaProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name.trim()}{p.status === 'INACTIVE' ? ' (inativo)' : ''}, {formatBRL(p.referencePrice)}/{p.unitOfMeasure || 'ton'}
                </option>
              ))}
            </select>
          );
        })()}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="field-label">Quantidade *</label>
          <input
            type="number"
            step="any"
            required
            value={vendaQuantity}
            onChange={(e) => handleVendaQuantityChange(e.target.value)}
            className="field"
          />
        </div>

        <div>
          <label className="field-label">Preço Unitário (R$) *</label>
          <input
            type="text"
            inputMode="decimal"
            required
            value={vendaUnitPrice}
            onChange={(e) => setVendaUnitPrice(e.target.value)}
            className="field"
          />
        </div>
      </div>

      {/* Total Calculated Preview */}
      <div className="notice justify-between">
        <span>Total da Venda (Qtd × Preço):</span>
        <span className="font-semibold text-fg">
          {formatCurrency(vendaTotal)}
        </span>
      </div>

      {/* Frete Configuration */}
      <div className="space-y-3 pt-4 border-t border-divider">
        <div className="flex items-center justify-between gap-3">
          <label className="field-label mb-0">
            Frete desta Venda
          </label>
          <select
            value={vendaFreightPayable}
            onChange={(e) => setVendaFreightPayable(e.target.value as 'YES' | 'NO')}
            className="field field-select w-auto"
          >
            <option value="NO">Não (sem frete)</option>
            <option value="YES">Sim (frete a pagar)</option>
          </select>
        </div>

        {vendaFreightPayable === 'YES' && (
          <div className="space-y-3">
            {vendaFreightPaid && (
              <div className="notice notice-warning">
                Este frete já foi pago. Reverta o pagamento em Motoristas para trocar o motorista ou o valor.
              </div>
            )}
            <div>
              <label className="field-label">Motorista do Transporte *</label>
              {(() => {
                const activeDrivers = motoristas.filter((m) => m.status === 'ACTIVE' || !m.status);
                const displayDrivers = [...activeDrivers];
                if (editingVenda && vendaDriverId) {
                  const cur = motoristas.find((m) => m.id === vendaDriverId);
                  if (cur && cur.status === 'INACTIVE' && !displayDrivers.some((p) => p.id === cur.id)) {
                    displayDrivers.push(cur);
                  }
                }

                if (displayDrivers.length === 0) {
                  return (
                    <input
                      type="text"
                      required
                      disabled={vendaDriverLocked}
                      value={vendaDriverPlate}
                      onChange={(e) => setVendaDriverPlate(e.target.value)}
                      placeholder="Ex: João Silva / ABC-1234"
                      className="field"
                    />
                  );
                }

                return (
                  <div className="space-y-2">
                    <select
                      disabled={vendaDriverLocked}
                      value={vendaDriverId}
                      onChange={handleVendaDriverSelectChange}
                      className="field field-select"
                    >
                      <option value="">Selecione um motorista...</option>
                      {vendaDriverId && !displayDrivers.some((d) => d.id === vendaDriverId) && (
                        <option value={vendaDriverId}>{vendaDriverPlate} (sem cadastro)</option>
                      )}
                      {displayDrivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}, placa: {d.licensePlate} {d.status === 'INACTIVE' ? '(inativo)' : ''}
                        </option>
                      ))}
                    </select>
                    {!vendaDriverId && (
                      <input
                        type="text"
                        required
                        disabled={vendaDriverLocked}
                        value={vendaDriverPlate}
                        onChange={(e) => setVendaDriverPlate(e.target.value)}
                        placeholder="Ou digite Motorista / Placa avulsa..."
                        className="field"
                      />
                    )}
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="field-label">Custo Frete a Pagar (R$) *</label>
              <input
                type="text"
                inputMode="decimal"
                required
                disabled={vendaFreightPaid}
                value={vendaFreightCost}
                onChange={(e) => setVendaFreightCost(e.target.value)}
                className="field"
              />
            </div>
          </div>
        )}
      </div>

      <div>
        <label className="field-label">Observações</label>
        <textarea
          rows={2}
          value={vendaNotes}
          onChange={(e) => setVendaNotes(e.target.value)}
          placeholder="Observações do pedido"
          className="field"
        />
      </div>
    </Dialog>
    <ConfirmModal
      isOpen={vendaSaveWarning !== null}
      title="Confira antes de salvar"
      message={vendaSaveWarning || ''}
      confirmLabel="Salvar mesmo assim"
      tone="primary"
      onClose={() => setVendaSaveWarning(null)}
      onConfirm={handleConfirmVendaWarning}
    />
    </>
  );
}
