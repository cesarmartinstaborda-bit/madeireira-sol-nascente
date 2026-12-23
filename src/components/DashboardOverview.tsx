import React, { useState } from 'react';
import { KlabinDatabase, TableType } from '../types';
import { formatBRL, formatNumber, formatDateBR, formatMonthYearBR, invoiceLabel, todayIsoDate } from '../utils/formatters';
import { getPendingFreightTotal, getPaidFreightTotal, getTotalFreight } from '../utils/freightUtils';
import { clientDisplayName } from '../utils/sales/clientDisplayName';
import { calcKlabinBalance, sumCargas } from '../utils/klabinBalance';
import { sortByDateDescending } from '../utils/dateSorting';
import { amountTone, amountToneClass, type AmountKind } from '../utils/amountColor';
import { Lock, Unlock } from 'lucide-react';
import { TopBarSlot } from './shell/TopBar';
import { ScreenHeader } from './shell/ScreenHeader';
import { ReportPdfButton } from './ReportPdfButton';
import { CycleConfirmDialog } from './CycleConfirmDialog';

interface DashboardOverviewProps {
  database: KlabinDatabase;
  onNavigate: (table: TableType) => void;
  lockedMonths?: string[];
  onToggleLockMonth: (monthStr: string) => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  database,
  onNavigate,
  lockedMonths = [],
  onToggleLockMonth,
}) => {
  const [activeViewMode, setActiveViewMode] = useState<'VISAO_GERAL' | 'FLUXO_CAIXA' | 'RESUMO_VOLUMES'>('VISAO_GERAL');
  // Mês esperando confirmação para trancar ou destrancar.
  const [pendingCycle, setPendingCycle] = useState<string | null>(null);

  // Calculations: todos os números do Painel contam todos os meses, trancados ou não.
  const totalVolumeTons = database.Cargas.reduce((acc, c) => acc + (Number(c.quantityTons) || 0), 0);
  const totalComprasVal = sumCargas(database.Cargas);
  const { totalDepositos, totalAbatido, saldo: saldoLiquidoKlabin } = calcKlabinBalance({
    cargas: database.Cargas,
    depositos: database.Depositos_Klabin,
  });

  // Unified Fretes metrics (Cargas + Vendas com frete a pagar)
  const totalFretesPending = getPendingFreightTotal(database);
  const totalFretesPaid = getPaidFreightTotal(database);
  const totalFretesGeral = getTotalFreight(database);

  // Vendas metrics
  const activeVendas = (database.Vendas || []).filter((v) => v.status !== 'CANCELLED');
  const totalVendasVal = activeVendas.reduce((acc, v) => acc + (Number(v.totalValue) || 0), 0);
  const totalVendasRecebidas = activeVendas
    .filter((v) => v.status === 'PAID')
    .reduce((acc, v) => acc + (Number(v.totalValue) || 0), 0);
  const totalVendasPendentes = totalVendasVal - totalVendasRecebidas;

  // Volume by Product
  const volumeByProduct = React.useMemo(() => {
    const map: Record<string, { tons: number; value: number }> = {};
    database.Cargas.forEach((c) => {
      const prod = c.product || 'Outros';
      if (!map[prod]) map[prod] = { tons: 0, value: 0 };
      map[prod].tons += Number(c.quantityTons) || 0;
      map[prod].value += Number(c.totalValue) || 0;
    });
    return Object.entries(map).sort((a, b) => b[1].tons - a[1].tons);
  }, [database.Cargas]);

  // Available months in dataset for Fechamento de Ciclo
  const availableMonths = React.useMemo(() => {
    const monthSet = new Set<string>();
    database.Cargas.forEach((c) => {
      if (c.date && c.date.length >= 7) monthSet.add(c.date.slice(0, 7));
    });
    database.Depositos_Klabin.forEach((d) => {
      if (d.date && d.date.length >= 7) monthSet.add(d.date.slice(0, 7));
    });
    (database.Vendas || []).forEach((v) => {
      if (v.date && v.date.length >= 7) monthSet.add(v.date.slice(0, 7));
    });

    const currentMonth = todayIsoDate().slice(0, 7);
    monthSet.add(currentMonth);

    return Array.from(monthSet).sort().reverse();
  }, [database]);

  // Recent activity combined
  const recentMovements = React.useMemo(() => {
    const list: Array<{
      id: string;
      date: string;
      title: string;
      subtitle: string;
      value: number;
      type: 'CARGA' | 'DEPOSITO' | 'VENDA';
      createdAt?: string;
    }> = [];

    database.Cargas.forEach((c) => {
      list.push({
        id: c.id,
        date: c.date,
        title: `Carga: ${c.supplier || 'Fornecedor'} (${c.product || 'Madeira'})`,
        subtitle: `${formatNumber(c.quantityTons, 2)} Ton${c.invoiceNumber ? ` - ${invoiceLabel(c.invoiceNumber)}` : ''}`,
        value: Number(c.totalValue) || 0,
        type: 'CARGA',
      });
    });

    database.Depositos_Klabin.forEach((d) => {
      list.push({
        id: d.id,
        date: d.date,
        title: 'Depósito / Adiantamento Klabin',
        subtitle: d.notes || 'Entrada Financeira',
        value: Number(d.value) || 0,
        type: 'DEPOSITO',
      });
    });

    (database.Vendas || []).forEach((v) => {
      if (v.status === 'CANCELLED') return;
      list.push({
        id: v.id,
        date: v.date,
        title: `Venda Direta: ${clientDisplayName(v, database.Clientes)}`,
        subtitle: `${v.product} (${formatNumber(v.quantity, 2)} ${v.unitOfMeasure || 'ton'})`,
        value: Number(v.totalValue) || 0,
        type: 'VENDA',
        createdAt: v.createdAt,
      });
    });

    return sortByDateDescending(list, (record) => record.date, (record) => record.createdAt).slice(0, 8);
  }, [database]);

  const viewButton = (mode: typeof activeViewMode, label: string) => (
    <button
      type="button"
      onClick={() => setActiveViewMode(mode)}
      className={`segmented-item${activeViewMode === mode ? ' segmented-item-active' : ''}`}
    >
      {label}
    </button>
  );

  const cashLine = (label: string, value: number, attention = false, kind?: AmountKind) => (
    <div className="flex items-center justify-between gap-3">
      <span className="inline-flex items-center gap-2 text-fg-secondary">
        {attention && <span className="status-dot-warning" aria-hidden="true" />}
        {label}
      </span>
      <span className={`tabular-nums ${kind ? amountToneClass(value, kind) : ''}`}>{formatBRL(value)}</span>
    </div>
  );

  const cashColumn = (title: string, total: number, lines: React.ReactNode, kind?: AmountKind) => (
    <div className="p-6 space-y-3">
      <div className="text-small text-fg-secondary">{title}</div>
      <div className={`stat-value-sm ${kind ? amountToneClass(total, kind) : ''}`}>{formatBRL(total)}</div>
      <div className="space-y-1.5 pt-3 border-t border-divider">{lines}</div>
    </div>
  );

  return (
    <div className="space-y-6">
      <TopBarSlot side="start">
        <div className="segmented floating-surface">
          {viewButton('VISAO_GERAL', 'Visão integrada')}
          {viewButton('FLUXO_CAIXA', 'Demonstrativo de caixa')}
          {viewButton('RESUMO_VOLUMES', 'Volumes por madeira')}
        </div>
      </TopBarSlot>

      <TopBarSlot side="end">
        <ReportPdfButton database={database} />
        <button type="button" onClick={() => onNavigate('Clientes_Produtos')} className="capsule floating-surface">
          Clientes & Produtos
        </button>
        <button type="button" onClick={() => onNavigate('Klabin')} className="capsule capsule-primary">
          Klabin
        </button>
      </TopBarSlot>

      <ScreenHeader
        title="Painel Consolidado"
        stats={[{ label: 'Saldo livre', value: formatBRL(saldoLiquidoKlabin), size: 'lg', tone: amountTone(saldoLiquidoKlabin, 'saldo') }]}
        sections={[
          {
            label: 'Klabin',
            onOpen: () => onNavigate('Klabin'),
            openLabel: 'Abrir Klabin',
            items: [
              { label: 'Depósitos', value: formatBRL(totalDepositos), size: 'md' },
              { label: 'Total de cargas', value: formatBRL(totalComprasVal), size: 'md' },
              { label: 'Abatido', value: formatBRL(totalAbatido), size: 'md' },
            ],
          },
          {
            label: 'Fretes',
            onOpen: () => onNavigate('Motoristas'),
            openLabel: 'Abrir Gestão de Motoristas',
            items: [
              { label: 'Fretes a pagar', value: formatBRL(totalFretesPending), size: 'md', tone: amountTone(totalFretesPending, 'devido') },
              { label: 'Fretes quitados', value: formatBRL(totalFretesPaid), size: 'md' },
            ],
          },
          {
            label: 'Volume',
            onOpen: () => onNavigate('Klabin'),
            openLabel: 'Abrir Klabin',
            items: [
              { label: 'Volume florestal', value: `${formatNumber(totalVolumeTons, 2)} Ton`, size: 'md' },
              { label: 'Cargas lançadas', value: String(database.Cargas.length), size: 'md' },
            ],
          },
        ]}
        footnote={`${database.Depositos_Klabin.length} ${database.Depositos_Klabin.length === 1 ? 'adiantamento creditado' : 'adiantamentos creditados'}`}
      />

      {activeViewMode === 'FLUXO_CAIXA' && (
        <div className="sheet overflow-hidden">
          <h2 className="sheet-heading">Demonstrativo consolidado de fluxo de caixa</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-divider">
            {cashColumn('Entradas totais', totalDepositos + totalVendasRecebidas, (
              <>
                {cashLine('Depósitos Klabin', totalDepositos)}
                {cashLine('Vendas quitadas', totalVendasRecebidas)}
              </>
            ))}
            {cashColumn('Saídas e abatimentos', totalAbatido + totalFretesPaid, (
              <>
                {cashLine('Cargas abatidas', totalAbatido)}
                {cashLine('Fretes pagos', totalFretesPaid)}
              </>
            ))}
            <div className="divide-y divide-divider">
              {cashColumn('Compromissos pendentes', totalFretesPending,
                cashLine('Fretes a pagar', totalFretesPending, totalFretesPending > 0, 'devido'),
                'devido')}
              {cashColumn('Valores a entrar', totalVendasPendentes,
                cashLine('Vendas a receber', totalVendasPendentes, totalVendasPendentes > 0))}
            </div>
          </div>
        </div>
      )}

      {activeViewMode === 'RESUMO_VOLUMES' && (
        <div className="sheet overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr className="table-head">
                <th>Produto / madeira</th>
                <th className="num">Volume (ton)</th>
                <th className="num">% volume</th>
                <th className="num">Valor total (R$)</th>
                <th className="num">Preço médio / ton</th>
              </tr>
            </thead>
            <tbody>
              {volumeByProduct.length === 0 && (
                <tr>
                  <td colSpan={5} className="cell-empty">Nenhuma carga cadastrada.</td>
                </tr>
              )}
              {volumeByProduct.map(([prod, stats]) => {
                const pct = totalVolumeTons > 0 ? (stats.tons / totalVolumeTons) * 100 : 0;
                const avgPrice = stats.tons > 0 ? stats.value / stats.tons : 0;

                return (
                  <tr key={prod} className="table-row">
                    <td><span className="cell-clamp-2" title={prod}>{prod}</span></td>
                    <td className="num">{formatNumber(stats.tons, 2)} Ton</td>
                    <td className="num cell-secondary">{formatNumber(pct, 1)}%</td>
                    <td className="num">{formatBRL(stats.value)}</td>
                    <td className="num">{formatBRL(avgPrice)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="sheet overflow-hidden">
          <h2 className="sheet-heading">Fechamento de competências</h2>
          <p className="px-4 pt-3 pb-2 text-small text-fg-secondary">
            Tranque meses encerrados para proteger cargas, depósitos, vendas e fretes contra alterações. O saldo do mês, positivo ou negativo, passa para o mês seguinte.
          </p>
          <div className="max-h-60 overflow-y-auto divide-y divide-divider">
            {availableMonths.map((m) => {
              const isLocked = Array.isArray(lockedMonths) && lockedMonths.includes(m);

              return (
                <div key={m} className="flex items-center justify-between px-4 py-2.5">
                  <span>{formatMonthYearBR(m)}</span>
                  <button type="button" onClick={() => setPendingCycle(m)} className="state-toggle">
                    {isLocked ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-fg-secondary" aria-hidden="true" />
                        <span>Trancado</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5 text-fg-secondary" aria-hidden="true" />
                        <span>Aberto</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-2 sheet overflow-hidden">
          <h2 className="sheet-heading">Últimas movimentações operacionais</h2>
          <div className="divide-y divide-divider">
            {recentMovements.length === 0 ? (
              <div className="py-8 text-center text-fg-secondary">Nenhuma movimentação cadastrada.</div>
            ) : (
              recentMovements.map((mov) => (
                <div key={mov.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <span className="block truncate">{mov.title}</span>
                    <span className="cell-sub truncate">{mov.subtitle}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="block tabular-nums">{formatBRL(mov.value)}</span>
                    <span className="cell-sub tabular-nums">{formatDateBR(mov.date)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {pendingCycle && (
        <CycleConfirmDialog
          mode={lockedMonths.includes(pendingCycle) ? 'UNLOCK' : 'LOCK'}
          monthKey={pendingCycle}
          onCancel={() => setPendingCycle(null)}
          onConfirm={() => {
            onToggleLockMonth(pendingCycle);
            setPendingCycle(null);
          }}
        />
      )}
    </div>
  );
};
