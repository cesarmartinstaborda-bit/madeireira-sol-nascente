import React, { useMemo, useState } from 'react';
import { DollarSign, HardHat, Settings2, Wallet } from 'lucide-react';
import { MaoDeObraSettings, MaoDeObraTicketRecord, ProdutoRecord } from '../../types';
import { MaoDeObraTicketInput } from '../../hooks/useMaoDeObraHandlers';
import { sortByDateDescending } from '../../utils/dateSorting';
import { formatBRL, formatDateBR } from '../../utils/formatters';
import { buildOpenTicketsReport, filterTicketsByStatus, formatTons, sumMaoDeObra } from '../../utils/maoDeObra';
import { downloadOpenTicketsPng } from '../../utils/maoDeObraImage';
import { generateMaoDeObraOpenPdf } from '../../utils/pdf/maoDeObra';
import { ConfirmModal } from '../ConfirmModal';
import { CadastroPanel } from './CadastroPanel';
import { RevertTicketModal } from './RevertTicketModal';
import { TicketModal } from './TicketModal';
import { TicketsList, TicketStatusView } from './TicketsList';

type Tab = 'LANCAMENTOS' | 'CADASTRO';

interface MaoDeObraDashboardProps {
  tickets: MaoDeObraTicketRecord[];
  produtos: ProdutoRecord[];
  settings?: MaoDeObraSettings;
  companyName?: string;
  isDateLocked: (dateStr?: string) => boolean;
  onSaveTicket: (input: MaoDeObraTicketInput, editingId?: string) => string | null;
  onDeleteTicket: (id: string) => void;
  onSetTicketStatus: (id: string, status: 'PENDING' | 'PAID') => void;
  onUpdateSettings: (settings: MaoDeObraSettings) => void;
}

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const SummaryCard: React.FC<{ label: string; value: string; hint?: React.ReactNode; icon: React.ReactNode; tone: string }> = ({ label, value, hint, icon, tone }) => (
  <div className="glass-card p-4 flex items-center space-x-3">
    <div className={`p-2.5 bg-[#232832] ${tone} rounded-xl border border-[var(--graphite-border-subtle)]`}>{icon}</div>
    <div>
      <span className="text-[11px] font-bold uppercase text-slate-400 tracking-wider block">{label}</span>
      <span className={`text-lg font-bold font-mono ${tone}`}>{value}</span>
      {hint && <span className="text-[11px] text-slate-500 block">{hint}</span>}
    </div>
  </div>
);

export const MaoDeObraDashboard: React.FC<MaoDeObraDashboardProps> = (props) => {
  const { tickets, produtos, settings, isDateLocked } = props;
  const [tab, setTab] = useState<Tab>('LANCAMENTOS');
  const [view, setView] = useState<TicketStatusView>('PENDING');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<{ record?: MaoDeObraTicketRecord } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MaoDeObraTicketRecord | null>(null);
  const [pendingRevert, setPendingRevert] = useState<MaoDeObraTicketRecord | null>(null);
  const [notice, setNotice] = useState('');

  const sorted = useMemo(() => sortByDateDescending(tickets, (t) => t.date, (t) => t.createdAt), [tickets]);
  const pending = useMemo(() => filterTicketsByStatus(sorted, 'OPEN'), [sorted]);
  const paid = useMemo(() => filterTicketsByStatus(sorted, 'PAID'), [sorted]);
  const totals = sumMaoDeObra(sorted);
  const openReport = useMemo(() => buildOpenTicketsReport(sorted), [sorted]);

  const visible = useMemo(() => {
    const base = view === 'PAID' ? paid : pending;
    const term = normalize(search.trim());
    if (!term) return base;
    return base.filter((t) =>
      normalize([t.ticket || '', formatDateBR(t.date), t.date, t.isTora ? 'tora' : 'so mao de obra', t.notes || '', formatBRL(t.totalValue)].join(' ')).includes(term)
    );
  }, [view, paid, pending, search]);

  const handleImage = async () => {
    try {
      const done = await downloadOpenTicketsPng(openReport, props.companyName || 'Madeireira Sol Nascente');
      setNotice(done ? 'Imagem gerada.' : 'Não há lançamentos pendentes.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Não foi possível gerar a imagem.');
    }
  };
  const handlePdf = () => {
    try {
      setNotice(generateMaoDeObraOpenPdf(sorted) ? 'PDF gerado.' : 'Não há lançamentos pendentes.');
    } catch {
      setNotice('Não foi possível gerar o PDF.');
    }
  };

  const tabButton = (value: Tab, icon: React.ReactNode, text: string) => (
    <button type="button" onClick={() => setTab(value)} className={`mac-segmented-item ${tab === value ? 'mac-segmented-item-active' : ''}`}>
      {icon}
      <span>{text}</span>
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Totais">
        <SummaryCard
          label="Total"
          value={formatBRL(totals.total)}
          hint={<>{formatTons(totals.tons)} t · Mão de obra {formatBRL(totals.labor)} · Tora {formatBRL(totals.tora)}</>}
          icon={<Wallet className="w-5 h-5" />}
          tone="text-purple-400"
        />
        <SummaryCard label="Recebido" value={formatBRL(totals.paid)} icon={<DollarSign className="w-5 h-5" />} tone="text-emerald-400" />
        <SummaryCard label="A receber" value={formatBRL(totals.open)} icon={<DollarSign className="w-5 h-5" />} tone="text-amber-400" />
      </div>

      <div className="flex items-center justify-between border-b border-[var(--graphite-border-subtle)] pb-4">
        <div className="mac-segmented-control">
          {tabButton('LANCAMENTOS', <HardHat className="w-3.5 h-3.5" />, 'Lançamentos')}
          {tabButton('CADASTRO', <Settings2 className="w-3.5 h-3.5" />, 'Cadastro')}
        </div>
        <div className="hidden sm:block text-xs text-[var(--graphite-text-secondary)] font-medium">Módulo Mão de Obra</div>
      </div>

      {tab === 'CADASTRO' ? (
        <CadastroPanel settings={settings} produtos={produtos} onUpdateSettings={props.onUpdateSettings} />
      ) : (
        <TicketsList
          view={view}
          onViewChange={(v) => { setView(v); setSearch(''); setNotice(''); }}
          pendingCount={pending.length}
          paidCount={paid.length}
          openTotal={totals.open}
          search={search}
          onSearchChange={setSearch}
          records={visible}
          isDateLocked={isDateLocked}
          onNew={() => setModal({})}
          onEdit={(record) => setModal({ record })}
          onDelete={setPendingDelete}
          onPay={(record) => props.onSetTicketStatus(record.id, 'PAID')}
          onRevert={setPendingRevert}
          onImage={handleImage}
          onPdf={handlePdf}
          notice={notice}
        />
      )}

      {modal && (
        <TicketModal
          tickets={tickets}
          produtos={produtos}
          settings={settings}
          record={modal.record}
          onSubmit={(input) => props.onSaveTicket(input, modal.record?.id)}
          onClose={() => setModal(null)}
        />
      )}

      <RevertTicketModal
        ticket={pendingRevert}
        onCancel={() => setPendingRevert(null)}
        onConfirm={() => {
          const target = pendingRevert;
          setPendingRevert(null);
          if (target) props.onSetTicketStatus(target.id, 'PENDING');
        }}
      />

      <ConfirmModal
        isOpen={pendingDelete !== null}
        title="Excluir Lançamento"
        message="Tem certeza de que deseja excluir este lançamento de mão de obra? Esta ação será sincronizada."
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (target) props.onDeleteTicket(target.id);
        }}
      />
    </div>
  );
};
