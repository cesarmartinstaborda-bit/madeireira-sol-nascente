import React, { useMemo, useState } from 'react';
import { CargaRecord, DepositoKlabinRecord, ProdutoRecord, MotoristaRecord, AppSettings } from '../types';
import { TableCargas } from './TableCargas';
import { TableDepositos } from './TableDepositos';
import { TopBarSlot } from './shell/TopBar';
import { ScreenHeader, StatItem } from './shell/ScreenHeader';
import { generateKlabinStatementPdf } from '../utils/pdfGenerator';
import { formatCurrency } from '../utils/formatters';
import { calcKlabinBalance } from '../utils/klabinBalance';
import { amountTone } from '../utils/amountColor';

interface KlabinDashboardProps {
  cargasRecords: CargaRecord[];
  depositosRecords: DepositoKlabinRecord[];
  searchTerm: string;
  onEditCarga?: (record: CargaRecord) => void;
  onDeleteCarga: (id: string) => void;
  onAddCarga: () => void;
  onUpdateCargaRecord: (record: CargaRecord) => void;
  onEditDeposito?: (record: DepositoKlabinRecord) => void;
  onDeleteDeposito: (id: string) => void;
  onAddDeposito: () => void;
  onUpdateDepositoRecord: (record: DepositoKlabinRecord) => void;
  produtos?: ProdutoRecord[];
  lockedMonths?: string[];
  motoristas?: MotoristaRecord[];
  freightRatePerTon?: number;
  activeSubTab?: 'CARGAS' | 'DEPOSITOS';
  onSubTabChange?: (subTab: 'CARGAS' | 'DEPOSITOS') => void;
  initialSubTab?: 'CARGAS' | 'DEPOSITOS';
  appSettings?: AppSettings;
  customLogo?: string;
  /** "Fretes a pagar" do Painel: getPendingFreightTotal(database), cargas e vendas, todas as competências. */
  pendingFreightTotal?: number;
  onSearchChange?: (term: string) => void;
}

export const KlabinDashboard: React.FC<KlabinDashboardProps> = ({
  cargasRecords,
  depositosRecords,
  searchTerm,
  onEditCarga,
  onDeleteCarga,
  onAddCarga,
  onUpdateCargaRecord,
  onEditDeposito,
  onDeleteDeposito,
  onAddDeposito,
  onUpdateDepositoRecord,
  produtos = [],
  lockedMonths = [],
  motoristas = [],
  freightRatePerTon = 15,
  activeSubTab: controlledSubTab,
  onSubTabChange,
  initialSubTab = 'CARGAS',
  appSettings,
  customLogo,
  pendingFreightTotal = 0,
  onSearchChange,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<'CARGAS' | 'DEPOSITOS'>(initialSubTab);

  const currentSubTab = controlledSubTab !== undefined ? controlledSubTab : internalSubTab;

  // Mesma regra de cálculo do saldo usada no Header, no Dashboard e no PDF do Klabin —
  // aqui é só a exibição de um resumo único, não uma nova regra de negócio.
  const { saldo, totalAbatido, totalDepositos } = useMemo(
    () => calcKlabinBalance({ cargas: cargasRecords, depositos: depositosRecords }),
    [cargasRecords, depositosRecords]
  );

  const handleSubTabSwitch = (tab: 'CARGAS' | 'DEPOSITOS') => {
    if (controlledSubTab === undefined) {
      setInternalSubTab(tab);
    }
    if (onSubTabChange) {
      onSubTabChange(tab);
    }
  };

  const handleGeneratePdf = () => {
    generateKlabinStatementPdf({
      depositos: depositosRecords,
      cargas: cargasRecords,
      appSettings,
      customLogo,
    });
  };

  const stats: StatItem[] =
    currentSubTab === 'CARGAS'
      ? [
          { label: 'Saldo livre', value: formatCurrency(saldo), size: 'lg', tone: amountTone(saldo, 'saldo') },
          { label: 'Cargas abatidas', value: formatCurrency(totalAbatido), size: 'md' },
          { label: 'Fretes a pagar', value: formatCurrency(pendingFreightTotal), size: 'md', tone: amountTone(pendingFreightTotal, 'devido') },
        ]
      : [
          { label: 'Saldo livre', value: formatCurrency(saldo), size: 'lg', tone: amountTone(saldo, 'saldo') },
          { label: 'Total depósitos', value: formatCurrency(totalDepositos), size: 'md' },
          { label: 'Cargas abatidas', value: formatCurrency(totalAbatido), size: 'md' },
        ];

  return (
    <div>
      <TopBarSlot side="start">
        <div className="segmented floating-surface">
          <button
            type="button"
            onClick={() => handleSubTabSwitch('CARGAS')}
            className={`segmented-item${currentSubTab === 'CARGAS' ? ' segmented-item-active' : ''}`}
          >
            Cargas ({cargasRecords.length})
          </button>
          <button
            type="button"
            onClick={() => handleSubTabSwitch('DEPOSITOS')}
            className={`segmented-item${currentSubTab === 'DEPOSITOS' ? ' segmented-item-active' : ''}`}
          >
            Depósitos ({depositosRecords.length})
          </button>
        </div>
      </TopBarSlot>

      <TopBarSlot side="end">
        <input
          type="search"
          className="search capsule-search floating-surface"
          placeholder="Buscar"
          aria-label="Buscar"
          value={searchTerm}
          onChange={(e) => onSearchChange?.(e.target.value)}
        />
        <button
          type="button"
          onClick={handleGeneratePdf}
          className="capsule floating-surface"
          title="Gerar Extrato do Saldo Klabin em PDF"
        >
          Gerar Extrato PDF
        </button>
        {currentSubTab === 'CARGAS' ? (
          <button type="button" onClick={onAddCarga} className="capsule capsule-primary">
            Adicionar Carga
          </button>
        ) : (
          <button type="button" onClick={onAddDeposito} className="capsule capsule-primary">
            Novo Depósito
          </button>
        )}
      </TopBarSlot>

      <ScreenHeader title="Klabin" stats={stats} />

      {/* SubTab Views */}
      {currentSubTab === 'CARGAS' ? (
        <TableCargas
          records={cargasRecords}
          searchTerm={searchTerm}
          onEdit={onEditCarga}
          onDelete={onDeleteCarga}
          onAdd={onAddCarga}
          onUpdateRecord={onUpdateCargaRecord}
          produtos={produtos}
          lockedMonths={lockedMonths}
          motoristas={motoristas}
          freightRatePerTon={freightRatePerTon}
        />
      ) : (
        <TableDepositos
          records={depositosRecords}
          searchTerm={searchTerm}
          onEdit={onEditDeposito}
          onDelete={onDeleteDeposito}
          onAdd={onAddDeposito}
          lockedMonths={lockedMonths}
        />
      )}
    </div>
  );
};
