import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { MaoDeObraLaborRate, MaoDeObraSettings, ProdutoRecord } from '../../types';
import { formatBRL, formatBRLCurrencyInput, parseBRLCurrency } from '../../utils/formatters';
import { getLaborRates } from '../../utils/maoDeObra';
import { MAO_DE_OBRA_INPUT_CLASS } from './TicketModal';

interface CadastroPanelProps {
  settings?: MaoDeObraSettings;
  produtos: ProdutoRecord[];
  onUpdateSettings: (settings: MaoDeObraSettings) => void;
}

interface RateRow { from: string; rate: string }

const toRows = (rates: MaoDeObraLaborRate[]): RateRow[] => rates.map((r) => ({ from: r.from, rate: formatBRLCurrencyInput(r.ratePerTon) }));

export const CadastroPanel: React.FC<CadastroPanelProps> = ({ settings, produtos, onUpdateSettings }) => {
  const [clientName, setClientName] = useState(settings?.clientName || '');
  const [toraProductId, setToraProductId] = useState(settings?.toraProductId || '');
  const [rows, setRows] = useState<RateRow[]>(() => toRows(getLaborRates(settings)));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setClientName(settings?.clientName || '');
    setToraProductId(settings?.toraProductId || '');
    setRows(toRows(getLaborRates(settings)));
  }, [settings]);

  const tora = produtos.find((p) => p.id === toraProductId);
  const label = 'block text-slate-300 font-semibold mb-1';

  const updateRow = (index: number, patch: Partial<RateRow>) => {
    setSaved(false);
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const laborRates: MaoDeObraLaborRate[] = [];
    for (const row of rows) {
      const ratePerTon = parseBRLCurrency(row.rate);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.from) || !Number.isFinite(ratePerTon) || ratePerTon < 0) {
        setError('Preencha a data de início e um valor válido em todas as faixas de mão de obra.');
        return;
      }
      laborRates.push({ from: row.from, ratePerTon });
    }
    if (laborRates.length === 0) {
      setError('Mantenha pelo menos uma faixa de mão de obra.');
      return;
    }
    if (new Set(laborRates.map((r) => r.from)).size !== laborRates.length) {
      setError('Duas faixas não podem começar na mesma data.');
      return;
    }
    setError('');
    onUpdateSettings({
      clientName: clientName.trim(),
      toraProductId: toraProductId || null,
      laborRates: laborRates.sort((a, b) => a.from.localeCompare(b.from)),
    });
    setSaved(true);
  };

  return (
    <form onSubmit={handleSave} className="glass-card-static p-4 space-y-5 text-xs max-w-2xl" aria-label="Cadastro da mão de obra">
      <div>
        <label htmlFor="mob-cfg-cliente" className={label}>Cliente</label>
        <input id="mob-cfg-cliente" type="text" value={clientName} onChange={(e) => { setClientName(e.target.value); setSaved(false); }} placeholder="Nome do cliente" className={MAO_DE_OBRA_INPUT_CLASS} />
        <p className="text-[11px] text-slate-500 mt-1">Fixo: é copiado para cada lançamento novo, sem escolher a cada vez.</p>
      </div>

      <div>
        <label htmlFor="mob-cfg-tora" className={label}>Produto Tora (catálogo)</label>
        <select id="mob-cfg-tora" value={toraProductId} onChange={(e) => { setToraProductId(e.target.value); setSaved(false); }} className={MAO_DE_OBRA_INPUT_CLASS}>
          <option value="">Nenhum</option>
          {produtos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <p className="text-[11px] text-slate-500 mt-1">
          {tora
            ? `Preço da tora hoje: ${formatBRL(tora.referencePrice)}/t (preço de referência do produto). Ele é gravado em cada lançamento Tora na hora de criar.`
            : 'Sem produto Tora não é possível marcar lançamentos como Tora.'}
        </p>
      </div>

      <div>
        <span className={label}>Mão de obra por tonelada (vigência por data)</span>
        <div className="space-y-2">
          {rows.map((row, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-slate-400 w-16">A partir de</span>
              <input type="date" aria-label="Início da vigência" value={row.from} onChange={(e) => updateRow(i, { from: e.target.value })} className={`${MAO_DE_OBRA_INPUT_CLASS} max-w-[170px]`} />
              <input type="text" inputMode="decimal" aria-label="Valor por tonelada" value={row.rate} onChange={(e) => updateRow(i, { rate: e.target.value })} className={`${MAO_DE_OBRA_INPUT_CLASS} max-w-[130px] font-mono`} />
              <span className="text-slate-500">/t</span>
              <button type="button" disabled={rows.length === 1} onClick={() => { setRows((prev) => prev.filter((_, idx) => idx !== i)); setSaved(false); }} className="p-1 text-slate-400 hover:text-rose-400 disabled:opacity-30" title="Remover faixa">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => { setRows((prev) => [...prev, { from: '', rate: '' }]); setSaved(false); }} className="mt-2 inline-flex items-center gap-1 text-[11px] text-blue-400 hover:underline">
          <Plus className="w-3 h-3" /> Nova faixa
        </button>
        <p className="text-[11px] text-slate-500 mt-1">O valor vale pela data do ticket. Lançamentos antigos guardam o preço da época e nunca mudam.</p>
      </div>

      {error && <p role="alert" className="text-[11px] font-semibold text-rose-400">{error}</p>}
      {saved && <p role="status" className="text-[11px] font-semibold text-emerald-400">Cadastro salvo.</p>}
      <div className="flex justify-end">
        <button type="submit" className="mac-button-primary">Salvar cadastro</button>
      </div>
    </form>
  );
};
