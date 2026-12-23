import React, { useMemo, useState } from 'react';
import { TopBarSlot } from '../shell/TopBar';
import { ScreenHeader } from '../shell/ScreenHeader';
import { AppSettings, MaoDeObraSettings, MaoDeObraTicketRecord, ProdutoRecord } from '../../types';
import { MaoDeObraTicketInput } from '../../hooks/useMaoDeObraHandlers';
import { sortByDateDescending } from '../../utils/dateSorting';
import { formatBRL } from '../../utils/formatters';
import { buildOpenTicketsReport, filterTicketsByStatus, formatTons, sumMaoDeObra } from '../../utils/maoDeObra';
import { downloadOpenTicketsPng } from '../../utils/maoDeObraImage';
import { generateMaoDeObraOpenPdf } from '../../utils/pdf/maoDeObra';
import { dateSearchFields, matchesSearch } from '../../utils/searchText';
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
  /** Dados da empresa no cabeçalho do PDF. */
  appSettings?: AppSettings;
  isDateLocked: (dateStr?: string) => boolean;
  onSaveTicket: (input: MaoDeObraTicketInput, editingId?: string) => string | null;
  onDeleteTicket: (id: string) => void;
  onSetTicketStatus: (id: string, status: 'PENDING' | 'PAID') => void;
  onUpdateSettings: (settings: MaoDeObraSettings) => void;
}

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
    return base.filter((t) =>
      matchesSearch(search, [t.ticket, ...dateSearchFields(t.date), t.isTora ? 'Tora' : 'Só mão de obra', t.notes, formatBRL(t.totalValue)])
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
      setNotice(generateMaoDeObraOpenPdf(sorted, props.appSettings) ? 'PDF gerado.' : 'Não há lançamentos pendentes.');
    } catch {
      setNotice('Não foi possível gerar o PDF.');
    }
  };

  const tabButton = (value: Tab, text: string) => (
    <button type="button" onClick={() => setTab(value)} className={`segmented-item${tab === value ? ' segmented-item-active' : ''}`}>
      {text}
    </button>
  );

  const changeView = (v: TicketStatusView) => { setView(v); setSearch(''); setNotice(''); };
  const viewButton = (value: TicketStatusView, text: string) => (
    <button type="button" onClick={() => changeView(value)} className={`segmented-item${view === value ? ' segmented-item-active' : ''}`}>
      {text}
    </button>
  );

  return (
    <div>
      <TopBarSlot side="start">
        <div className="segmented floating-surface">
          {tabButton('LANCAMENTOS', 'Lançamentos')}
          {tabButton('CADASTRO', 'Cadastro')}
        </div>
        {tab === 'LANCAMENTOS' && (
          <div className="segmented floating-surface">
            {viewButton('PENDING', `Pendentes (${pending.length})`)}
            {viewButton('PAID', `Quitados (${paid.length})`)}
          </div>
        )}
      </TopBarSlot>

      {tab === 'LANCAMENTOS' && (
        <TopBarSlot side="end">
          <input
            type="search"
            aria-label="Buscar lançamentos"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={view === 'PAID' ? 'Buscar em quitados...' : 'Buscar em pendentes...'}
            className="search capsule-search floating-surface"
          />
          {view === 'PENDING' && (
            <>
              <button type="button" onClick={handleImage} disabled={pending.length === 0} className="capsule floating-surface disabled:opacity-40">
                Gerar imagem
              </button>
              <button type="button" onClick={handlePdf} disabled={pending.length === 0} className="capsule floating-surface disabled:opacity-40">
                Gerar PDF
              </button>
            </>
          )}
          <button type="button" onClick={() => setModal({})} className="capsule capsule-primary">
            Novo lançamento
          </button>
        </TopBarSlot>
      )}

      <ScreenHeader
        title="Mão de Obra"
        stats={[
          { label: 'A receber', value: formatBRL(totals.open), size: 'lg', testId: 'total-a-receber' },
          { label: 'Recebido', value: formatBRL(totals.paid), size: 'md' },
          { label: 'Total', value: formatBRL(totals.total), size: 'md' },
        ]}
        footnote={<>{formatTons(totals.tons)} t · Mão de obra {formatBRL(totals.labor)} · Tora {formatBRL(totals.tora)}</>}
      />

      {tab === 'CADASTRO' ? (
        <CadastroPanel settings={settings} produtos={produtos} onUpdateSettings={props.onUpdateSettings} />
      ) : (
        <TicketsList
          view={view}
          search={search}
          records={visible}
          isDateLocked={isDateLocked}
          onEdit={(record) => setModal({ record })}
          onDelete={setPendingDelete}
          onPay={(record) => props.onSetTicketStatus(record.id, 'PAID')}
          onRevert={setPendingRevert}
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
        title="Excluir lançamento"
        message={`${
          pendingDelete?.status === 'PAID'
            ? `Este lançamento já foi recebido: ${formatBRL(pendingDelete.totalValue)} sairão do total Recebido. `
            : ''
        }Tem certeza de que deseja excluir este lançamento de mão de obra? Esta ação será sincronizada.`}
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
