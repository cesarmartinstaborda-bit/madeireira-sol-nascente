import React, { useState } from 'react';
import { ProdutoRecord } from '../types';
import { formatBRLCurrencyInput, formatCurrency, parseBRLCurrency } from '../utils/formatters';
import { matchesSearch } from '../utils/searchText';
import { Edit2, Trash2 } from 'lucide-react';
import { TopBarSlot } from './shell/TopBar';
import { Dialog } from './shell/Dialog';

interface TableProdutosProps {
  records: ProdutoRecord[];
  searchTerm: string;
  /** `false` = recusado: o formulário continua aberto. */
  onAddRecord: (prodData: Partial<ProdutoRecord>) => boolean | void;
  onUpdateRecord: (prod: ProdutoRecord) => boolean | void;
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
  const [refPrice, setRefPrice] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const filtered = records.filter((r) => matchesSearch(searchTerm, [r.name]));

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
      setRefPrice('');
      setStatus('ACTIVE');
    }
    setShowModal(true);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) {
      alert('Informe o nome do produto.');
      return;
    }

    const parsedPrice = parseBRLCurrency(refPrice);
    if (!(parsedPrice > 0)) {
      alert('Informe um preço de referência maior que zero.');
      return;
    }

    let saved: boolean | void;
    if (editingProd) {
      saved = onUpdateRecord({
        ...editingProd,
        name: prodName.trim(),
        unitOfMeasure: unitOfMeasure.trim() || 'ton',
        referencePrice: parsedPrice,
        status,
      });
    } else {
      saved = onAddRecord({
        name: prodName.trim(),
        unitOfMeasure: unitOfMeasure.trim() || 'ton',
        referencePrice: parsedPrice,
        status,
      });
    }
    if (saved !== false) setShowModal(false);
  };

  const modalContent = showModal ? (
    <Dialog
      title={editingProd ? 'Editar produto' : 'Novo produto'}
      onCancel={() => setShowModal(false)}
      closeButton
      onSubmit={handleSaveModal}
      bodyClassName="space-y-4"
      footer={
        <>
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
        </>
      }
    >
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
            placeholder="0,00"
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
    </Dialog>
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
              <th className="center cell-actions">Ações</th>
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
                    <td><span className="cell-clamp-2 cell-clamp-wide" title={r.name}>{r.name}</span></td>
                    <td className="cell-secondary">{r.unitOfMeasure}</td>
                    <td className="num">{formatCurrency(r.referencePrice)}</td>
                    <td>{isInactive ? 'Inativo' : 'Ativo'}</td>
                    <td className="center cell-actions">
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
