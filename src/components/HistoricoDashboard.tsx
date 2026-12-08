import React, { useMemo, useState } from 'react';
import { AppSettings, CargaRecord, DepositoKlabinRecord, MotoristaRecord, ProdutoRecord } from '../types';
import { TableCargas } from './TableCargas';
import { TableDepositos } from './TableDepositos';
import { formatBRL, formatMonthYearBR } from '../utils/formatters';
import { calcKlabinBalance } from '../utils/klabinBalance';
import { amountTone, amountToneClass } from '../utils/amountColor';
import { generateKlabinStatementPdf } from '../utils/pdfGenerator';
import { ArrowLeft } from 'lucide-react';
import { TopBarSlot } from './shell/TopBar';
import { ScreenHeader } from './shell/ScreenHeader';

interface HistoricoDashboardProps {
  /** Cargas already restricted to closed competencies (appSettings.cycles.lockedMonths). */
  cargas: CargaRecord[];
  /** Depósitos already restricted to closed competencies. */
  depositos: DepositoKlabinRecord[];
  lockedMonths: string[];
  produtos?: ProdutoRecord[];
  motoristas?: MotoristaRecord[];
  freightRatePerTon?: number;
  appSettings?: AppSettings;
  customLogo?: string;
  onEditCarga?: (record: CargaRecord) => void;
  onDeleteCarga: (id: string) => void;
  onUpdateCargaRecord: (record: CargaRecord) => void;
  onEditDeposito?: (record: DepositoKlabinRecord) => void;
  onDeleteDeposito: (id: string) => void;
  onUpdateDepositoRecord: (record: DepositoKlabinRecord) => void;
}

interface Competency {
  monthKey: string;
  cargas: CargaRecord[];
  depositos: DepositoKlabinRecord[];
  saldo: number;
}

export const HistoricoDashboard: React.FC<HistoricoDashboardProps> = ({
  cargas,
  depositos,
  lockedMonths,
  produtos = [],
  motoristas = [],
  freightRatePerTon = 15,
  appSettings,
  customLogo,
  onEditCarga,
  onDeleteCarga,
  onUpdateCargaRecord,
  onEditDeposito,
  onDeleteDeposito,
  onUpdateDepositoRecord,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);

  // Grouped strictly by appSettings.cycles.lockedMonths — the single source of truth
  // for what counts as a closed competency. Every record here already belongs to one.
  const competencies = useMemo<Competency[]>(() => {
    const months = [...(lockedMonths || [])].sort((a, b) => b.localeCompare(a));
    return months.map((monthKey) => {
      const monthCargas = cargas.filter((c) => (c.date || '').slice(0, 7) === monthKey);
      const monthDepositos = depositos.filter((d) => (d.date || '').slice(0, 7) === monthKey);
      const { saldo } = calcKlabinBalance({ cargas: monthCargas, depositos: monthDepositos });
      return { monthKey, cargas: monthCargas, depositos: monthDepositos, saldo };
    });
  }, [cargas, depositos, lockedMonths]);

  const selected = competencies.find((c) => c.monthKey === selectedMonth) || null;

  const handleGenerateCompetencyPdf = (competency: Competency) => {
    generateKlabinStatementPdf({
      cargas: competency.cargas,
      depositos: competency.depositos,
      appSettings,
      customLogo,
      periodLabel: formatMonthYearBR(competency.monthKey),
      periodKey: competency.monthKey,
    });
  };

  if (selected) {
    return (
      <div className="space-y-6">
        <TopBarSlot side="end">
          <button
            type="button"
            onClick={() => handleGenerateCompetencyPdf(selected)}
            className="capsule floating-surface"
            title="Gerar Extrato da Competência em PDF"
          >
            Gerar PDF da Competência
          </button>
        </TopBarSlot>

        <ScreenHeader
          before={
            <button type="button" onClick={() => setSelectedMonth(null)} className="text-action inline-flex items-center gap-1.5">
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Voltar ao Histórico
            </button>
          }
          title={formatMonthYearBR(selected.monthKey)}
          subtitle="Competência encerrada"
          stats={[{ label: 'Saldo da competência', value: formatBRL(selected.saldo), size: 'lg', tone: amountTone(selected.saldo, 'saldo') }]}
        />

        <TableCargas
          records={selected.cargas}
          searchTerm=""
          onEdit={onEditCarga}
          onDelete={onDeleteCarga}
          onAdd={() => {}}
          onUpdateRecord={onUpdateCargaRecord}
          produtos={produtos}
          lockedMonths={lockedMonths}
          motoristas={motoristas}
          freightRatePerTon={freightRatePerTon}
          readOnly
        />

        <TableDepositos
          records={selected.depositos}
          searchTerm=""
          onEdit={onEditDeposito || (() => {})}
          onDelete={onDeleteDeposito}
          onAdd={() => {}}
          lockedMonths={lockedMonths}
          readOnly
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ScreenHeader title="Histórico" />

      {competencies.length === 0 ? (
        <div className="sheet p-12 text-center text-fg-secondary">
          Nenhuma competência encerrada até o momento. Tranque um mês em Configurações → Ciclos
          para movê-lo automaticamente para o Histórico.
        </div>
      ) : (
        <div className="sheet overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr className="table-head">
                <th>Competência</th>
                <th className="num">Cargas</th>
                <th className="num">Depósitos</th>
                <th className="num">Saldo da competência</th>
              </tr>
            </thead>
            <tbody>
              {competencies.map((c) => (
                <tr key={c.monthKey} className="table-row cursor-pointer" onClick={() => setSelectedMonth(c.monthKey)}>
                  <td>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedMonth(c.monthKey);
                      }}
                      className="text-action text-fg capitalize"
                    >
                      {formatMonthYearBR(c.monthKey)}
                    </button>
                  </td>
                  <td className="num">{c.cargas.length}</td>
                  <td className="num">{c.depositos.length}</td>
                  <td className={`num ${amountToneClass(c.saldo, 'saldo')}`}>{formatBRL(c.saldo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
