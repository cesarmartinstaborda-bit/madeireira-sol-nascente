import React, { useEffect, useState } from 'react';
import { CargaRecord, VendaRecord, MotoristaRecord, AppSettings } from '../types';
import { formatCurrency, formatNumber, formatDateBR, isMonthLocked, timestampToLocalDate } from '../utils/formatters';
import { Edit2, Trash2, AlertCircle, Lock, X } from 'lucide-react';
import { TopBarSlot } from './shell/TopBar';
import { Dialog } from './shell/Dialog';
import { ConfirmModal } from './ConfirmModal';
import { ScreenHeader } from './shell/ScreenHeader';
import { generateId } from '../utils/idGenerator';
import { findFreightGroup, getFreightGroupsByDriver, getFreightRecords, DriverFreightGroup, UnifiedFreightRecord } from '../utils/freightUtils';
import { generateDriverPendingPdf } from '../utils/pdfGenerator';
import { amountTone } from '../utils/amountColor';

interface TableMotoristasProps {
  cargas: CargaRecord[];
  vendas: VendaRecord[];
  motoristas: MotoristaRecord[];
  freightRatePerTon: number;
  searchTerm: string;
  onPayFreight: (driverKeyOrId: string, transactionKey?: string) => void;
  onRevertFreight: (driverKeyOrId: string) => void;
  onToggleSingleFreight: (type: 'CARGA' | 'VENDA', recordId: string, transactionKey?: string) => void;
  /** `false` = recusado: o formulário continua aberto. */
  onAddMotorista: (motorista: MotoristaRecord) => boolean | void;
  onUpdateMotorista: (motorista: MotoristaRecord) => boolean | void;
  onDeleteMotorista: (id: string) => void;
  lockedMonths?: string[];
  appSettings?: AppSettings;
  customLogo?: string;
  onSearchChange?: (term: string) => void;
  /** Diz qual aba está aberta (o botão CSV exporta o que ela mostra). */
  onTabShown?: (tab: 'Fretes_a_Pagar' | 'Fretes_Pagos' | 'Motoristas') => void;
}

export const TableMotoristas: React.FC<TableMotoristasProps> = ({
  cargas,
  vendas,
  motoristas,
  freightRatePerTon,
  searchTerm,
  onPayFreight,
  onRevertFreight,
  onToggleSingleFreight,
  onAddMotorista,
  onUpdateMotorista,
  onDeleteMotorista,
  lockedMonths = [],
  appSettings,
  customLogo,
  onSearchChange,
  onTabShown,
}) => {
  const [activeTab, setActiveTab] = useState<'FREIGHTS' | 'PAID_FREIGHTS' | 'DRIVERS'>('FREIGHTS');
  useEffect(() => {
    onTabShown?.(activeTab === 'DRIVERS' ? 'Motoristas' : activeTab === 'PAID_FREIGHTS' ? 'Fretes_Pagos' : 'Fretes_a_Pagar');
  }, [activeTab]);
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [editingDriver, setEditingDriver] = useState<MotoristaRecord | null>(null);
  const [pdfNotification, setPdfNotification] = useState<string | null>(null);
  // Ação esperando confirmação: conta inteira de um motorista ou um frete já pago.
  const [pendingAccount, setPendingAccount] = useState<{ driver: string; mode: 'PENDING' | 'PAID' } | null>(null);
  const [pendingRevert, setPendingRevert] = useState<{ type: 'CARGA' | 'VENDA'; id: string } | null>(null);

  // Form fields for new/edited driver
  const [driverName, setDriverName] = useState('');
  const [driverPlate, setDriverPlate] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverPixKey, setDriverPixKey] = useState('');
  const [driverStatus, setDriverStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const isLocked = (dateStr?: string) => {
    if (!dateStr || dateStr.length < 7 || !Array.isArray(lockedMonths)) return false;
    return lockedMonths.includes(dateStr.slice(0, 7));
  };

  const openDriverModal = (driver?: MotoristaRecord) => {
    if (driver) {
      setEditingDriver(driver);
      setDriverName(driver.name);
      setDriverPlate(driver.licensePlate);
      setDriverPhone(driver.phone || '');
      setDriverPixKey(driver.pixKey || '');
      setDriverStatus(driver.status || 'ACTIVE');
    } else {
      setEditingDriver(null);
      setDriverName('');
      setDriverPlate('');
      setDriverPhone('');
      setDriverPixKey('');
    }
    setShowDriverModal(true);
  };

  const handleSaveDriverModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverName.trim()) {
      alert('Informe o nome do motorista.');
      return;
    }

    let saved: boolean | void;
    if (editingDriver) {
      saved = onUpdateMotorista({
        ...editingDriver,
        name: driverName.trim(),
        licensePlate: driverPlate.trim(),
        phone: driverPhone.trim(),
        pixKey: driverPixKey.trim(),
        status: driverStatus,
      });
    } else {
      saved = onAddMotorista({
        id: generateId('drv'),
        name: driverName.trim(),
        licensePlate: driverPlate.trim(),
        phone: driverPhone.trim(),
        pixKey: driverPixKey.trim(),
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      });
    }
    if (saved !== false) setShowDriverModal(false);
  };

  // Group freights by unique driver using centralized freightUtils. The list is
  // split by payment status into two tabs: pending accounts and settled accounts.
  const pendingFreightGroups = React.useMemo(() => {
    return getFreightGroupsByDriver(
      {
        Cargas: cargas,
        Vendas: vendas,
        Motoristas: motoristas,
        appSettings: { freightRatePerTon },
      },
      searchTerm,
      'PENDING'
    );
  }, [cargas, vendas, motoristas, freightRatePerTon, searchTerm]);

  const paidFreightGroups = React.useMemo(() => {
    return getFreightGroupsByDriver(
      {
        Cargas: cargas,
        Vendas: vendas,
        Motoristas: motoristas,
        appSettings: { freightRatePerTon },
      },
      searchTerm,
      'PAID'
    );
  }, [cargas, vendas, motoristas, freightRatePerTon, searchTerm]);

  const openPaidFreightCount = React.useMemo(() => {
    return getFreightRecords({
      Cargas: cargas,
      Vendas: vendas,
      Motoristas: motoristas,
      appSettings: { freightRatePerTon },
    }).filter((record) => record.freightStatus === 'PAID' && !isMonthLocked(record.date, lockedMonths)).length;
  }, [cargas, vendas, motoristas, freightRatePerTon, lockedMonths]);

  // Header indicators: one pass over the unified freight records instead of three
  // full scans on every render (Firestore snapshot echoes and unrelated state
  // changes were re-running getFreightRecords 3x per render).
  const { grandTotalFreight, grandPendingFreight, grandPaidFreight } = React.useMemo(() => {
    const records = getFreightRecords({
      Cargas: cargas,
      Vendas: vendas,
      Motoristas: motoristas,
      appSettings: { freightRatePerTon },
    });
    let pending = 0;
    let paid = 0;
    for (const r of records) {
      const cost = Number(r.freightCost) || 0;
      if (r.freightStatus === 'PAID') paid += cost;
      else pending += cost;
    }
    return { grandTotalFreight: pending + paid, grandPendingFreight: pending, grandPaidFreight: paid };
  }, [cargas, vendas, motoristas, freightRatePerTon]);

  // A confirmação lê os grupos atuais, então quantidade e valor são os que serão gravados.
  const splitLocked = (group?: DriverFreightGroup) => {
    const open = (group?.records || []).filter((r) => !isMonthLocked(r.date, lockedMonths));
    return { open, lockedCount: (group?.records.length || 0) - open.length };
  };

  const runAccountAction = (driver: string, mode: 'PENDING' | 'PAID') =>
    mode === 'PAID' ? onRevertFreight(driver) : onPayFreight(driver);

  const requestAccountAction = (group: DriverFreightGroup, driver: string, mode: 'PENDING' | 'PAID') => {
    // Tudo em mês trancado: nada muda, a própria ação avisa o motivo.
    if (splitLocked(group).open.length === 0) runAccountAction(driver, mode);
    else setPendingAccount({ driver, mode });
  };

  const accountGroup = pendingAccount
    ? findFreightGroup(pendingAccount.mode === 'PAID' ? paidFreightGroups : pendingFreightGroups, pendingAccount.driver)
    : undefined;

  const accountMessage = () => {
    const { open, lockedCount } = splitLocked(accountGroup);
    const total = formatCurrency(open.reduce((acc, r) => acc + r.freightCost, 0));
    const count = `${open.length} ${open.length === 1 ? 'frete' : 'fretes'}`;
    const kept = lockedCount === 0 ? '' : lockedCount === 1
      ? ' 1 frete de mês trancado fica de fora.'
      : ` ${lockedCount} fretes de meses trancados ficam de fora.`;
    return pendingAccount?.mode === 'PAID'
      ? `Reverter ${count} de ${accountGroup?.driverKey}, total de ${total}, para pendente? As datas de pagamento serão perdidas.${kept}`
      : `Marcar ${count} de ${accountGroup?.driverKey}, total de ${total}, como pago?${kept}`;
  };

  const recordToRevert: UnifiedFreightRecord | undefined = pendingRevert
    ? paidFreightGroups.flatMap((g) => g.records).find((r) => r.type === pendingRevert.type && r.id === pendingRevert.id)
    : undefined;

  // Shared rendering for both freight tabs. `mode` only tweaks copy/affordances
  // that don't make sense in the other tab; the account grouping, totals and
  // per-record data all come straight from the status-filtered groups.
  const renderFreightGroups = (groups: DriverFreightGroup[], mode: 'PENDING' | 'PAID') => (
    <div className="space-y-3">
      {pdfNotification && (
        <div className="notice items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {pdfNotification}
          </span>
          <button type="button" onClick={() => setPdfNotification(null)} className="row-action" aria-label="Fechar aviso">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {groups.length === 0 ? (
        <div className="sheet p-12 text-center text-fg-secondary">
          {mode === 'PAID'
            ? 'Nenhum frete quitado encontrado.'
            : 'Nenhum lançamento de frete pendente encontrado.'}
        </div>
      ) : (
        groups.map((group) => {
          // Id de quem está no cadastro ou, sem cadastro, o texto do grupo.
          // Os dois apontam para este bloco inteiro (findFreightGroup).
          const driverIdentifier = group.motoristaObj?.id || group.driverKey;
          const contact = [
            group.motoristaObj?.phone,
            group.motoristaObj?.pixKey ? `Pix: ${group.motoristaObj.pixKey}` : '',
          ].filter(Boolean).join(' · ');
          return (
            <div key={group.groupKey} className="sheet overflow-hidden">
              <div className="sheet-group-header cursor-default hover:bg-transparent">
                <div className="min-w-0">
                  <h3 className="font-semibold">{group.driverKey}</h3>
                  {contact && <span className="cell-sub">{contact}</span>}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-small text-fg-secondary">{mode === 'PAID' ? 'Quitado' : 'Pendente'}</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(mode === 'PAID' ? group.paidFreightCost : group.pendingFreightCost)}
                  </span>

                  {mode === 'PENDING' && (
                    <button
                      type="button"
                      onClick={() => {
                        const success = generateDriverPendingPdf({
                          driver: {
                            id: group.driverId,
                            name: group.motoristaObj?.name || group.driverKey,
                            licensePlate: group.motoristaObj?.licensePlate,
                            driverKey: group.driverKey,
                          },
                          cargas,
                          vendas,
                          motoristas,
                          appSettings,
                          customLogo,
                        });
                        if (!success) {
                          setPdfNotification('Este motorista não possui fretes pendentes.');
                          setTimeout(() => setPdfNotification(null), 3500);
                        }
                      }}
                      className="btn-secondary"
                      title="Gerar demonstrativo de fretes em PDF"
                    >
                      Gerar PDF
                    </button>
                  )}

                  {mode === 'PENDING' ? (
                    <button type="button" onClick={() => requestAccountAction(group, driverIdentifier, mode)} className="btn-secondary">
                      Quitar Fretes Pendentes
                    </button>
                  ) : (
                    <button type="button" onClick={() => requestAccountAction(group, driverIdentifier, mode)} className="btn-secondary">
                      Reverter Quitação
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto border-t border-divider-strong">
                <table className="data-table">
                  <thead>
                    <tr className="table-head">
                      <th>Data</th>
                      <th>Tipo</th>
                      <th>Produto</th>
                      <th className="num">Ton</th>
                      <th className="num">Frete</th>
                      <th>Status</th>
                      <th className="center cell-actions">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.records.map((rec) => {
                      const locked = isLocked(rec.date);
                      const paid = rec.freightStatus === 'PAID';
                      return (
                        <tr key={`${rec.type}-${rec.id}`} className="table-row">
                          <td>
                            <div className="flex items-center gap-1.5">
                              {locked && <Lock className="w-3.5 h-3.5 text-fg-secondary" aria-label="Mês trancado" />}
                              <span className="tabular-nums">{formatDateBR(rec.date)}</span>
                            </div>
                          </td>
                          <td>{rec.type === 'CARGA' ? 'Carga' : 'Venda'}</td>
                          <td><span className="cell-clamp-2" title={rec.product || undefined}>{rec.product}</span></td>
                          <td className="num">{formatNumber(rec.tons, 2)}</td>
                          <td className="num">{formatCurrency(rec.freightCost)}</td>
                          <td>
                            {paid ? (
                              <>
                                Pago
                                {rec.freightPaidAt && <span className="cell-sub tabular-nums">{formatDateBR(timestampToLocalDate(rec.freightPaidAt))}</span>}
                              </>
                            ) : (
                              <span className="inline-flex items-center gap-2">
                                <span className="status-dot-warning" aria-hidden="true" />
                                Pendente
                              </span>
                            )}
                          </td>
                          <td className="center cell-actions">
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => paid ? setPendingRevert({ type: rec.type, id: rec.id }) : onToggleSingleFreight(rec.type, rec.id)}
                              className="text-action"
                            >
                              {mode === 'PAID' ? 'Reverter para pendente' : 'Marcar como pago'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })
      )}
    </div>
  );

  const tabButton = (tab: typeof activeTab, label: string) => (
    <button
      type="button"
      onClick={() => {
        // A aba Motoristas não tem campo de busca: a dos fretes não pode ficar escondida e filtrar na volta.
        if (tab === 'DRIVERS') onSearchChange?.('');
        setActiveTab(tab);
      }}
      className={`segmented-item${activeTab === tab ? ' segmented-item-active' : ''}`}
    >
      {label}
    </button>
  );

  return (
    <div>
      <TopBarSlot side="start">
        <div className="segmented floating-surface">
          {tabButton('FREIGHTS', 'Pendentes')}
          {tabButton('PAID_FREIGHTS', `Quitados (${openPaidFreightCount})`)}
          {tabButton('DRIVERS', `Motoristas (${motoristas.length})`)}
        </div>
      </TopBarSlot>

      <TopBarSlot side="end">
        {activeTab === 'DRIVERS' ? (
          <button type="button" onClick={() => openDriverModal()} className="capsule capsule-primary">
            Cadastrar Motorista
          </button>
        ) : (
          <input
            type="search"
            className="search capsule-search floating-surface"
            placeholder="Buscar"
            aria-label="Buscar"
            value={searchTerm}
            onChange={(e) => onSearchChange?.(e.target.value)}
          />
        )}
      </TopBarSlot>

      <ScreenHeader
        title="Gestão de Motoristas"
        stats={[
          { label: 'Fretes a pagar', value: formatCurrency(grandPendingFreight), size: 'lg', tone: amountTone(grandPendingFreight, 'devido') },
          { label: 'Total de fretes', value: formatCurrency(grandTotalFreight), size: 'md' },
          { label: 'Fretes quitados', value: formatCurrency(grandPaidFreight), size: 'md' },
        ]}
      />

      {activeTab === 'FREIGHTS' && renderFreightGroups(pendingFreightGroups, 'PENDING')}

      {activeTab === 'PAID_FREIGHTS' && renderFreightGroups(paidFreightGroups, 'PAID')}

      {activeTab === 'DRIVERS' && (
        <div className="sheet overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr className="table-head">
                <th>Nome do motorista</th>
                <th>Placa do veículo</th>
                <th>Telefone</th>
                <th>Chave Pix</th>
                <th>Status</th>
                <th className="center cell-actions">Ações</th>
              </tr>
            </thead>
            <tbody>
              {motoristas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="cell-empty">
                    Nenhum motorista cadastrado no sistema.
                  </td>
                </tr>
              ) : (
                motoristas.map((m) => {
                  const inactive = m.status === 'INACTIVE';
                  return (
                    <tr key={m.id} className={`table-row${inactive ? ' text-fg-secondary' : ''}`}>
                      <td><span className="cell-clamp-2 cell-clamp-wide" title={m.name}>{m.name}</span></td>
                      <td>{m.licensePlate}</td>
                      <td className={m.phone ? undefined : 'cell-secondary'}>{m.phone || '-'}</td>
                      <td className={m.pixKey ? undefined : 'cell-secondary'}>{m.pixKey || '-'}</td>
                      <td>{inactive ? 'Inativo' : 'Ativo'}</td>
                      <td className="center cell-actions">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openDriverModal(m)} className="row-action" title="Editar motorista">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => onDeleteMotorista(m.id)} className="row-action" title="Excluir motorista">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        isOpen={splitLocked(accountGroup).open.length > 0}
        title={pendingAccount?.mode === 'PAID' ? 'Reverter quitação dos fretes?' : 'Quitar fretes pendentes?'}
        message={accountMessage()}
        confirmLabel={pendingAccount?.mode === 'PAID' ? 'Reverter quitação' : 'Quitar fretes'}
        tone={pendingAccount?.mode === 'PAID' ? 'danger' : 'primary'}
        onClose={() => setPendingAccount(null)}
        onConfirm={() => {
          if (pendingAccount) runAccountAction(pendingAccount.driver, pendingAccount.mode);
          setPendingAccount(null);
        }}
      />

      <ConfirmModal
        isOpen={Boolean(recordToRevert)}
        title="Reverter frete para pendente?"
        message={recordToRevert
          ? `${recordToRevert.driverKey}: frete de ${formatDateBR(recordToRevert.date)}, ${formatCurrency(recordToRevert.freightCost)}, volta para pendente e a data de pagamento será perdida.`
          : ''}
        confirmLabel="Reverter frete"
        onClose={() => setPendingRevert(null)}
        onConfirm={() => {
          if (recordToRevert) onToggleSingleFreight(recordToRevert.type, recordToRevert.id);
          setPendingRevert(null);
        }}
      />

      {showDriverModal && (
        <Dialog
          title={editingDriver ? 'Editar cadastro de motorista' : 'Cadastrar novo motorista'}
          onCancel={() => setShowDriverModal(false)}
          onSubmit={handleSaveDriverModal}
          bodyClassName="space-y-4"
          footer={
            <>
              <button type="button" onClick={() => setShowDriverModal(false)} className="btn-secondary">
                Cancelar
              </button>
              <button type="submit" className="btn-primary">
                Salvar Motorista
              </button>
            </>
          }
        >
          <div>
            <label className="field-label">Nome Completo *</label>
            <input
              type="text"
              required
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder="Ex: João da Silva"
              className="field"
            />
          </div>

          <div>
            <label className="field-label">Placa do Veículo *</label>
            <input
              type="text"
              required
              value={driverPlate}
              onChange={(e) => setDriverPlate(e.target.value.toUpperCase())}
              placeholder="Ex: ABC-1234 ou ABC1D23"
              className="field"
            />
          </div>

          <div>
            <label className="field-label">Telefone / WhatsApp</label>
            <input
              type="text"
              value={driverPhone}
              onChange={(e) => setDriverPhone(e.target.value)}
              placeholder="Ex: (42) 99988-7766"
              className="field"
            />
          </div>

          <div>
            <label className="field-label">Chave Pix para Acertos</label>
            <input
              type="text"
              value={driverPixKey}
              onChange={(e) => setDriverPixKey(e.target.value)}
              placeholder="CPF, Telefone, E-mail ou Chave Aleatória"
              className="field"
            />
          </div>

          {/* Sem este campo, um motorista inativado não teria como voltar (a placa repetida é bloqueada). */}
          {editingDriver && (
            <div>
              <label className="field-label">Status do Motorista *</label>
              <select
                value={driverStatus}
                onChange={(e) => setDriverStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                className="field field-select"
              >
                <option value="ACTIVE">Ativo</option>
                <option value="INACTIVE">Inativo</option>
              </select>
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
};
