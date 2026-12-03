import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ProdutoRecord } from '../types';
import { formatBRLCurrencyInput, formatCurrency, parseBRLCurrency } from '../utils/formatters';
import { Edit2, Trash2, X } from 'lucide-react';
import { TopBarSlot } from './shell/TopBar';

interface TableProdutosProps {
  records: ProdutoRecord[];
  searchTerm: string;
  onAddRecord: (prodData: Partial<ProdutoRecord>) => void;
  onUpdateRecord: (prod: ProdutoRecord) => void;
  onDeleteRecord: (prodId: string) => void;
  onSearchChange?: (term: string) => void;
}

export const TableProdutos: React.FC<TableProdutosProps> = ({
  records,
  searchTerm,
  onAddRecord,
  onUpdateRecord,
  onDeleteRecord,
  onSearchChange,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [editingProd, setEditingProd] = useState<ProdutoRecord | null>(null);
  const [prodName, setProdName] = useState('');
  const [unitOfMeasure, setUnitOfMeasure] = useState('ton');
  const [refPrice, setRefPrice] = useState('250');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const filtered = records.filter((r) => {
    if (!searchTerm) return true;
    return r.name.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const openModal = (prod?: ProdutoRecord) => {
    if (prod) {
      setEditingProd(prod);
      setProdName(prod.name);
      setUnitOfMeasure(prod.unitOfMeasure || 'ton');
      setRefPrice(formatBRLCurrencyInput(prod.referencePrice));
      setStatus(prod.status || 'ACTIVE');
    } else {
      setEditingProd(null);
      setProdName('');
      setUnitOfMeasure('ton');
      setRefPrice('250');
      setStatus('ACTIVE');
    }
    setShowModal(true);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) return;

    const parsedPrice = parseBRLCurrency(refPrice) || 0;

    if (editingProd) {
      onUpdateRecord({
        ...editingProd,
        name: prodName.trim(),
        unitOfMeasure: unitOfMeasure.trim() || 'ton',
        referencePrice: parsedPrice,
        status,
      });
    } else {
      onAddRecord({
        name: prodName.trim(),
        unitOfMeasure: unitOfMeasure.trim() || 'ton',
        referencePrice: parsedPrice,
        status,
      });
    }
    setShowModal(false);
  };

  const modalContent = showModal && typeof document !== 'undefined' ? (
    createPortal(
      <div className="modal-backdrop">
        <div className="modal max-w-md">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-lg font-semibold text-fg">
              {editingProd ? 'Editar Produto' : 'Novo Produto'}
            </h3>
            <button
              onClick={() => setShowModal(false)}
              className="row-action"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSaveModal} className="space-y-4">
            <div>
              <label className="field-label">Nome do Produto *</label>
              <input
                type="text"
                required
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder="Ex: Eucalipto Tora"
                className="field"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">Unidade de Medida *</label>
                <input
                  type="text"
                  required
                  value={unitOfMeasure}
                  onChange={(e) => setUnitOfMeasure(e.target.value)}
                  placeholder="Ex: ton, st, m³"
                  className="field"
                />
              </div>

              <div>
                <label className="field-label">Preço de Referência (R$) *</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={refPrice}
                  onChange={(e) => setRefPrice(e.target.value)}
                  className="field"
                />
              </div>
            </div>

            <div>
              <label className="field-label">Status do Produto *</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                className="field field-select"
              >
                <option value="ACTIVE">Ativo</option>
                <option value="INACTIVE">Inativo</option>
              </select>
            </div>

            <div className="pt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="btn-secondary"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn-primary"
              >
                Salvar Produto
              </button>
            </div>
          </form>
        </div>
      </div>,
      document.body
    )
  ) : null;

  return (
    <div>
      <TopBarSlot side="end">
        <input
          type="search"
          className="search capsule-search floating-surface"
          placeholder="Buscar"
          aria-label="Buscar"
          value={searchTerm}
          onChange={(e) => onSearchChange?.(e.target.value)}
        />
        <button type="button" onClick={() => openModal()} className="capsule capsule-primary">
          Novo Produto
        </button>
      </TopBarSlot>

      <div className="sheet overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr className="table-head">
              <th>Produto</th>
              <th>Unidade</th>
              <th className="num">Preço de referência</th>
              <th>Status</th>
              <th className="center">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="cell-empty">
                  Nenhum produto cadastrado.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const isInactive = r.status === 'INACTIVE';
                return (
                  <tr key={r.id} className={`table-row${isInactive ? ' text-fg-secondary' : ''}`}>
                    <td>{r.name}</td>
                    <td className="cell-secondary">{r.unitOfMeasure}</td>
                    <td className="num">{formatCurrency(r.referencePrice)}</td>
                    <td>{isInactive ? 'Inativo' : 'Ativo'}</td>
                    <td className="center">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => openModal(r)} className="row-action" title="Editar produto">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => onDeleteRecord(r.id)} className="row-action" title="Excluir produto">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {modalContent}
    </div>
  );
};
