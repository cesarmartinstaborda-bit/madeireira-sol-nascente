import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileImage, FileText, HardHat, Scale, Settings2, Wallet } from 'lucide-react';
import { MaoDeObraSettings, MaoDeObraTicketRecord, ProdutoRecord } from '../../types';
import { MaoDeObraTicketInput } from '../../hooks/useMaoDeObraHandlers';
import { sortByDateDescending } from '../../utils/dateSorting';
import { formatBRL } from '../../utils/formatters';
import { buildOpenTicketsReport, filterTicketsByStatus, formatTons, sumMaoDeObra } from '../../utils/maoDeObra';
import { downloadOpenTicketsPng } from '../../utils/maoDeObraImage';
import { generateMaoDeObraOpenPdf } from '../../utils/pdf/maoDeObra';
import { ConfirmModal } from '../ConfirmModal';
import { CadastroPanel } from './CadastroPanel';
import { MAO_DE_OBRA_INPUT_CLASS, TicketForm } from './TicketForm';
import { TicketsTable } from './TicketsTable';

type Tab = 'LANCAMENTOS' | 'CADASTRO';
type StatusFilter = 'OPEN' | 'PAID' | 'ALL';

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

const SummaryCard: React.FC<{ label: string; value: string; hint?: string; icon: React.ReactNode; tone: string; highlight?: boolean }> = ({ label, value, hint, icon, tone, highlight }) => (
  <div className={`glass-card p-4 flex items-center space-x-3 ${highlight ? 'border border-amber-700/70' : ''}`}>
    <div className={`p-2.5 bg-[#232832] ${tone} rounded-xl border border-[var(--graphite-border-subtle)]`}>{icon}</div>
    <div>
      <span className="text-[11px] font-bold uppercase text-slate-400 tracking-wider block">{label}</span>
      <span className={`${highlight ? 'text-2xl' : 'text-lg'} font-bold font-mono ${tone}`}>{value}</span>
      {hint && <span className="text-[11px] text-slate-500 block">{hint}</span>}
    </div>
  </div>
);

export const MaoDeObraDashboard: React.FC<MaoDeObraDashboardProps> = (props) => {
  const { tickets, produtos, settings, isDateLocked } = props;
  const [tab, setTab] = useState<Tab>('LANCAMENTOS');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('OPEN');
  const [month, setMonth] = useState('');
  const [editing, setEditing] = useState<MaoDeObraTicketRecord | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MaoDeObraTicketRecord | null>(null);
  const [notice, setNotice] = useState('');

  const sorted = useMemo(() => sortByDateDescending(tickets, (t) => t.date, (t) => t.createdAt), [tickets]);
  const months = useMemo(() => Array.from(new Set(sorted.map((t) => t.date.slice(0, 7)))).sort().reverse(), [sorted]);
  const inMonth = useMemo(() => (month ? sorted.filter((t) => t.date.startsWith(month)) : sorted), [sorted, month]);
  const visible = useMemo(() => filterTicketsByStatus(inMonth, statusFilter), [inMonth, statusFilter]);

  // O painel acompanha o filtro de mês; "Total a receber" é sempre tudo que está em aberto.
  const totals = sumMaoDeObra(inMonth);
  const allOpen = sumMaoDeObra(filterTicketsByStatus(sorted, 'OPEN')).total;
  const openReport = useMemo(() => buildOpenTicketsReport(sorted), [sorted]);

  const handleImage = async () => {
    try {
      const done = await downloadOpenTicketsPng(openReport, props.companyName || 'Madeireira Sol Nascente');
      setNotice(done ? 'Imagem gerada.' : 'Não há lançamentos em aberto.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Não foi possível gerar a imagem.');
    }
  };
  const handlePdf = () => {
    try {
      setNotice(generateMaoDeObraOpenPdf(sorted) ? 'PDF gerado.' : 'Não há lançamentos em aberto.');
    } catch {
      setNotice('Não foi possível gerar o PDF.');
    }
  };

  const tabButton = (value: Tab, icon: React.ReactNode, text: string) => (
    <button onClick={() => setTab(value)} className={`mac-segmented-item ${tab === value ? 'mac-segmented-item-active' : ''}`}>
      {icon}
      <span>{text}</span>
    </button>
  );
  const filterButton = (value: StatusFilter, text: string) => (
    <button onClick={() => setStatusFilter(value)} className={`mac-segmented-item ${statusFilter === value ? 'mac-segmented-item-active' : ''}`}>
      <span>{text}</span>
    </button>
  );

  return (
    <div className="space-y-6">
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
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Totais">
            <SummaryCard label="Toneladas" value={`${formatTons(totals.tons)} t`} icon={<Scale className="w-5 h-5" />} tone="text-blue-400" />
            <SummaryCard label="Total" value={formatBRL(totals.total)} hint={`Mão de obra ${formatBRL(totals.labor)} · Tora ${formatBRL(totals.tora)}`} icon={<Wallet className="w-5 h-5" />} tone="text-emerald-400" />
            <SummaryCard label="Falta receber" value={formatBRL(totals.open)} hint={month ? 'No mês filtrado' : undefined} icon={<Wallet className="w-5 h-5" />} tone="text-amber-400" />
            <SummaryCard label="Total a receber" value={formatBRL(allOpen)} hint="Tudo em aberto, mão de obra e tora" icon={<Wallet className="w-5 h-5" />} tone="text-amber-300" highlight />
          </div>

          <div className="glass-card-static p-4">
            <TicketForm tickets={tickets} produtos={produtos} settings={settings} onSubmit={(input) => props.onSaveTicket(input)} />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="mac-segmented-control">
              {filterButton('OPEN', 'Em aberto')}
              {filterButton('PAID', 'Pagos')}
              {filterButton('ALL', 'Todos')}
            </div>
            <select aria-label="Filtrar por mês" value={month} onChange={(e) => setMonth(e.target.value)} className={`${MAO_DE_OBRA_INPUT_CLASS} max-w-[170px] text-xs`}>
              <option value="">Todos os meses</option>
              {months.map((m) => <option key={m} value={m}>{m.slice(5)}/{m.slice(0, 4)}</option>)}
            </select>
            <div className="ml-auto flex items-center gap-2">
              <button onClick={handleImage} disabled={openReport.rows.length === 0} className="mac-button-secondary inline-flex items-center gap-1.5 disabled:opacity-40">
                <FileImage className="w-3.5 h-3.5" /> Imagem em aberto
              </button>
              <button onClick={handlePdf} disabled={openReport.rows.length === 0} className="mac-button-secondary inline-flex items-center gap-1.5 disabled:opacity-40">
                <FileText className="w-3.5 h-3.5" /> PDF em aberto
              </button>
            </div>
          </div>
          {notice && <p role="status" className="text-[11px] text-slate-400">{notice}</p>}

          <TicketsTable
            title={statusFilter === 'OPEN' ? 'Em aberto' : statusFilter === 'PAID' ? 'Pagos' : 'Todos os lançamentos'}
            records={visible}
            isDateLocked={isDateLocked}
            onSetStatus={props.onSetTicketStatus}
            onEdit={setEditing}
            onDelete={setPendingDelete}
          />
        </div>
      )}

      {editing && createPortal(
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#181c23] rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-[var(--graphite-border-base)] max-h-[90vh] overflow-y-auto my-auto">
            <h3 className="text-base font-bold text-white mb-4">Editar Lançamento de Mão de Obra</h3>
            <TicketForm
              tickets={tickets}
              produtos={produtos}
              settings={settings}
              record={editing}
              onCancel={() => setEditing(null)}
              onSubmit={(input) => {
                const message = props.onSaveTicket(input, editing.id);
                if (!message) setEditing(null);
                return message;
              }}
            />
          </div>
        </div>,
        document.body
      )}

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
