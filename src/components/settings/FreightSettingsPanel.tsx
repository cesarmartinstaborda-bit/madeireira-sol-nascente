import { SettingFeedback, SettingRow, Switch } from './SettingRow';
import { formatBRL } from '../../utils/formatters';
import type { useSettingsController } from './useSettingsController';

type Props = {
  model: Pick<ReturnType<typeof useSettingsController>,
    'activeTab'
    | 'localFreightRate'
    | 'savedFreightRate'
    | 'activeDriversCount'
    | 'inactiveDriversCount'
    | 'handleSaveFreight'
    | 'setLocalFreightRate'
    | 'defaultSaleFreightPayable'
    | 'setDefaultSaleFreightPayable'
    | 'freightFeedback'
    | 'freightError'
  >;
};

export function FreightSettingsPanel({ model }: Props) {
  const {
    activeTab,
    localFreightRate,
    savedFreightRate,
    activeDriversCount,
    inactiveDriversCount,
    handleSaveFreight,
    setLocalFreightRate,
    defaultSaleFreightPayable,
    setDefaultSaleFreightPayable,
    freightFeedback,
    freightError,
  } = model;
  return <>{activeTab === 'FRETES' && (
        <form onSubmit={handleSaveFreight} className="sheet overflow-hidden">
          <h2 className="sheet-heading">Configurações e tarifas de frete</h2>
          <SettingRow label="Tarifa atual">
            <span className="setting-value">
              {formatBRL(savedFreightRate)}
              <span className="text-fg-secondary"> / ton</span>
            </span>
          </SettingRow>
          <SettingRow label="Motoristas ativos">
            <span className="setting-value">{activeDriversCount}</span>
          </SettingRow>
          <SettingRow label="Motoristas inativos">
            <span className="setting-value">{inactiveDriversCount}</span>
          </SettingRow>
          <SettingRow
            label="Valor padrão do frete por tonelada (R$)"
            htmlFor="freight-rate"
            description="Utilizado para o cálculo automático do custo de frete (Quantidade em Toneladas × Tarifa) ao selecionar frete a pagar em novos registros."
          >
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-fg-secondary">R$</span>
              <input
                id="freight-rate"
                type="text"
                inputMode="decimal"
                required
                value={localFreightRate}
                onChange={(e) => setLocalFreightRate(e.target.value)}
                placeholder="15,00"
                className="field w-32"
              />
            </div>
          </SettingRow>

          <h2 className="sheet-heading border-t border-divider-strong">Preferências para novos lançamentos</h2>
          <SettingRow
            label="Frete a pagar por padrão em novas vendas"
            htmlFor="toggle-sale-freight"
            description={'Quando ativo, o campo "Frete desta Venda" iniciará marcado como "Sim (frete a pagar)" ao abrir o formulário "Lançar nova venda".'}
          >
            <Switch id="toggle-sale-freight" checked={defaultSaleFreightPayable} onChange={setDefaultSaleFreightPayable} />
          </SettingRow>

          <div className="px-4 pb-4">
            <div className="notice flex-col gap-1">
              <p className="text-fg">Esta opção define apenas o estado inicial ao cadastrar novos registros.</p>
              <p className="text-small">
                Registros e fretes já lançados continuam com os valores salvos. A gestão operacional e a quitação de fretes continuam disponíveis em Gestão de Motoristas → Pendentes.
              </p>
            </div>
          </div>

          <div className="setting-footer">
            <SettingFeedback message={freightError || freightFeedback} error={Boolean(freightError)} />
            <button type="submit" className="btn-primary">
              Salvar alterações
            </button>
          </div>
        </form>
      )}</>;
}
