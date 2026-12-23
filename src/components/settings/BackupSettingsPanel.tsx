import { SettingFeedback, SettingRow } from './SettingRow';
import { formatDateTimeBR } from '../../utils/formatters';
import { downloadBackupEntry } from '../../utils/storage';
import { inspectAutoBackupEntry } from '../../utils/backup/backupFile';
import type { useSettingsController } from './useSettingsController';

type Props = {
  model: Pick<ReturnType<typeof useSettingsController>,
    'activeTab'
    | 'backupFeedback'
    | 'handleTestConnection'
    | 'isTestingConnection'
    | 'testResult'
    | 'syncState'
    | 'autoBackups'
    | 'handleCreateBackupNow'
    | 'handleExportBackupCurrent'
    | 'prepareRestoreModal'
    | 'importError'
    | 'importFileInputRef'
    | 'handleSelectImportFile'
  >;
};

export function BackupSettingsPanel({ model }: Props) {
  const {
    activeTab,
    backupFeedback,
    handleTestConnection,
    isTestingConnection,
    testResult,
    syncState,
    autoBackups,
    handleCreateBackupNow,
    handleExportBackupCurrent,
    prepareRestoreModal,
    importError,
    importFileInputRef,
    handleSelectImportFile,
  } = model;
  const syncStatus = !syncState.isConfigured
    ? { text: 'Não configurado', tone: 'neutral' as const }
    : syncState.status === 'CONNECTED'
    ? { text: 'Conectada', tone: 'neutral' as const }
    : syncState.status === 'OFFLINE'
    ? { text: 'Offline', tone: 'warning' as const }
    : syncState.status === 'SIGNED_OUT'
    ? { text: 'Sem sessão', tone: 'warning' as const }
    : syncState.status === 'SYNCING'
    ? { text: 'Enviando', tone: 'warning' as const }
    : { text: 'Erro', tone: 'danger' as const };

  const pendingText = syncState.pendingChanges > 0
    ? ` ${syncState.pendingChanges === 1 ? '1 alteração aguarda' : `${syncState.pendingChanges} alterações aguardam`} envio.`
    : '';

  return <>{activeTab === 'DADOS_BACKUP' && (
        <div className="space-y-6">
          {backupFeedback && (backupFeedback.type === 'success' || backupFeedback.type === 'error' ? (
            <SettingFeedback message={backupFeedback.message} error={backupFeedback.type === 'error'} />
          ) : (
            <div role="status" className="notice notice-warning">{backupFeedback.message}</div>
          ))}

          <div className="sheet overflow-hidden">
            <h2 className="sheet-heading">
              <span>Sincronização de dados</span>
              <button type="button" onClick={handleTestConnection} disabled={isTestingConnection} className="btn-secondary">
                {isTestingConnection ? 'Testando...' : 'Testar conexão'}
              </button>
            </h2>

            {testResult && (
              <div className="px-4 pt-3">
                <SettingFeedback message={testResult.message} error={!testResult.success} />
              </div>
            )}

            <SettingRow
              label="Firebase Firestore"
              description={syncState.isConfigured
                ? 'Ambiente possui projeto Firebase configurado.'
                : 'A aplicação está funcionando com armazenamento local neste dispositivo.'}
            >
              <span className="setting-value">{syncState.isConfigured ? 'Configurado' : 'Não configurado'}</span>
            </SettingRow>

            <SettingRow
              label="Estado da sincronização"
              description={!syncState.isConfigured
                ? 'Operando em modo local seguro neste navegador.'
                : syncState.status === 'CONNECTED'
                ? 'Sincronização em tempo real ativa e operando normalmente.'
                : syncState.status === 'OFFLINE'
                ? `Sem conexão com a internet. A aplicação continua operando com armazenamento local.${pendingText}`
                : syncState.status === 'SIGNED_OUT'
                ? `Nenhuma sessão ativa: os dados estão salvos só neste computador.${pendingText}`
                : syncState.status === 'SYNCING'
                ? `Aguardando confirmação do servidor.${pendingText}`
                : `Falha na comunicação com o Firestore. Os dados continuam salvos neste computador.${pendingText}`}
            >
              <span className={`setting-value inline-flex items-center gap-2${syncStatus.tone === 'danger' ? ' text-danger font-medium' : ''}`}>
                {syncStatus.tone === 'warning' && <span className="status-dot-warning" aria-hidden="true" />}
                {syncStatus.text}
              </span>
            </SettingRow>

            <SettingRow label="Última sincronização" description="Registro da última comunicação confirmada com o servidor.">
              <span className="setting-value">{formatDateTimeBR(syncState.lastSuccessfulSyncAt)}</span>
            </SettingRow>
          </div>

          <div className="sheet overflow-hidden">
            <h2 className="sheet-heading">
              <span>Backups automáticos ({autoBackups.length} / 5)</span>
              <span className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={handleCreateBackupNow} className="btn-secondary">
                  Criar backup agora
                </button>
                <button type="button" onClick={handleExportBackupCurrent} className="btn-primary">
                  Exportar backup atual
                </button>
              </span>
            </h2>

            {autoBackups.length === 0 ? (
              <p className="px-4 py-6 text-center text-fg-secondary">
                Nenhum backup automático registrado até o momento.
              </p>
            ) : (
              <div className="divide-y divide-divider">
                {autoBackups.map((b, idx) => (
                  <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <span className="block tabular-nums">{formatDateTimeBR(b.timestamp)}</span>
                      <span className="cell-sub truncate">
                        Backup automático • {b.filename || `madeireira_auto_backup_${idx + 1}.json`}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 self-end sm:self-auto">
                      <button type="button" onClick={() => downloadBackupEntry(b)} className="text-action">
                        Baixar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          prepareRestoreModal(
                            'Restaurar backup automático',
                            `Cópia de ${formatDateTimeBR(b.timestamp)}`,
                            inspectAutoBackupEntry(b)
                          )
                        }
                        className="text-action"
                      >
                        Restaurar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sheet overflow-hidden">
            <h2 className="sheet-heading">Importação e restauração de arquivo</h2>
            {importError && (
              <div className="px-4 pt-3">
                <SettingFeedback message={importError} error />
              </div>
            )}
            <SettingRow
              label="Selecione um arquivo de backup em formato JSON (.json)"
              description="Antes da restauração, o sistema validará o conteúdo do arquivo e apresentará o resumo completo das coleções contidas."
            >
              <input
                ref={importFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleSelectImportFile}
                className="hidden"
              />
              <button type="button" onClick={() => importFileInputRef.current?.click()} className="btn-secondary shrink-0">
                Selecionar arquivo JSON
              </button>
            </SettingRow>
          </div>
        </div>
      )}</>;
}
