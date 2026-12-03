import { createPortal } from 'react-dom';
import { formatBRLCurrencyInput, formatCurrency, parseBRLCurrency } from '../../utils/formatters';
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
    | 'vendaQuantity'
    | 'handleVendaQuantityChange'
    | 'vendaUnitPrice'
    | 'setVendaUnitPrice'
    | 'vendaFreightPayable'
    | 'setVendaFreightPayable'
    | 'setVendaFreightCost'
    | 'freightRatePerTon'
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
    vendaQuantity,
    handleVendaQuantityChange,
    vendaUnitPrice,
    setVendaUnitPrice,
    vendaFreightPayable,
    setVendaFreightPayable,
    setVendaFreightCost,
    freightRatePerTon,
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
  return <>{showVendaModal && typeof document !== 'undefined' && createPortal(
        <div className="modal-backdrop">
          <div className="modal max-w-md">
            <h3 className="text-lg font-semibold text-fg mb-5">
              {editingVenda ? 'Editar lançamento de venda' : 'Lançar nova venda'}
            </h3>
            <form onSubmit={handleSaveVendaModal} className="space-y-4">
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
                  value={vendaClientId}
                  onChange={(e) => setVendaClientId(e.target.value)}
                  className="field field-select"
                >
                  {clientes.length === 0 && <option value="">Nenhum cliente cadastrado</option>}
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
                  if (editingVenda && vendaProductId) {
                    const cur = produtos.find((p) => p.id === vendaProductId);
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
                          {p.name} {p.status === 'INACTIVE' ? '(inativo)' : ''} — R$ {p.referencePrice}/{p.unitOfMeasure || 'ton'}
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
                    step="0.1"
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
                  {formatCurrency((parseFloat(vendaQuantity) || 0) * (parseBRLCurrency(vendaUnitPrice) || 0))}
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
                    onChange={(e) => {
                      const val = e.target.value as 'YES' | 'NO';
                      setVendaFreightPayable(val);
                      if (val === 'YES') {
                        const qtyNum = parseFloat(vendaQuantity) || 0;
                        setVendaFreightCost(formatBRLCurrencyInput(qtyNum * freightRatePerTon));
                      }
                    }}
                    className="field field-select w-auto"
                  >
                    <option value="NO">Não (sem frete)</option>
                    <option value="YES">Sim (frete a pagar)</option>
                  </select>
                </div>

                {vendaFreightPayable === 'YES' && (
                  <div className="space-y-3">
                    <div>
                      <label className="field-label">Motorista do Transporte</label>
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
                              value={vendaDriverId}
                              onChange={handleVendaDriverSelectChange}
                              className="field field-select"
                            >
                              <option value="">Selecione um motorista...</option>
                              {displayDrivers.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name} — Placa: {d.licensePlate} {d.status === 'INACTIVE' ? '(inativo)' : ''}
                                </option>
                              ))}
                            </select>
                            {!vendaDriverId && (
                              <input
                                type="text"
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
                      <label className="field-label">Custo Frete a Pagar (R$)</label>
                      <input
                        type="text"
                        inputMode="decimal"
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

              <div className="pt-4 flex items-center justify-end gap-2">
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
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}</>;
}
