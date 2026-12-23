import { useEffect, useMemo, useRef, useState } from 'react';
import { ClientesProdutosDashboard } from './components/ClientesProdutosDashboard';
import { ConfiguracoesAjustes } from './components/ConfiguracoesAjustes';
import { ConfirmModal } from './components/ConfirmModal';
import { DashboardOverview } from './components/DashboardOverview';
import { Header } from './components/Header';
import { TopBarProvider } from './components/shell/TopBar';
import { glassRootProps } from './config/glass';
import { getPendingFreightTotal } from './utils/freightUtils';
import { HistoricoDashboard } from './components/HistoricoDashboard';
import { KlabinDashboard } from './components/KlabinDashboard';
import { MaoDeObraDashboard } from './components/maoDeObra/MaoDeObraDashboard';
import { RecordModal } from './components/RecordModal';
import { Sidebar } from './components/Sidebar';
import { TableMotoristas } from './components/TableMotoristas';
import { useCargaDepositoHandlers } from './hooks/useCargaDepositoHandlers';
import { useCargaAttachmentHandlers } from './hooks/useCargaAttachmentHandlers';
import { AttachmentHandlersContext } from './hooks/AttachmentHandlersContext';
import { useClienteVendaHandlers } from './hooks/useClienteVendaHandlers';
import { useFreightHandlers } from './hooks/useFreightHandlers';
import { useKlabinDatabase } from './hooks/useKlabinDatabase';
import { useMaoDeObraHandlers } from './hooks/useMaoDeObraHandlers';
import { useMotoristaHandlers } from './hooks/useMotoristaHandlers';
import { useProdutoHandlers } from './hooks/useProdutoHandlers';
import { AppSettings, TableType } from './types';
import { computeDashboardMetrics } from './utils/dashboard/computedMetrics';
import { exportActiveTable, type ExportTable } from './utils/exports/exportActiveTable';
import { restoreFirestoreAuthoritatively, syncFirestoreSettings, } from './utils/firebaseSync';
import { withClearedCompanyFields } from './utils/firestoreClearedFields';
import { formatMonthYearBR, isMonthLocked } from './utils/formatters';
import { filterTicketsByStatus } from './utils/maoDeObra';
import { splitKlabinRecordsByCompetency } from './utils/klabinBalance';
import { mergeAppSettings } from './utils/settings/mergeAppSettings';
import { createAutoBackup, saveDatabase } from './utils/storage';
import type { ParsedBackup } from './utils/backup/backupFile';
import { performRestore, type RestoreOutcome } from './utils/backup/backupRestore';
import { GOOGLE_DRIVE_PDF_AUTOUPLOAD } from './config/hiddenFeatures';

type CadastroKind = 'cliente' | 'produto' | 'motorista';
const CADASTRO_LABELS: Record<CadastroKind, string> = {
  cliente: 'Cliente',
  produto: 'Produto',
  motorista: 'Motorista',
};

export default function App() {
  const { database, setDatabase, mutateDatabase, replaceDatabase, getLatestDatabase, storageIssue, canDismissStorageIssue, dismissLoadIssue } = useKlabinDatabase();
  const [activeTable, setActiveTable] = useState<TableType>(() => {
    try {
      const pref = localStorage.getItem('app_startup_preference');
      if (pref === 'LAST_USED') {
        const last = localStorage.getItem('app_last_active_table') as TableType;
        const validModules: TableType[] = ['Dashboard', 'Klabin', 'MaoDeObra', 'Clientes_Produtos', 'Motoristas', 'Historico', 'Configuracoes'];
        if (last && validModules.includes(last)) {
          return last;
        }
      }
    } catch {
      // Fallback to Dashboard
    }
    return 'Dashboard';
  });
  const [klabinSubTab, setKlabinSubTab] = useState<'CARGAS' | 'DEPOSITOS'>('CARGAS');
  const [modalTableType, setModalTableType] = useState<TableType>('Cargas');
  const [searchTerm, setSearchTerm] = useState<string>('');
  // Aba aberta em Clientes & Produtos ou em Gestão de Motoristas, para o botão CSV.
  const exportTabRef = useRef<ExportTable>('Vendas');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [recordToEdit, setRecordToEdit] = useState<any | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Locked months synchronized via database.appSettings.cycles.lockedMonths
  const lockedMonths = database.appSettings?.cycles?.lockedMonths || [];

  const handleToggleLockMonth = (monthKey: string) => {
    const currentList = getLatestDatabase().appSettings?.cycles?.lockedMonths || [];
    const isAlreadyLocked = currentList.includes(monthKey);
    const updatedLockedMonths = isAlreadyLocked
      ? currentList.filter((m) => m !== monthKey)
      : [...currentList, monthKey].sort((a, b) => b.localeCompare(a));

    handleUpdateAppSettings({
      cycles: {
        lockedMonths: updatedLockedMonths,
      },
    });

    const formatted = formatMonthYearBR(monthKey);
    if (isAlreadyLocked) {
      showToast(`Ciclo de ${formatted} reaberto.`);
    } else {
      showToast(`Ciclo de ${formatted} fechado.`);
    }
  };

  const isDateLocked = (dateStr?: string): boolean => {
    return isMonthLocked(dateStr, lockedMonths);
  };


  // Show transient notification toast
  // O temporizador anterior é cancelado: sem isso, um aviso novo era apagado cedo pelo relógio do antigo.
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3500);
  };
  const dismissToast = () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(null);
  };

  // Discreet feedback when an auto-generated PDF is (or isn't) mirrored to Google Drive
  useEffect(() => {
    // OCULTO-GOOGLE-DRIVE: sem envio automático, sem aviso depois do PDF.
    if (!GOOGLE_DRIVE_PDF_AUTOUPLOAD) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | { status: string; usedFallbackFolder?: boolean; message?: string }
        | undefined;
      if (!detail) return;
      if (detail.status === 'uploaded') {
        showToast(
          detail.usedFallbackFolder
            ? 'PDF enviado ao Google Drive (pasta "Madereira Desktop" criada automaticamente).'
            : 'PDF também salvo na pasta "Madereira Desktop" do Google Drive.'
        );
      } else if (detail.status === 'skipped-no-session') {
        showToast('PDF gerado localmente. Google Drive desconectado, upload ignorado.');
      } else {
        showToast(`PDF gerado. Falha ao enviar ao Drive: ${detail.message || 'erro desconhecido'}.`);
      }
    };
    window.addEventListener('drive-pdf-autoupload', handler);
    return () => window.removeEventListener('drive-pdf-autoupload', handler);
  }, []);

  // PRODUTOS HANDLERS
  const { handleAddProduto, handleUpdateProduto, handleDeleteProduto } = useProdutoHandlers({
    database,
    mutateDatabase,
    showToast,
  });

  // Klabin shows only open-competency records; Histórico gets the closed-competency
  // complement. Single source of truth for that split — no data is duplicated or
  // migrated, so (un)locking a month moves records between the two screens on the next
  // render. O Saldo Livre não muda: o saldo dos meses trancados vira "Saldo anterior".
  const { openCargas, closedCargas, openDepositos, closedDepositos } = useMemo(
    () => splitKlabinRecordsByCompetency(database.Cargas, database.Depositos_Klabin, lockedMonths),
    [database.Cargas, database.Depositos_Klabin, lockedMonths]
  );

  // DYNAMIC COMPUTED METRICS
  const computedMetrics = useMemo(() => {
    return computeDashboardMetrics(database);
  }, [
    database.Cargas,
    database.Depositos_Klabin,
    database.Vendas,
    database.Motoristas,
    database.appSettings?.freightRatePerTon,
    lockedMonths,
  ]);

  const klabinBalance = computedMetrics.saldoLiquidoKlabin;
  // Mesmo "Fretes a pagar" do Painel (cargas e vendas, todas as competências), exibido na tela Klabin.
  const pendingFreightTotal = useMemo(() => getPendingFreightTotal(database), [database]);

  // Navigation Handler
  const handleSelectTable = (table: TableType) => {
    let targetMainModule: TableType = table;
    if (table === 'Depositos_Klabin' || table === 'Cargas') {
      targetMainModule = 'Klabin';
    }

    if (table === 'Depositos_Klabin') {
      setActiveTable('Klabin');
      setKlabinSubTab('DEPOSITOS');
    } else if (table === 'Cargas') {
      setActiveTable('Klabin');
      setKlabinSubTab('CARGAS');
    } else {
      setActiveTable(table);
    }
    setSearchTerm('');

    try {
      const validModules: TableType[] = ['Dashboard', 'Klabin', 'MaoDeObra', 'Clientes_Produtos', 'Motoristas', 'Historico', 'Configuracoes'];
      if (validModules.includes(targetMainModule)) {
        localStorage.setItem('app_last_active_table', targetMainModule);
      }
    } catch {
      // Ignore storage error
    }
  };

  // Add & Edit Handlers
  const handleAddRecord = (targetTable?: TableType) => {
    const entityType = targetTable || (activeTable === 'Klabin' ? (klabinSubTab === 'DEPOSITOS' ? 'Depositos_Klabin' : 'Cargas') : activeTable);
    setModalTableType(entityType);
    setRecordToEdit(null);
    setIsModalOpen(true);
  };

  const handleEditRecord = (record: any, targetTable?: TableType) => {
    const entityType = targetTable || (activeTable === 'Klabin' ? (klabinSubTab === 'DEPOSITOS' ? 'Depositos_Klabin' : 'Cargas') : activeTable);
    setModalTableType(entityType);
    setRecordToEdit(record);
    setIsModalOpen(true);
  };

  // CARGAS & DEPOSITOS HANDLERS
  const {
    handleUpdateCargaRecord,
    handleUpdateDepositoRecord,
    handleDeleteCarga,
    handleDeleteDeposito,
    handleConfirmDelete,
    confirmDeleteTarget,
    cancelDelete,
    handleSaveCargaOrDeposito,
  } = useCargaDepositoHandlers({
    database,
    mutateDatabase,
    showToast,
    isDateLocked,
  });

  // Anexos PDF das cargas (armazenamento local deste computador; fora do banco e do Firestore)
  const attachmentHandlers = useCargaAttachmentHandlers({ database, showToast, isDateLocked });

  // Generic RecordModal dispatcher — delegates the upsert to whichever domain hook
  // owns the target collection. Only Cargas/Depositos_Klabin are reachable today.
  const handleSaveRecord = (savedRecord: any): boolean => {
    if (activeTable === 'Dashboard') return false;
    const saved = handleSaveCargaOrDeposito(modalTableType, savedRecord);
    // Lançamento novo tem de aparecer na lista: escondido pela busca, pareceria não salvo.
    if (saved && !recordToEdit) setSearchTerm('');
    return saved;
  };

  // MOTORISTAS HANDLERS
  const { handleAddMotorista, handleUpdateMotorista, handleDeleteDriver } = useMotoristaHandlers({
    database,
    mutateDatabase,
    showToast,
  });

  // FRETE HANDLERS (keyed by driver, but write Cargas/Vendas)
  const { handlePayFreightForDriver, handleRevertFreightForDriver, handleToggleSingleFreight } =
    useFreightHandlers({
      database,
      mutateDatabase,
      showToast,
      isDateLocked,
    });

  // CLIENTES & VENDAS HANDLERS
  const {
    handleAddClient,
    handleUpdateClient,
    handleDeleteClient,
    handleAddVenda,
    handleUpdateVenda,
    handleDeleteVenda,
    handleToggleVendaStatus,
  } = useClienteVendaHandlers({
    database,
    mutateDatabase,
    showToast,
    isDateLocked,
  });

  // MÃO DE OBRA HANDLERS (lançamentos próprios do módulo)
  const maoDeObraHandlers = useMaoDeObraHandlers({
    database,
    mutateDatabase,
    showToast,
    isDateLocked,
  });

  // A exclusão de cliente, produto e motorista só roda depois da confirmação do usuário.
  const [pendingCadastroDelete, setPendingCadastroDelete] = useState<{
    kind: CadastroKind;
    id: string;
    name: string;
  } | null>(null);

  const requestCadastroDelete = (kind: CadastroKind, id: string) => {
    const list =
      kind === 'cliente' ? database.Clientes : kind === 'produto' ? database.Produtos : database.Motoristas;
    const item = ((list || []) as { id: string; name?: string }[]).find((entry) => entry.id === id);
    setPendingCadastroDelete({ kind, id, name: item?.name || '' });
  };

  const confirmCadastroDelete = () => {
    const target = pendingCadastroDelete;
    setPendingCadastroDelete(null);
    if (!target) return;
    if (target.kind === 'cliente') handleDeleteClient(target.id);
    else if (target.kind === 'produto') handleDeleteProduto(target.id);
    else handleDeleteDriver(target.id);
  };

  // Restauração de backup (arquivo, cópias automáticas e Google Drive). A validação, a
  // montagem e a ordem segura das etapas ficam em utils/backup/backupRestore.
  const handleRestoreBackup = async (backup: ParsedBackup): Promise<RestoreOutcome> => {
    const outcome = await performRestore({
      current: database,
      backup,
      createSafetyBackup: (current) => createAutoBackup(current, { force: true }),
      persist: (restored) => saveDatabase(restored, { createBackup: false }),
      apply: replaceDatabase,
      // A nuvem lê o banco do momento em que a rodada começa (ela pode esperar outra rodada).
      syncCloud: (_restored, scope) => restoreFirestoreAuthoritatively(getLatestDatabase, scope),
    });
    // O aviso do resultado sai pela tela de Configurações, depois de o diálogo fechar.
    return outcome;
  };

  // Export CSV for active table
  const handleExportCSV = () => {
    if (activeTable === 'Dashboard' || activeTable === 'Historico') return;

    const table = activeTable === 'Klabin' || activeTable === 'MaoDeObra' ? activeTable : exportTabRef.current;
    const exported = exportActiveTable(table, klabinSubTab, database, computedMetrics);
    const exportedName =
      table === 'Klabin' ? (klabinSubTab === 'DEPOSITOS' ? 'Depósitos exportados' : 'Cargas exportadas')
      : table === 'MaoDeObra' ? 'Lançamentos de mão de obra exportados'
      : table === 'Motoristas' ? 'Motoristas exportados'
      : table === 'Fretes_a_Pagar' ? 'Fretes a pagar exportados'
      : table === 'Fretes_Pagos' ? 'Fretes pagos exportados'
      : table === 'Clientes' ? 'Clientes exportados'
      : table === 'Produtos' ? 'Produtos exportados'
      : 'Vendas exportadas';
    showToast(exported ? `${exportedName} em CSV.` : 'Não há registros para exportar.');
  };

  const handleUpdateCustomLogo = (logoBase64: string | undefined) => {
    setDatabase((prev) => ({
      ...prev,
      customLogo: logoBase64,
    }));
    syncFirestoreSettings({ customLogo: logoBase64 || null });
    if (logoBase64) {
      showToast('Logo personalizado da empresa salvo.');
    } else {
      showToast('Logo padrão restaurado.');
    }
  };

  const handleUpdateAppSettings = (newSettingsPartial: Partial<AppSettings>) => {
    // O mesmo estado mais recente vale para o banco local e para a nuvem: com o da última
    // renderização, a nuvem podia receber uma lista antiga de meses trancados.
    const previous = getLatestDatabase().appSettings;
    const updatedAppSettings = mergeAppSettings(previous, newSettingsPartial);
    mutateDatabase((prev) => ({ ...prev, appSettings: updatedAppSettings }));

    // Para a nuvem vão só as seções alteradas: mandar tudo reabriria um mês trancado em outro
    // computador que esta máquina ainda não recebeu.
    const cloudSettings = withClearedCompanyFields(updatedAppSettings, previous);
    const changed = Object.keys(newSettingsPartial) as (keyof AppSettings)[];
    if (newSettingsPartial.company) changed.push('companyName');
    syncFirestoreSettings({
      appSettings: Object.fromEntries(changed.map((section) => [section, cloudSettings[section]])),
    });
  };

  return (
    <AttachmentHandlersContext.Provider value={attachmentHandlers}>
    <TopBarProvider>
    <div className="app-shell" {...glassRootProps()}>
      {/* Left Sidebar Navigation - 5 Modules Only */}
      <Sidebar
        activeTable={activeTable}
        onSelectTable={handleSelectTable}
        counts={{
          Cargas: openCargas.length,
          Depositos_Klabin: openDepositos.length,
          Motoristas: (database.Motoristas || []).length,
          Clientes: database.Clientes?.length || 0,
          Vendas: database.Vendas?.length || 0,
          Produtos: database.Produtos?.length || 0,
          Historico: closedCargas.length + closedDepositos.length,
          MaoDeObra: filterTicketsByStatus(database.MaoDeObra_Tickets || [], 'OPEN').length,
        }}
        customLogo={database.customLogo}
        onUpdateCustomLogo={handleUpdateCustomLogo}
        companyName={database.appSettings?.company?.name || database.appSettings?.companyName}
      />

      {/* Main Content Area */}
      <div className="app-main">
        <Header
          activeTable={activeTable}
          onExportCSV={handleExportCSV}
          klabinBalance={klabinBalance}
        />

        {/* View Screens */}
        <main className="app-content">
          {storageIssue && (
            <div role="alert" className="notice notice-danger mb-4 items-center justify-between">
              <span>{storageIssue}</span>
              {canDismissStorageIssue && (
                <button type="button" className="btn-secondary" onClick={dismissLoadIssue}>
                  Entendi
                </button>
              )}
            </div>
          )}
          {activeTable === 'Dashboard' && (
            <DashboardOverview
              database={database}
              onNavigate={handleSelectTable}
              lockedMonths={lockedMonths}
              onToggleLockMonth={handleToggleLockMonth}
            />
          )}

          {(activeTable === 'Klabin' || activeTable === 'Cargas' || activeTable === 'Depositos_Klabin') && (
            <KlabinDashboard
              cargasRecords={openCargas}
              depositosRecords={openDepositos}
              saldoAnterior={computedMetrics.saldoAnteriorKlabin}
              searchTerm={searchTerm}
              activeSubTab={klabinSubTab}
              onSubTabChange={(tab) => {
                if (tab !== klabinSubTab) setSearchTerm('');
                setKlabinSubTab(tab);
              }}
              onEditCarga={(record) => handleEditRecord(record, 'Cargas')}
              onDeleteCarga={handleDeleteCarga}
              onAddCarga={() => handleAddRecord('Cargas')}
              onUpdateCargaRecord={handleUpdateCargaRecord}
              onEditDeposito={(record) => handleEditRecord(record, 'Depositos_Klabin')}
              onDeleteDeposito={handleDeleteDeposito}
              onAddDeposito={() => handleAddRecord('Depositos_Klabin')}
              onUpdateDepositoRecord={handleUpdateDepositoRecord}
              produtos={database.Produtos || []}
              lockedMonths={lockedMonths}
              motoristas={database.Motoristas || []}
              freightRatePerTon={database.appSettings?.freightRatePerTon || 15}
              initialSubTab={klabinSubTab}
              appSettings={database.appSettings}
              customLogo={database.customLogo}
              pendingFreightTotal={pendingFreightTotal}
              onSearchChange={setSearchTerm}
            />
          )}

          {activeTable === 'MaoDeObra' && (
            <MaoDeObraDashboard
              tickets={database.MaoDeObra_Tickets || []}
              produtos={database.Produtos || []}
              settings={database.appSettings?.maoDeObra}
              appSettings={database.appSettings}
              companyName={database.appSettings?.company?.name || database.appSettings?.companyName}
              isDateLocked={isDateLocked}
              onSaveTicket={maoDeObraHandlers.handleSaveTicket}
              onDeleteTicket={maoDeObraHandlers.handleDeleteTicket}
              onSetTicketStatus={maoDeObraHandlers.handleSetTicketStatus}
              onUpdateSettings={(maoDeObra) => handleUpdateAppSettings({ maoDeObra })}
            />
          )}


          {(activeTable === 'Clientes_Produtos' || activeTable === 'Gestao_Clientes' || activeTable === 'Vendas' || activeTable === 'Produtos') && (
            <ClientesProdutosDashboard
              clientes={database.Clientes || []}
              vendas={database.Vendas || []}
              produtos={database.Produtos || []}
              motoristas={database.Motoristas || []}
              freightRatePerTon={database.appSettings?.freightRatePerTon || 15}
              defaultSaleFreightPayable={database.appSettings?.freight?.defaultSaleFreightPayable ?? false}
              searchTerm={searchTerm}
              onAddClient={handleAddClient}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={(id) => requestCadastroDelete('cliente', id)}
              onAddVenda={handleAddVenda}
              onUpdateVenda={handleUpdateVenda}
              onDeleteVenda={handleDeleteVenda}
              onToggleVendaStatus={handleToggleVendaStatus}
              onAddProduto={handleAddProduto}
              onUpdateProduto={handleUpdateProduto}
              onDeleteProduto={(id) => requestCadastroDelete('produto', id)}
              lockedMonths={lockedMonths}
              initialSubTab={activeTable === 'Produtos' ? 'PRODUTOS' : 'CLIENTES_VENDAS'}
              onTabShown={(tab) => { exportTabRef.current = tab; }}
              appSettings={database.appSettings}
              customLogo={database.customLogo}
              onSearchChange={setSearchTerm}
            />
          )}

          {activeTable === 'Motoristas' && (
            <TableMotoristas
              cargas={database.Cargas}
              vendas={database.Vendas || []}
              motoristas={database.Motoristas || []}
              freightRatePerTon={database.appSettings?.freightRatePerTon || 15}
              searchTerm={searchTerm}
              onPayFreight={handlePayFreightForDriver}
              onRevertFreight={handleRevertFreightForDriver}
              onToggleSingleFreight={handleToggleSingleFreight}
              onAddMotorista={handleAddMotorista}
              onUpdateMotorista={handleUpdateMotorista}
              onDeleteMotorista={(id) => requestCadastroDelete('motorista', id)}
              onTabShown={(tab) => { exportTabRef.current = tab; }}
              lockedMonths={lockedMonths}
              appSettings={database.appSettings}
              customLogo={database.customLogo}
              onSearchChange={setSearchTerm}
            />
          )}

          {activeTable === 'Historico' && (
            <HistoricoDashboard
              cargas={database.Cargas}
              depositos={database.Depositos_Klabin}
              lockedMonths={lockedMonths}
              produtos={database.Produtos || []}
              motoristas={database.Motoristas || []}
              freightRatePerTon={database.appSettings?.freightRatePerTon || 15}
              appSettings={database.appSettings}
              customLogo={database.customLogo}
              onEditCarga={(record) => handleEditRecord(record, 'Cargas')}
              onDeleteCarga={handleDeleteCarga}
              onUpdateCargaRecord={handleUpdateCargaRecord}
              onEditDeposito={(record) => handleEditRecord(record, 'Depositos_Klabin')}
              onDeleteDeposito={handleDeleteDeposito}
              onUpdateDepositoRecord={handleUpdateDepositoRecord}
            />
          )}

          {activeTable === 'Configuracoes' && (
            <ConfiguracoesAjustes
              appSettings={database.appSettings}
              customLogo={database.customLogo}
              klabinBalance={klabinBalance}
              motoristas={database.Motoristas || []}
              database={database}
              onUpdateAppSettings={handleUpdateAppSettings}
              onUpdateCustomLogo={handleUpdateCustomLogo}
              onToggleLockMonth={handleToggleLockMonth}
              freightRatePerTon={database.appSettings?.freightRatePerTon || 15}
              onRestoreBackup={handleRestoreBackup}
              onRestoreNotice={(message) => (message ? showToast(message) : dismissToast())}
            />
          )}
        </main>
      </div>

      {/* Record Creation / Edit Modal */}
      <RecordModal
        isOpen={isModalOpen}
        tableType={modalTableType}
        recordToEdit={recordToEdit}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveRecord}
        produtos={database.Produtos || []}
        clientes={database.Clientes || []}
        motoristas={database.Motoristas || []}
        cargas={database.Cargas}
        freightRatePerTon={database.appSettings?.freightRatePerTon || 15}
        defaultDeductFromBalance={database.appSettings?.klabin?.defaultDeductFromBalance ?? true}
        attachmentHandlers={attachmentHandlers}
        isDateLocked={isDateLocked}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={confirmDeleteTarget !== null}
        title={confirmDeleteTarget?.table === 'Depositos_Klabin' ? 'Excluir depósito Klabin' : 'Excluir carga'}
        message={
          confirmDeleteTarget?.table === 'Depositos_Klabin'
            ? 'Tem certeza de que deseja remover este depósito da Klabin? Esta ação não poderá ser desfeita e será sincronizada.'
            : 'Tem certeza de que deseja remover este registro de carga da base de dados? Esta ação não poderá ser desfeita e será sincronizada.'
        }
        onClose={cancelDelete}
        onConfirm={handleConfirmDelete}
      />

      {/* Confirmação de exclusão de cliente, produto ou motorista */}
      <ConfirmModal
        isOpen={pendingCadastroDelete !== null}
        title={pendingCadastroDelete ? `Excluir ${CADASTRO_LABELS[pendingCadastroDelete.kind].toLowerCase()}` : ''}
        message={
          pendingCadastroDelete
            ? `Tem certeza de que deseja excluir ${pendingCadastroDelete.name ? `"${pendingCadastroDelete.name}"` : `este ${CADASTRO_LABELS[pendingCadastroDelete.kind].toLowerCase()}`}? Esta ação será sincronizada.`
            : ''
        }
        onClose={() => setPendingCadastroDelete(null)}
        onConfirm={confirmCadastroDelete}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="toast toast-surface fixed bottom-5 right-5 z-60">
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
    </TopBarProvider>
    </AttachmentHandlersContext.Provider>
  );
}
