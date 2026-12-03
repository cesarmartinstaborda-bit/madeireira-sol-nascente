import { Lock, Unlock } from 'lucide-react';
import { SettingFeedback, SettingRow } from './SettingRow';
import { formatMonthYearBR, MONTH_NAMES_BR } from '../../utils/formatters';
import type { useSettingsController } from './useSettingsController';

type Props = {
  model: Pick<ReturnType<typeof useSettingsController>,
    'activeTab'
    | 'isSelectedCycleLocked'
    | 'selectedCycleMonth'
    | 'setSelectedCycleMonth'
    | 'selectedCycleYear'
    | 'setSelectedCycleYear'
    | 'availableYears'
    | 'setConfirmModal'
    | 'selectedCycleKey'
    | 'lockedMonths'
    | 'cycleFeedback'
    | 'confirmModal'
    | 'handleConfirmCycleAction'
  >;
};

export function CyclesSettingsPanel({ model }: Props) {
  const {
    activeTab,
    isSelectedCycleLocked,
    selectedCycleMonth,
    setSelectedCycleMonth,
    selectedCycleYear,
    setSelectedCycleYear,
    availableYears,
    setConfirmModal,
    selectedCycleKey,
    lockedMonths,
    cycleFeedback,
    confirmModal,
    handleConfirmCycleAction,
  } = model;
  return <>{activeTab === 'CICLOS' && (
        <div className="space-y-6">
          <div className="sheet overflow-hidden">
            <h2 className="sheet-heading">Fechamento de ciclo</h2>
            <SettingRow label="Selecionar período" description="Escolha o mês e ano para consultar o estado ou alterar o fechamento">
              <span className="inline-flex items-center gap-1.5 shrink-0">
                {isSelectedCycleLocked ? (
                  <Lock className="w-3.5 h-3.5 text-fg-secondary" aria-hidden="true" />
                ) : (
                  <Unlock className="w-3.5 h-3.5 text-fg-secondary" aria-hidden="true" />
                )}
                {isSelectedCycleLocked ? 'Fechado' : 'Aberto'}
              </span>
            </SettingRow>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end px-4 pb-4">
              <div>
                <label htmlFor="cycle-month" className="field-label">Mês</label>
                <select
                  id="cycle-month"
                  value={selectedCycleMonth}
                  onChange={(e) => setSelectedCycleMonth(e.target.value)}
                  className="field field-select"
                >
                  {MONTH_NAMES_BR.map((name, idx) => {
                    const monthVal = String(idx + 1).padStart(2, '0');
                    return (
                      <option key={monthVal} value={monthVal}>
                        {name}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label htmlFor="cycle-year" className="field-label">Ano</label>
                <select
                  id="cycle-year"
                  value={selectedCycleYear}
                  onChange={(e) => setSelectedCycleYear(e.target.value)}
                  className="field field-select"
                >
                  {availableYears.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                {isSelectedCycleLocked ? (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmModal({
                        isOpen: true,
                        mode: 'UNLOCK',
                        monthKey: selectedCycleKey,
                      })
                    }
                    className="btn-secondary w-full justify-center"
                  >
                    Reabrir ciclo
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmModal({
                        isOpen: true,
                        mode: 'LOCK',
                        monthKey: selectedCycleKey,
                      })
                    }
                    className="btn-primary w-full justify-center"
                  >
                    Fechar ciclo
                  </button>
                )}
              </div>
            </div>

            <h2 className="sheet-heading border-t border-divider-strong">Períodos fechados ({lockedMonths.length})</h2>
            {lockedMonths.length === 0 ? (
              <p className="px-4 py-6 text-center text-fg-secondary">
                Nenhum ciclo fechado no momento. Todos os períodos estão abertos para lançamento.
              </p>
            ) : (
              <div className="divide-y divide-divider max-h-72 overflow-y-auto">
                {lockedMonths
                  .slice()
                  .sort((a, b) => b.localeCompare(a))
                  .map((mKey) => (
                    <div key={mKey} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Lock className="w-3.5 h-3.5 text-fg-secondary shrink-0" aria-hidden="true" />
                        <span className="truncate">{formatMonthYearBR(mKey)}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmModal({
                            isOpen: true,
                            mode: 'UNLOCK',
                            monthKey: mKey,
                          })
                        }
                        className="text-action shrink-0"
                      >
                        Reabrir
                      </button>
                    </div>
                  ))}
              </div>
            )}

            <div className="p-4 border-t border-divider-strong space-y-3">
              <div className="notice flex-col gap-1">
                <p className="text-fg">O que acontece ao fechar um ciclo mensal?</p>
                <p className="text-small">
                  O fechamento bloqueia a criação, edição e exclusão de Cargas, Depósitos Klabin, Vendas e quitação de Fretes pertencentes àquele mês. Cadastros de Clientes, Produtos e Motoristas continuam disponíveis. O estado de fechamento é sincronizado para todos os dispositivos.
                </p>
              </div>
              <SettingFeedback message={cycleFeedback} />
            </div>
          </div>

          {confirmModal && confirmModal.isOpen && (
            <div className="modal-backdrop">
              <div role="dialog" aria-label={confirmModal.mode === 'LOCK' ? 'Fechar ciclo' : 'Reabrir ciclo'} className="modal max-w-md">
                <h3 className="flex items-center gap-2 text-lg font-semibold text-fg mb-3">
                  {confirmModal.mode === 'LOCK' ? (
                    <Lock className="w-4 h-4 text-fg-secondary" aria-hidden="true" />
                  ) : (
                    <Unlock className="w-4 h-4 text-fg-secondary" aria-hidden="true" />
                  )}
                  {confirmModal.mode === 'LOCK'
                    ? `Fechar ${formatMonthYearBR(confirmModal.monthKey)}?`
                    : `Reabrir ${formatMonthYearBR(confirmModal.monthKey)}?`}
                </h3>

                <p className="text-fg-secondary mb-5">
                  {confirmModal.mode === 'LOCK'
                    ? 'Após o fechamento, registros desse período não poderão ser editados ou excluídos até que o ciclo seja reaberto.'
                    : 'As movimentações desse período voltarão a permitir alterações, inclusões e exclusões.'}
                </p>

                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setConfirmModal(null)} className="btn-secondary">
                    Cancelar
                  </button>
                  <button type="button" onClick={handleConfirmCycleAction} className="btn-primary">
                    {confirmModal.mode === 'LOCK' ? 'Fechar ciclo' : 'Reabrir ciclo'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}</>;
}
