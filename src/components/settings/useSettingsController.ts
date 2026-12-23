import { Building2, CalendarDays, Database, HardDrive, Smartphone, Trees, Truck } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppSettings, CompanySettings, CyclesSettings, FreightSettings, KlabinDatabase, KlabinSettings, MotoristaRecord, } from '../../types';
import { formatBRL, formatBRLCurrencyInput, formatMonthYearBR, isValidCNPJ, maskCNPJ, parseBRLCurrency } from '../../utils/formatters';
import type { ParsedBackup } from '../../utils/backup/backupFile';
import type { RestoreOutcome } from '../../utils/backup/backupRestore';
import { useBackupSettings } from './useBackupSettings';
import { GOOGLE_DRIVE_UI_VISIBLE } from '../../config/hiddenFeatures';
import { checkLogoFile } from '../../utils/logoFile';

export type SettingsSubTab =
  | 'EMPRESA'
  | 'KLABIN'
  | 'FRETES'
  | 'CICLOS'
  | 'DADOS_BACKUP'
  | 'GOOGLE_DRIVE'
  | 'APLICATIVO';

/** Teto de sanidade, em reais por tonelada. */
const MAX_FREIGHT_RATE = 1000;

const BRAZILIAN_UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
];

export function detectAppEnvironment(): 'Web' | 'Electron' {
  if (typeof window !== 'undefined') {
    const userAgent = window.navigator?.userAgent?.toLowerCase() || '';
    if (userAgent.includes(' electron/') || Boolean((window as any).process?.versions?.electron)) {
      return 'Electron';
    }
  }
  return 'Web';
}

export function checkLocalStorageAvailable(): boolean {
  try {
    const testKey = '__klabin_storage_test__';
    localStorage.setItem(testKey, testKey);
    localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

export interface ConfiguracoesAjustesProps {
  appSettings?: AppSettings;
  customLogo?: string;
  klabinBalance: number;
  motoristas?: MotoristaRecord[];
  database?: KlabinDatabase;
  onUpdateAppSettings: (newSettings: Partial<AppSettings>) => void;
  onUpdateCustomLogo: (logoBase64: string | undefined) => void;
  onToggleLockMonth?: (monthKey: string) => void;
  freightRatePerTon?: number;
  onRestoreBackup?: (backup: ParsedBackup) => Promise<RestoreOutcome>;
  /** Aviso global do resultado da restauração; `null` limpa o aviso anterior. */
  onRestoreNotice?: (message: string | null) => void;
}


/** Keeps state and effects mounted for the same lifetime as ConfiguracoesAjustes. */
export function useSettingsController({
  appSettings,
  customLogo,
  klabinBalance,
  motoristas = [],
  database,
  onUpdateAppSettings,
  onUpdateCustomLogo,
  onToggleLockMonth,
  freightRatePerTon = 15,
  onRestoreBackup,
  onRestoreNotice,
}: ConfiguracoesAjustesProps) {
  const [activeTab, setActiveTab] = useState<SettingsSubTab>('EMPRESA');

  // ================= EMPRESA LOCAL STATE =================
  const [companyName, setCompanyName] = useState<string>(
    appSettings?.company?.name || appSettings?.companyName || 'Madeireira Sol Nascente'
  );
  const [companyCnpj, setCompanyCnpj] = useState<string>(
    appSettings?.company?.cnpj ? maskCNPJ(appSettings.company.cnpj) : ''
  );
  const [companyCity, setCompanyCity] = useState<string>(appSettings?.company?.city || '');
  const [companyState, setCompanyState] = useState<string>(appSettings?.company?.state || 'PR');
  const [companyFeedback, setCompanyFeedback] = useState<string | null>(null);
  const [companyError, setCompanyError] = useState<string | null>(null);

  // ================= KLABIN LOCAL STATE =================
  const [defaultDeductFromBalance, setDefaultDeductFromBalance] = useState<boolean>(
    appSettings?.klabin?.defaultDeductFromBalance !== undefined
      ? appSettings.klabin.defaultDeductFromBalance
      : true
  );
  const [klabinFeedback, setKlabinFeedback] = useState<string | null>(null);

  // ================= FRETES LOCAL STATE =================
  const savedFreightRate = appSettings?.freightRatePerTon ?? freightRatePerTon;
  const [localFreightRate, setLocalFreightRate] = useState<string>(formatBRLCurrencyInput(savedFreightRate));
  const [defaultSaleFreightPayable, setDefaultSaleFreightPayable] = useState<boolean>(
    appSettings?.freight?.defaultSaleFreightPayable !== undefined
      ? appSettings.freight.defaultSaleFreightPayable
      : false
  );
  const [freightFeedback, setFreightFeedback] = useState<string | null>(null);
  const [freightError, setFreightError] = useState<string | null>(null);

  // ================= CICLOS LOCAL STATE =================
  const currentDate = new Date();
  const [selectedCycleMonth, setSelectedCycleMonth] = useState<string>(
    String(currentDate.getMonth() + 1).padStart(2, '0')
  );
  const [selectedCycleYear, setSelectedCycleYear] = useState<string>(
    String(currentDate.getFullYear())
  );
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    mode: 'LOCK' | 'UNLOCK';
    monthKey: string;
  } | null>(null);
  const [cycleFeedback, setCycleFeedback] = useState<string | null>(null);

  const {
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
  } = useBackupSettings({ database, onRestoreBackup, onRestoreNotice, activeTab });

  // ================= APLICATIVO LOCAL STATE =================
  const [startupPreference, setStartupPreference] = useState<'DASHBOARD' | 'LAST_USED'>(() => {
    try {
      const val = localStorage.getItem('app_startup_preference');
      return val === 'LAST_USED' ? 'LAST_USED' : 'DASHBOARD';
    } catch {
      return 'DASHBOARD';
    }
  });
  const [appFeedback, setAppFeedback] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Synchronize local forms when external appSettings changes
  useEffect(() => {
    if (appSettings?.company) {
      setCompanyName(appSettings.company.name || 'Madeireira Sol Nascente');
      setCompanyCnpj(appSettings.company.cnpj ? maskCNPJ(appSettings.company.cnpj) : '');
      setCompanyCity(appSettings.company.city || '');
      setCompanyState(appSettings.company.state || 'PR');
    } else if (appSettings?.companyName) {
      setCompanyName(appSettings.companyName);
    }

    if (appSettings?.klabin?.defaultDeductFromBalance !== undefined) {
      setDefaultDeductFromBalance(appSettings.klabin.defaultDeductFromBalance);
    }

    if (appSettings?.freightRatePerTon !== undefined) {
      setLocalFreightRate(formatBRLCurrencyInput(appSettings.freightRatePerTon));
    }

    if (appSettings?.freight?.defaultSaleFreightPayable !== undefined) {
      setDefaultSaleFreightPayable(appSettings.freight.defaultSaleFreightPayable);
    }
  }, [appSettings]);

  // Logo Upload
  const handleLogoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const error = checkLogoFile(file);
    if (error) {
      e.target.value = '';
      setCompanyFeedback(error);
      setTimeout(() => setCompanyFeedback(null), 4000);
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      onUpdateCustomLogo(reader.result as string);
      setCompanyFeedback('Logo da empresa atualizado com sucesso.');
      setTimeout(() => setCompanyFeedback(null), 3500);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveLogo = () => {
    onUpdateCustomLogo(undefined);
    setCompanyFeedback('Logo personalizada removida. Logo padrão restaurado.');
    setTimeout(() => setCompanyFeedback(null), 3500);
  };

  // Save Empresa Settings
  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedName = companyName.trim() || 'Madeireira Sol Nascente';
    const trimmedCnpj = companyCnpj.trim();
    // CNPJ antigo e não alterado não impede salvar os outros campos.
    if (trimmedCnpj && trimmedCnpj !== maskCNPJ(appSettings?.company?.cnpj || '') && !isValidCNPJ(trimmedCnpj)) {
      setCompanyFeedback(null);
      setCompanyError(
        trimmedCnpj.length < 18
          ? 'CNPJ incompleto: são 14 números. Complete ou deixe em branco. Nada foi salvo.'
          : 'CNPJ inválido: os dígitos não conferem. Corrija ou deixe em branco. Nada foi salvo.'
      );
      return;
    }
    setCompanyError(null);
    const trimmedCity = companyCity.trim();
    const trimmedState = companyState.trim().toUpperCase();

    const companyData: CompanySettings = {
      name: trimmedName,
      cnpj: trimmedCnpj || undefined,
      city: trimmedCity || undefined,
      state: trimmedState || undefined,
    };

    onUpdateAppSettings({
      company: companyData,
      companyName: trimmedName,
    });

    setCompanyFeedback('Configurações da empresa salvas.');
    setTimeout(() => setCompanyFeedback(null), 3500);
  };

  // Save Klabin Settings
  const handleSaveKlabin = (e: React.FormEvent) => {
    e.preventDefault();

    const klabinData: KlabinSettings = {
      defaultDeductFromBalance,
    };

    onUpdateAppSettings({
      klabin: klabinData,
    });

    setKlabinFeedback('Preferências do módulo Klabin salvas.');
    setTimeout(() => setKlabinFeedback(null), 3500);
  };

  // Save Fretes Settings
  const handleSaveFreight = (e: React.FormEvent) => {
    e.preventDefault();

    const parsedRate = parseBRLCurrency(localFreightRate);
    if (!(parsedRate > 0)) {
      setFreightFeedback(null);
      setFreightError(
        /,\d{3,}$/.test(localFreightRate.trim())
          ? 'Use no máximo duas casas depois da vírgula (centavos). Nada foi salvo.'
          : 'Informe um valor de frete por tonelada maior que zero. Nada foi salvo.'
      );
      return;
    }
    // "15.555" é lido como quinze mil: nenhuma tarifa por tonelada chega perto disso.
    if (parsedRate > MAX_FREIGHT_RATE) {
      setFreightFeedback(null);
      setFreightError(`A tarifa ficaria em ${formatBRL(parsedRate)} por tonelada. Use vírgula para os centavos. Nada foi salvo.`);
      return;
    }
    setFreightError(null);

    const freightData: FreightSettings = {
      defaultSaleFreightPayable,
    };

    onUpdateAppSettings({
      freightRatePerTon: parsedRate,
      freight: freightData,
    });

    setFreightFeedback('Preferências de fretes salvas.');
    setTimeout(() => setFreightFeedback(null), 3500);
  };

  // Cycle Helpers
  const lockedMonths = appSettings?.cycles?.lockedMonths || [];
  const selectedCycleKey = `${selectedCycleYear}-${selectedCycleMonth}`;
  const isSelectedCycleLocked = lockedMonths.includes(selectedCycleKey);

  const handleConfirmCycleAction = () => {
    if (!confirmModal) return;
    const { monthKey } = confirmModal;

    if (onToggleLockMonth) {
      onToggleLockMonth(monthKey);
    } else {
      const isAlreadyLocked = lockedMonths.includes(monthKey);
      const updatedLockedMonths = isAlreadyLocked
        ? lockedMonths.filter((m) => m !== monthKey)
        : [...lockedMonths, monthKey].sort((a, b) => b.localeCompare(a));

      const cyclesData: CyclesSettings = {
        lockedMonths: updatedLockedMonths,
      };

      onUpdateAppSettings({
        cycles: cyclesData,
      });
    }

    const monthFormatted = formatMonthYearBR(monthKey);
    if (confirmModal.mode === 'LOCK') {
      setCycleFeedback(`Ciclo de ${monthFormatted} fechado com sucesso.`);
    } else {
      setCycleFeedback(`Ciclo de ${monthFormatted} reaberto com sucesso.`);
    }
    setTimeout(() => setCycleFeedback(null), 3500);

    setConfirmModal(null);
  };

  // ================= APLICATIVO HANDLERS =================
  const handleStartupPreferenceChange = (pref: 'DASHBOARD' | 'LAST_USED') => {
    setStartupPreference(pref);
    try {
      localStorage.setItem('app_startup_preference', pref);
      setAppFeedback('Preferência de inicialização salva para este dispositivo.');
      setTimeout(() => setAppFeedback(null), 3500);
    } catch {
      // Ignore
    }
  };

  // Driver metrics
  const activeDriversCount = motoristas.filter((m) => m.status === 'ACTIVE' || !m.status).length;
  const inactiveDriversCount = motoristas.filter((m) => m.status === 'INACTIVE').length;

  const allTabs: {
    id: SettingsSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'EMPRESA', label: 'Empresa', icon: Building2 },
    { id: 'KLABIN', label: 'Klabin', icon: Trees },
    { id: 'FRETES', label: 'Fretes', icon: Truck },
    { id: 'CICLOS', label: 'Ciclos', icon: CalendarDays },
    { id: 'DADOS_BACKUP', label: 'Dados & backup', icon: Database },
    { id: 'GOOGLE_DRIVE', label: 'Google Drive', icon: HardDrive },
    { id: 'APLICATIVO', label: 'Aplicativo', icon: Smartphone },
  ];
  // OCULTO-GOOGLE-DRIVE: aba "Google Drive" fora da navegação de Configurações.
  const tabs = GOOGLE_DRIVE_UI_VISIBLE ? allTabs : allTabs.filter((tab) => tab.id !== 'GOOGLE_DRIVE');

  // Anos do seletor de ciclos: do primeiro ano com registro até o próximo ano, mais os já trancados e o escolhido.
  const availableYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const firstYear = [
      ...(database?.Cargas || []),
      ...(database?.Depositos_Klabin || []),
      ...(database?.Vendas || []),
      ...(database?.MaoDeObra_Tickets || []),
    ].reduce((first, record) => {
      const year = Number(String(record.date || '').slice(0, 4));
      // Antes de 2000 só pode ser ano digitado errado (ex.: 0026); 2000-01-01 é a marca de lançamento sem data.
      return year > 2000 && year < first ? year : first;
    }, currentYear);
    const years = new Set((appSettings?.cycles?.lockedMonths || []).map((month) => month.slice(0, 4)));
    years.add(selectedCycleYear);
    for (let year = firstYear; year <= currentYear + 1; year++) years.add(String(year));
    return [...years].sort();
  }, [database, appSettings, selectedCycleYear]);

  return {
    tabs,
    activeTab,
    setActiveTab,
    customLogo,
    fileInputRef,
    handleLogoSelect,
    handleRemoveLogo,
    handleSaveCompany,
    companyName,
    setCompanyName,
    companyCnpj,
    setCompanyCnpj: (value: string) => {
      setCompanyCnpj(value);
      setCompanyError(null);
    },
    companyCity,
    setCompanyCity,
    companyState,
    setCompanyState,
    BRAZILIAN_UFS,
    companyFeedback,
    companyError,
    klabinBalance,
    handleSaveKlabin,
    defaultDeductFromBalance,
    setDefaultDeductFromBalance,
    klabinFeedback,
    localFreightRate,
    savedFreightRate,
    activeDriversCount,
    inactiveDriversCount,
    handleSaveFreight,
    setLocalFreightRate: (value: string) => {
      setLocalFreightRate(value);
      setFreightError(null);
    },
    defaultSaleFreightPayable,
    setDefaultSaleFreightPayable,
    freightFeedback,
    freightError,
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
    database,
    onRestoreBackup,
    setBackupFeedback,
    appFeedback,
    detectAppEnvironment,
    checkLocalStorageAvailable,
    handleStartupPreferenceChange,
    startupPreference,
    restoreModal,
    setRestoreModal,
    isRestoring,
    handleConfirmRestore,
  };
}
