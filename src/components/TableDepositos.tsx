import React from 'react';
import { DepositoKlabinRecord } from '../types';
import { formatCurrency, formatDateBR } from '../utils/formatters';
import { sumDepositos } from '../utils/klabinBalance';
import { Edit2, Trash2, Lock } from 'lucide-react';
import { sortByDateDescending } from '../utils/dateSorting';
import { dateSearchFields, matchesSearch } from '../utils/searchText';

interface TableDepositosProps {
  records: DepositoKlabinRecord[];
  searchTerm: string;
  onEdit: (record: DepositoKlabinRecord) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  lockedMonths?: string[];
  /** Histórico (competências encerradas): mostra o título interno e o total. O "Novo Depósito" fica na faixa da tela Klabin. */
  readOnly?: boolean;
}

export const TableDepositos: React.FC<TableDepositosProps> = ({
  records,
  searchTerm,
  onEdit,
  onDelete,
  lockedMonths = [],
  readOnly = false,
}) => {
  const filtered = sortByDateDescending(records.filter((r) => {
    // O Intl separa "R$" do número com espaço especial; o segundo formato aceita o valor sem pontos.
    const value = formatCurrency(r.value).replace(/\s/g, ' ');
    return matchesSearch(searchTerm, [...dateSearchFields(r.date), value, value.replace(/\./g, ''), r.notes]);
  }), (record) => record.date);

  const totalDeposits = sumDepositos(filtered);

  const isLocked = (dateStr?: string) => {
    if (!dateStr || dateStr.length < 7 || !Array.isArray(lockedMonths)) return false;
    return lockedMonths.includes(dateStr.slice(0, 7));
  };

  return (
    <div className="sheet overflow-x-auto">
      {readOnly && (
        <h2 className="sheet-heading">
          <span>Depósitos Klabin ({filtered.length})</span>
          <span className="font-normal text-fg-secondary">
            Total de depósitos e adiantamentos recebidos{' '}
            <span className="font-semibold text-fg tabular-nums">{formatCurrency(totalDeposits)}</span>
          </span>
        </h2>
      )}
      <table className="data-table">
        <thead>
          <tr className="table-head">
            <th>Data</th>
            <th className="num">Valor do depósito</th>
            <th>Observações / comprovante</th>
            <th className="center cell-actions">Ações</th>
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 ? (
            <tr>
              <td colSpan={4} className="cell-empty">
                {searchTerm.trim() ? 'Nenhum depósito encontrado para esta pesquisa.' : 'Nenhum depósito cadastrado.'}
              </td>
            </tr>
          ) : (
            filtered.map((r) => {
              const locked = isLocked(r.date);
              return (
                <tr key={r.id} className="table-row">
                  <td>
                    <div className="flex items-center gap-1.5">
                      {locked && <Lock className="w-3.5 h-3.5 text-fg-secondary" aria-label="Mês trancado" />}
                      <span className="tabular-nums">{formatDateBR(r.date)}</span>
                    </div>
                  </td>
                  <td className="num">{formatCurrency(r.value)}</td>
                  <td className={r.notes ? 'cell-fill' : 'cell-fill cell-secondary'}>
                    <span className="cell-clamp-2" title={r.notes || undefined}>{r.notes || 'Sem observações'}</span>
                  </td>
                  <td className="center cell-actions">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => onEdit(r)}
                        className="row-action"
                        title="Editar depósito"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => onDelete(r.id)}
                        className="row-action"
                        title="Excluir depósito"
                      >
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
  );
};
