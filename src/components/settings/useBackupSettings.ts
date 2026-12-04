import React, { useEffect, useRef, useState } from 'react';
import type { KlabinDatabase } from '../../types';
import { FirebaseSyncStatus, getFirebaseSyncState, testFirebaseConnection } from '../../utils/firebaseSync';
import { AutoBackupEntry, createAutoBackup, exportDatabaseJSON, getAutoBackups } from '../../utils/storage';
import { type BackupParseResult, checkBackupFileSize, parseBackupText, type ParsedBackup } from '../../utils/backup/backupFile';
import { type RestoreSummaryRow, summarizeRestore } from '../../utils/backup/backupRestore';
import type { ConfiguracoesAjustesProps, SettingsSubTab } from './useSettingsController';

type Params = Pick<ConfiguracoesAjustesProps, 'database' | 'onRestoreBackup' | 'onRestoreNotice'> & { activeTab: SettingsSubTab };

/** Mounted with Settings, so pending restore state and listeners survive subtab switches. */
export function useBackupSettings({ database, onRestoreBackup, onRestoreNotice, activeTab }: Params) {
  // ================= DADOS & BACKUP LOCAL STATE =================
  const [syncState, setSyncState] = useState<{
    isConfigured: boolean;
    status: FirebaseSyncStatus;
    lastSuccessfulSyncAt: string | null;
  }>(() => getFirebaseSyncState());
  const [isTestingConnection, setIsTestingConnection] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [autoBackups, setAutoBackups] = useState<AutoBackupEntry[]>(() => getAutoBackups());
  const [backupFeedback, setBackupFeedback] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [restoreModal, setRestoreModal] = useState<{
    isOpen: boolean;
    title: string;
    sourceDescription: string;
    backup: ParsedBackup;
    rows: RestoreSummaryRow[];
    exportedAt: string | null;
    warnings: string[];
  } | null>(null);

  const importFileInputRef = useRef<HTMLInputElement>(null);

  // Synchronize dynamic online/offline events for syncState
  useEffect(() => {
    const handleOnline = () => setSyncState(getFirebaseSyncState());
    const handleOffline = () => setSyncState(getFirebaseSyncState());
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Refresh sync state when activeTab switches to DADOS_BACKUP or APLICATIVO
  useEffect(() => {
    if (activeTab === 'DADOS_BACKUP' || activeTab === 'APLICATIVO') {
      setSyncState(getFirebaseSyncState());
      setAutoBackups(getAutoBackups());
    }
  }, [activeTab]);

  // ================= DADOS & BACKUP HANDLERS =================
  const handleTestConnection = async () => {
    setIsTestingConnection(true);
    setTestResult(null);
    const res = await testFirebaseConnection();
    setIsTestingConnection(false);
    setTestResult({
      success: res.success,
      message: res.message,
    });
    setSyncState(getFirebaseSyncState());
  };

  const handleCreateBackupNow = () => {
    if (!database) {
      setBackupFeedback({ type: 'error', message: 'Dados da aplicação indisponíveis para backup.' });
      setTimeout(() => setBackupFeedback(null), 4000);
      return;
    }

    const created = createAutoBackup(database, { force: true });
    const updatedList = getAutoBackups();
    setAutoBackups(updatedList);
    setBackupFeedback(created
      ? { type: 'success', message: 'Backup automático criado com sucesso.' }
      : { type: 'error', message: 'Não foi possível gravar o backup automático neste computador.' });
    setTimeout(() => setBackupFeedback(null), 4000);
  };

  const handleExportBackupCurrent = () => {
    if (!database) {
      setBackupFeedback({ type: 'error', message: 'Dados da aplicação indisponíveis para exportação.' });
      setTimeout(() => setBackupFeedback(null), 4000);
      return;
    }

    exportDatabaseJSON(database);
    setBackupFeedback({ type: 'success', message: 'Arquivo de backup JSON exportado com sucesso.' });
    setTimeout(() => setBackupFeedback(null), 4000);
  };

  /**
   * Abre a confirmação só para backups válidos. Um arquivo recusado mostra o erro e não
   * abre nada; o motivo é devolvido para quem chamou de fora desta aba (Google Drive).
   */
  const prepareRestoreModal = (
    title: string,
    sourceDescription: string,
    parsed: BackupParseResult
  ): string | null => {
    if (!parsed.ok) {
      setImportError(parsed.error);
      return parsed.error;
    }
    const { rows, warnings, blockingError } = summarizeRestore(database || ({} as KlabinDatabase), parsed.backup);
    if (blockingError) {
      setImportError(blockingError);
      return blockingError;
    }
    setImportError(null);
    // Um aviso de restauração anterior não pode aparecer sobre a nova prévia.
    setBackupFeedback(null);
    onRestoreNotice?.(null);
    setRestoreModal({
      isOpen: true,
      title,
      sourceDescription,
      backup: parsed.backup,
      rows,
      exportedAt: parsed.backup.exportedAt,
      warnings,
    });
    return null;
  };

  const handleSelectImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.json')) {
      setImportError('Tipo de arquivo inválido. Selecione um arquivo de backup com extensão .json.');
      e.target.value = '';
      return;
    }

    const sizeError = checkBackupFileSize(file.size);
    if (sizeError) {
      setImportError(sizeError);
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = typeof evt.target?.result === 'string' ? evt.target.result : '';
      prepareRestoreModal('Importar arquivo de backup', `Arquivo: ${file.name}`, parseBackupText(content));
    };

    reader.onerror = () => {
      setImportError('Falha ao ler o arquivo de backup selecionado.');
    };

    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmRestore = async () => {
    if (!restoreModal || !onRestoreBackup) return;

    setIsRestoring(true);
    let notice: { type: 'success' | 'info' | 'error'; message: string };
    try {
      const outcome = await onRestoreBackup(restoreModal.backup);
      setAutoBackups(getAutoBackups());
      const type = outcome.status === 'success' ? 'success' : outcome.status === 'failed' ? 'error' : 'info';
      notice = { type, message: outcome.message };
    } catch (err) {
      console.error(err);
      notice = { type: 'error', message: 'Ocorreu uma falha inesperada ao restaurar o backup.' };
    }
    // O resultado só é anunciado com o diálogo já fechado.
    setIsRestoring(false);
    setRestoreModal(null);
    if (onRestoreNotice) {
      onRestoreNotice(notice.message);
    } else {
      setBackupFeedback(notice);
      setTimeout(() => setBackupFeedback(null), 6000);
    }
  };

  return {
    backupFeedback,
    setBackupFeedback,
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
    restoreModal,
    setRestoreModal,
    isRestoring,
    handleConfirmRestore,
  };
}
