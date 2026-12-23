import React, { useContext, useState } from 'react';
import { CargaRecord, ProdutoRecord, MotoristaRecord } from '../types';
import { formatCurrency, formatNumber, formatDateBR, invoiceLabel } from '../utils/formatters';
import { isDeductedFromBalance } from '../utils/klabinBalance';
import { Edit2, Trash2, Lock, Paperclip } from 'lucide-react';
import { useAttachmentCounts } from '../hooks/useAttachmentCounts';
import { AttachmentHandlersContext } from '../hooks/AttachmentHandlersContext';
import { CargaAttachmentsModal } from './CargaAttachmentsModal';
import { ConfirmModal } from './ConfirmModal';
import { sortByDateDescending } from '../utils/dateSorting';
import { freightCostOrRate } from '../utils/freightUtils';
import { dateSearchFields, invoiceSearchFields, matchesSearch, plateSearchFields } from '../utils/searchText';

interface TableCargasProps {
  records: CargaRecord[];
  searchTerm: string;
  onEdit?: (record: CargaRecord) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  onUpdateRecord: (record: CargaRecord) => void;
  produtos?: ProdutoRecord[];
  lockedMonths?: string[];
  motoristas?: MotoristaRecord[];
  freightRatePerTon?: number;
  /** Histórico (competências encerradas): mostra o título interno da folha. O "Adicionar Carga" fica na faixa da tela Klabin. */
  readOnly?: boolean;
}

export const TableCargas: React.FC<TableCargasProps> = ({
  records,
  searchTerm,
  onEdit,
  onDelete,
  onUpdateRecord,
  lockedMonths = [],
  motoristas = [],
  freightRatePerTon = 15,
  readOnly = false,
}) => {
  // Anexos PDF (locais): carga sem anexo não ganha nada na linha.
  const attachmentCounts = useAttachmentCounts();
  const attachmentHandlers = useContext(AttachmentHandlersContext);
  const [attachmentsOf, setAttachmentsOf] = useState<CargaRecord | null>(null);
  // Carga esperando confirmação para entrar ou sair do saldo; lida da lista para valer o estado atual.
  const [balanceChangeId, setBalanceChangeId] = useState<string | null>(null);
  const balanceChange = records.find((r) => r.id === balanceChangeId);
  const removesFromBalance = Boolean(balanceChange && isDeductedFromBalance(balanceChange));

  const linkedDriver = (r: CargaRecord) => {
    const id = r.driverId || r.motoristaId;
    return id ? motoristas.find((m) => m.id === id) : undefined;
  };

  const filteredRecords = sortByDateDescending(records.filter((r) => {
    // A linha mostra o motorista do cadastro, que pode diferir do texto gravado na carga.
    const driver = linkedDriver(r);
    // O Intl separa "R$" do número com espaço especial; o segundo formato aceita o valor sem pontos.
    const total = formatCurrency(r.totalValue).replace(/\s/g, ' ');
    return matchesSearch(searchTerm, [
      ...dateSearchFields(r.date),
      ...invoiceSearchFields(r.invoiceNumber),
      r.supplier || 'Klabin',
      r.product,
      ...plateSearchFields(r.driverPlate),
      ...plateSearchFields(r.licensePlate),
      driver?.name,
      ...plateSearchFields(driver?.licensePlate),
      total,
      total.replace(/\./g, ''),
      r.notes,
    ]);
  }), (record) => record.date);

  const isLocked = (dateStr?: string) => {
    if (!dateStr || dateStr.length < 7 || !Array.isArray(lockedMonths)) return false;
    return lockedMonths.includes(dateStr.slice(0, 7));
  };

  return (
    <div>
      <div className="sheet overflow-x-auto">
        {readOnly && <h2 className="sheet-heading">Registro de cargas ({filteredRecords.length})</h2>}
        <table className="data-table">
          <thead>
            <tr className="table-head">
              <th>Data</th>
              <th>Fornecedor</th>
              <th>Produto</th>
              <th className="num">Ton</th>
              <th className="num">R$/ton</th>
              <th className="num">Total</th>
              <th>Motorista</th>
              <th className="num">Frete</th>
              <th className="num cell-wrap">Abater saldo</th>
              <th className="center cell-actions">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filteredRecords.length === 0 ? (
              <tr>
                <td colSpan={10} className="cell-empty">
                  {searchTerm.trim() ? 'Nenhuma carga encontrada para esta pesquisa.' : 'Nenhuma carga encontrada.'}
                </td>
              </tr>
            ) : (
              filteredRecords.map((r) => {
                const locked = isLocked(r.date);
                const isDeducted = isDeductedFromBalance(r);
                const hasFreight = r.freightPayable !== 'NO' && (r.freightPayable as any) !== false;
                const name = linkedDriver(r)?.name;
                const rawPlate = r.driverPlate || r.licensePlate;
                // driverPlate guarda "Nome / Placa" (antigos: "Nome - Placa"). Com o nome na
                // 1ª linha, a 2ª mostra só a placa: licensePlate ou o texto sem o nome.
                const plate = name
                  ? r.licensePlate || (rawPlate && [' / ', ' - '].some((sep) => rawPlate.startsWith(name + sep)) ? rawPlate.slice(name.length + 3) : rawPlate)
                  : rawPlate;

                return (
                  <tr key={r.id} className="table-row">
                    <td className="cell-wrap">
                      <div className="flex flex-wrap items-center gap-x-1.5">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          {locked && <Lock className="w-3.5 h-3.5 text-fg-secondary" aria-label="Mês trancado" />}
                          <span className="tabular-nums">{formatDateBR(r.date)}</span>
                        </span>
                        {attachmentCounts[r.id] > 0 &&
                          (attachmentHandlers ? (
                            <button
                              type="button"
                              onClick={() => setAttachmentsOf(r)}
                              className="row-action gap-0.5 text-small"
                              title={`${attachmentCounts[r.id]} anexo${attachmentCounts[r.id] > 1 ? 's' : ''} PDF, clique para ver`}
                              aria-label={`Ver anexos (${attachmentCounts[r.id]})`}
                              data-testid="attachment-indicator"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              {attachmentCounts[r.id]}
                            </button>
                          ) : (
                            <span
                              className="inline-flex items-center gap-0.5 text-small text-fg-secondary"
                              title={`${attachmentCounts[r.id]} anexo${attachmentCounts[r.id] > 1 ? 's' : ''} PDF`}
                              data-testid="attachment-indicator"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              {attachmentCounts[r.id]}
                            </span>
                          ))}
                      </div>
                    </td>
                    <td><span className="cell-truncate cell-truncate-sm" title={r.supplier || 'Klabin'}>{r.supplier || 'Klabin'}</span></td>
                    <td>
                      <span className="cell-clamp-2" title={r.product || undefined}>{r.product || '-'}</span>
                      {r.invoiceNumber && (
                        <span className="cell-sub cell-clamp-2 wrap-anywhere" title={invoiceLabel(r.invoiceNumber)}>{invoiceLabel(r.invoiceNumber)}</span>
                      )}
                    </td>
                    <td className="num">{formatNumber(r.quantityTons, 2)}</td>
                    <td className="num cell-secondary">{formatNumber(r.valuePerTon, 2)}</td>
                    <td className="num">{formatCurrency(r.totalValue)}</td>
                    <td>
                      {name ? (
                        <>
                          <span className="cell-truncate cell-truncate-driver" title={plate ? `${name} / ${plate}` : name}>{name}</span>
                          {plate && <span className="cell-sub">{plate}</span>}
                        </>
                      ) : (
                        <span className="cell-truncate cell-truncate-driver" title={plate || undefined}>{plate || '-'}</span>
                      )}
                    </td>
                    <td className={hasFreight ? 'num' : 'num cell-secondary'}>
                      {hasFreight ? formatCurrency(freightCostOrRate(r.freightCost, Number(r.quantityTons) || 0, freightRatePerTon)) : 'Sem frete'}
                    </td>
                    <td className="num">
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => setBalanceChangeId(r.id)}
                        className="state-toggle"
                        title="Alternar se esta carga é abatida do saldo Klabin"
                      >
                        {!isDeducted && <span className="status-dot-warning" aria-hidden="true" />}
                        {isDeducted ? 'Sim' : 'Não'}
                      </button>
                    </td>
                    <td className="center cell-actions">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => onEdit && onEdit(r)}
                          className="row-action"
                          title="Editar registro"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => onDelete(r.id)}
                          className="row-action"
                          title="Excluir registro"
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

      <ConfirmModal
        isOpen={Boolean(balanceChange)}
        title={removesFromBalance ? 'Deixar de abater esta carga?' : 'Abater esta carga do saldo?'}
        message={balanceChange
          ? `Carga de ${formatDateBR(balanceChange.date)}, ${formatCurrency(balanceChange.totalValue)}. ${
              removesFromBalance
                ? 'Ela deixa de ser abatida e o saldo livre aumenta'
                : 'Ela passa a ser abatida e o saldo livre diminui'
            } ${formatCurrency(balanceChange.totalValue)}.`
          : ''}
        confirmLabel={removesFromBalance ? 'Não abater' : 'Abater do saldo'}
        tone="primary"
        onClose={() => setBalanceChangeId(null)}
        onConfirm={() => {
          if (balanceChange) onUpdateRecord({ ...balanceChange, deductFromBalance: removesFromBalance ? 'NO' : 'YES' });
          setBalanceChangeId(null);
        }}
      />

      {attachmentsOf && attachmentHandlers && (
        <CargaAttachmentsModal
          carga={attachmentsOf}
          locked={isLocked(attachmentsOf.date)}
          handlers={attachmentHandlers}
          onClose={() => setAttachmentsOf(null)}
        />
      )}
    </div>
  );
};
