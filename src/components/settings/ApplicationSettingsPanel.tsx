import { Check } from 'lucide-react';
import { SettingFeedback, SettingRow } from './SettingRow';
import type { useSettingsController } from './useSettingsController';

type Props = {
  model: Pick<ReturnType<typeof useSettingsController>,
    'activeTab'
    | 'appFeedback'
    | 'companyName'
    | 'detectAppEnvironment'
    | 'checkLocalStorageAvailable'
    | 'handleStartupPreferenceChange'
    | 'startupPreference'
  >;
};

const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

export function ApplicationSettingsPanel({ model }: Props) {
  const {
    activeTab,
    appFeedback,
    companyName,
    detectAppEnvironment,
    checkLocalStorageAvailable,
    handleStartupPreferenceChange,
    startupPreference,
  } = model;
  const startupOption = (value: 'DASHBOARD' | 'LAST_USED', title: string, description: string) => {
    const selected = startupPreference === value;
    return (
      <button
        type="button"
        onClick={() => handleStartupPreferenceChange(value)}
        aria-pressed={selected}
        className="setting-row w-full text-left cursor-pointer hover:bg-[var(--ds-row-hover)]"
      >
        <span className="setting-text">
          <span className="setting-label">{title}</span>
          <span className="setting-desc">{description}</span>
        </span>
        <Check className={`w-4 h-4 shrink-0 text-fg ${selected ? '' : 'invisible'}`} aria-hidden="true" />
      </button>
    );
  };

  return <>{activeTab === 'APLICATIVO' && (
        <div className="space-y-4">
          <SettingFeedback message={appFeedback} />

          <div className="sheet overflow-hidden">
            <h2 className="sheet-heading">Informações do aplicativo</h2>
            <SettingRow label="Nome do sistema">
              <span className="setting-value">{companyName || 'Madeireira Sol Nascente'}</span>
            </SettingRow>
            <SettingRow label="Versão da aplicação">
              <span className="setting-value">v{APP_VERSION}</span>
            </SettingRow>
            <SettingRow label="Ambiente de execução">
              <span className="setting-value">{detectAppEnvironment()}</span>
            </SettingRow>
            <SettingRow label="Armazenamento local">
              <span className="setting-value inline-flex items-center gap-2">
                {!checkLocalStorageAvailable() && <span className="status-dot-warning" aria-hidden="true" />}
                {checkLocalStorageAvailable() ? 'Disponível' : 'Indisponível'}
              </span>
            </SettingRow>

            <h2 className="sheet-heading border-t border-divider-strong">Preferências de inicialização</h2>
            <div className="setting-row">
              <span className="setting-text">
                <span className="setting-label">Ao abrir o aplicativo:</span>
                <span className="setting-desc">Defina qual tela deve ser apresentada ao abrir a aplicação neste dispositivo</span>
              </span>
            </div>
            {startupOption(
              'DASHBOARD',
              'Painel Consolidado (padrão)',
              'Inicia sempre no Dashboard com visão geral dos indicadores operacionais e financeiros.'
            )}
            {startupOption(
              'LAST_USED',
              'Último módulo utilizado',
              'Reabre automaticamente o último módulo visualizado (Klabin, Clientes, Motoristas ou Ajustes).'
            )}
          </div>

          <p className="px-1 text-small text-fg-secondary">
            {companyName || 'Madeireira Sol Nascente'} · Sistema de gestão operacional e controle financeiro · Versão {APP_VERSION} • Madeireira V3
          </p>
        </div>
      )}</>;
}
