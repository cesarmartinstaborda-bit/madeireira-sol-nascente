import React from 'react';
import { TopBarSlot } from './shell/TopBar';
import { ScreenHeader } from './shell/ScreenHeader';
import { KlabinDatabase } from '../types';
import { GoogleDriveExplorer } from './GoogleDriveExplorer';
import { GOOGLE_DRIVE_UI_VISIBLE } from '../config/hiddenFeatures';
import { ApplicationSettingsPanel } from './settings/ApplicationSettingsPanel';
import { BackupSettingsPanel } from './settings/BackupSettingsPanel';
import { CompanySettingsPanel } from './settings/CompanySettingsPanel';
import { CyclesSettingsPanel } from './settings/CyclesSettingsPanel';
import { FreightSettingsPanel } from './settings/FreightSettingsPanel';
import { KlabinSettingsPanel } from './settings/KlabinSettingsPanel';
import { RestoreBackupModal } from './settings/RestoreBackupModal';
import { useSettingsController, type ConfiguracoesAjustesProps } from './settings/useSettingsController';
export { checkLocalStorageAvailable, detectAppEnvironment } from './settings/useSettingsController';
export type { SettingsSubTab } from './settings/useSettingsController';

export const ConfiguracoesAjustes: React.FC<ConfiguracoesAjustesProps> = (props) => {
  const model = useSettingsController(props);
  const { tabs, activeTab, setActiveTab, database, onRestoreBackup, setBackupFeedback } = model;
  return (<div className="space-y-6">
      <TopBarSlot side="start">
        <div className="segmented floating-surface">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`segmented-item${activeTab === tab.id ? ' segmented-item-active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </TopBarSlot>

      <ScreenHeader title="Configurações e Ajustes" />

      {/* ================= TAB 1: EMPRESA ================= */}
      <CompanySettingsPanel model={model} />

      {/* ================= TAB 2: KLABIN ================= */}
      <KlabinSettingsPanel model={model} />

      {/* ================= TAB 3: FRETES ================= */}
      <FreightSettingsPanel model={model} />

      {/* ================= TAB 4: CICLOS ================= */}
      <CyclesSettingsPanel model={model} />

      {/* ================= TAB 5: DADOS & BACKUP ================= */}
      <BackupSettingsPanel model={model} />

      {/* ================= TAB: GOOGLE DRIVE ================= */}
      {/* OCULTO-GOOGLE-DRIVE: explorador do Drive não é renderizado. */}
      {GOOGLE_DRIVE_UI_VISIBLE && activeTab === 'GOOGLE_DRIVE' && (
        <GoogleDriveExplorer
          database={database || ({} as KlabinDatabase)}
          onRestoreDatabase={(restoredDb) => {
            if (onRestoreBackup) {
              onRestoreBackup(restoredDb, {
                filename: 'Google Drive Cloud Backup',
              });
            }
          }}
          onShowToast={(msg) => {
            setBackupFeedback({ type: 'success', message: msg });
            setTimeout(() => setBackupFeedback(null), 4500);
          }}
        />
      )}

      {/* ================= TAB 6: APLICATIVO ================= */}
      <ApplicationSettingsPanel model={model} />

      {/* RESTORE CONFIRMATION MODAL */}
      <RestoreBackupModal model={model} />
    </div>);
};
