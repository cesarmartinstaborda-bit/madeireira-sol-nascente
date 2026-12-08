import { SettingFeedback, SettingRow, Switch } from './SettingRow';
import { formatBRL } from '../../utils/formatters';
import { amountToneClass } from '../../utils/amountColor';
import type { useSettingsController } from './useSettingsController';

type Props = {
  model: Pick<ReturnType<typeof useSettingsController>,
    'activeTab'
    | 'klabinBalance'
    | 'handleSaveKlabin'
    | 'defaultDeductFromBalance'
    | 'setDefaultDeductFromBalance'
    | 'klabinFeedback'
  >;
};

export function KlabinSettingsPanel({ model }: Props) {
  const {
    activeTab,
    klabinBalance,
    handleSaveKlabin,
    defaultDeductFromBalance,
    setDefaultDeductFromBalance,
    klabinFeedback,
  } = model;
  return <>{activeTab === 'KLABIN' && (
        <form onSubmit={handleSaveKlabin} className="sheet overflow-hidden">
          <h2 className="sheet-heading">Saldo Klabin</h2>
          <SettingRow
            label="Saldo livre"
            description="Calculado automaticamente a partir dos depósitos e das cargas abatidas."
          >
            <span className={`setting-value ${amountToneClass(klabinBalance, 'saldo')}`}>{formatBRL(klabinBalance)}</span>
          </SettingRow>

          <h2 className="sheet-heading border-t border-divider-strong">Preferências para novas cargas</h2>
          <SettingRow
            label="Abater novas cargas do saldo Klabin por padrão"
            htmlFor="toggle-deduct-balance"
            description={'Quando ativo, o campo "Abater do Saldo Klabin?" iniciará marcado como "SIM (Diminui o Saldo Klabin)" ao abrir o formulário "Nova carga de madeira".'}
          >
            <Switch id="toggle-deduct-balance" checked={defaultDeductFromBalance} onChange={setDefaultDeductFromBalance} />
          </SettingRow>

          <div className="px-4 pb-4">
            <div className="notice flex-col gap-1">
              <p className="text-fg">Esta opção define apenas o estado inicial de novas cargas.</p>
              <p className="text-small">
                Cargas já cadastradas não são alteradas. Ao editar uma carga existente, o valor salvo naquela carga será sempre preservado.
              </p>
            </div>
          </div>

          <div className="setting-footer">
            <SettingFeedback message={klabinFeedback} />
            <button type="submit" className="btn-primary">
              Salvar alterações
            </button>
          </div>
        </form>
      )}</>;
}
