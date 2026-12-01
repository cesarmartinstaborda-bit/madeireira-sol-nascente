import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Save, X } from 'lucide-react';
import { MaoDeObraSettings, MaoDeObraTicketRecord, ProdutoRecord } from '../../types';
import { MaoDeObraTicketInput } from '../../hooks/useMaoDeObraHandlers';
import { formatBRL, formatBRLCurrencyInput, formatDateBR, parseBRLCurrency } from '../../utils/formatters';
import {
  calcMaoDeObraTotal,
  computeTicketPricing,
  findDuplicateTicket,
  formatDecimalInput,
  formatTons,
  parseDecimalBR,
  repriceTicketForEdit,
} from '../../utils/maoDeObra';

export const MAO_DE_OBRA_INPUT_CLASS =
  'w-full px-3 py-2 bg-[#12151a] border border-[var(--graphite-border-base)] rounded-xl text-white focus:outline-none focus:border-[var(--graphite-accent-blue)]';

interface TicketModalProps {
  tickets: MaoDeObraTicketRecord[];
  produtos: ProdutoRecord[];
  settings?: MaoDeObraSettings;
  /** Lançamento em edição; ausente = lançamento novo. */
  record?: MaoDeObraTicketRecord;
  /** Devolve a mensagem de erro, ou `null` quando salvou. */
  onSubmit: (input: MaoDeObraTicketInput) => string | null;
  onClose: () => void;
}

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const label = 'block text-slate-300 font-semibold mb-1';

export const TicketModal: React.FC<TicketModalProps> = ({ tickets, produtos, settings, record, onSubmit, onClose }) => {
  const isEdit = Boolean(record);
  const [date, setDate] = useState(record?.date || todayIso());
  const [isTora, setIsTora] = useState(record?.isTora ?? false);
  const [ticket, setTicket] = useState(record?.ticket || '');
  const [quantityText, setQuantityText] = useState(record ? formatDecimalInput(record.quantityTons, 3) : '');
  const [priceText, setPriceText] = useState('');
  // O valor/t só é "manual" depois que o usuário mexe no campo e o número difere do automático.
  const [priceTouched, setPriceTouched] = useState(false);
  const [notes, setNotes] = useState(record?.notes || '');
  const [error, setError] = useState('');
  const firstRef = useRef<HTMLInputElement>(null);

  // Rótulos da lista de tipo: valores de cada tipo para a data escolhida.
  const options = useMemo(() => {
    const only = computeTicketPricing({ date, isTora: false, settings, produtos });
    const withTora = computeTicketPricing({ date, isTora: true, settings, produtos });
    return {
      only: `Só mão de obra · ${formatBRL(only.pricing ? only.pricing.pricePerTon : 0)}/ton`,
      tora: withTora.pricing ? `Tora + mão de obra · ${formatBRL(withTora.pricing.pricePerTon)}/ton` : 'Tora + mão de obra · defina o produto Tora no Cadastro',
    };
  }, [date, settings, produtos]);

  // Preço automático do tipo escolhido; em edição segue a regra de edição (data e peso não recalculam).
  const auto = useMemo(
    () =>
      record
        ? repriceTicketForEdit(record, { isTora, manualPricePerTon: null }, settings, produtos)
        : computeTicketPricing({ date, isTora, manualPricePerTon: null, settings, produtos }),
    [record, isTora, date, settings, produtos]
  );

  const typedPrice = priceTouched ? parseBRLCurrency(priceText) : NaN;
  const manualPrice =
    priceTouched && Number.isFinite(typedPrice) && auto.pricing && Math.round(typedPrice * 100) !== Math.round(auto.pricing.pricePerTon * 100)
      ? typedPrice
      : null;
  const priceInvalid = priceTouched && priceText.trim() !== '' && !Number.isFinite(typedPrice);
  const priceEmpty = priceTouched && priceText.trim() === '';

  const pricing = useMemo(
    () =>
      record
        ? repriceTicketForEdit(record, { isTora, manualPricePerTon: manualPrice }, settings, produtos)
        : computeTicketPricing({ date, isTora, manualPricePerTon: manualPrice, settings, produtos }),
    [record, isTora, manualPrice, date, settings, produtos]
  );

  const parsedQty = parseDecimalBR(quantityText);
  const tons = parsedQty !== null && !Number.isNaN(parsedQty) && parsedQty > 0 ? parsedQty : null;
  const total = tons !== null && pricing.pricing ? calcMaoDeObraTotal(tons, pricing.pricing.pricePerTon) : null;

  const duplicate = findDuplicateTicket(tickets, ticket, record?.id);
  const blockMessage = duplicate
    ? `Já existe um lançamento com o ticket ${ticket.trim()} (${formatDateBR(duplicate.date)}).`
    : priceInvalid || priceEmpty
      ? 'Informe um valor por tonelada válido.'
      : !pricing.ok
        ? pricing.error
        : '';

  const shownPrice = priceTouched ? priceText : auto.pricing ? formatBRLCurrencyInput(auto.pricing.pricePerTon) : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (blockMessage) return;
    if (tons === null) {
      setError('Informe a quantidade em toneladas.');
      return;
    }
    const message = onSubmit({
      date,
      ticket: ticket.trim() || null,
      // O peso em kg só sobrevive se a quantidade não foi alterada.
      weightKg: record && record.weightKg !== null && record.quantityTons === tons ? record.weightKg : null,
      quantityTons: tons,
      isTora,
      notes: notes.trim() || null,
      manualPricePerTon: manualPrice,
    });
    if (message) {
      setError(message);
      return;
    }
    onClose();
  };

  const node = (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div role="dialog" aria-label={isEdit ? 'Editar Lançamento de Mão de Obra' : 'Novo Lançamento de Mão de Obra'} className="bg-[#181c23] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[var(--graphite-border-base)] max-h-[90vh] overflow-y-auto my-auto">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--graphite-border-subtle)]">
          <h3 className="text-base font-bold text-white">{isEdit ? 'Editar Lançamento de Mão de Obra' : 'Novo Lançamento de Mão de Obra'}</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1 text-slate-400 hover:text-white rounded-lg transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label htmlFor="mob-data" className={label}>Data do Lançamento *</label>
            <input id="mob-data" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={MAO_DE_OBRA_INPUT_CLASS} />
          </div>

          <div>
            <label htmlFor="mob-tipo" className={label}>Tipo *</label>
            <select id="mob-tipo" value={isTora ? 'TORA' : 'MO'} onChange={(e) => { setIsTora(e.target.value === 'TORA'); setPriceTouched(false); setPriceText(''); setError(''); }} className={`${MAO_DE_OBRA_INPUT_CLASS} font-medium`}>
              <option value="MO">{options.only}</option>
              <option value="TORA">{options.tora}</option>
            </select>
          </div>

          <div>
            <label htmlFor="mob-ticket" className={label}>Ticket (opcional)</label>
            <input
              id="mob-ticket"
              ref={firstRef}
              type="text"
              value={ticket}
              onChange={(e) => { setTicket(e.target.value); setError(''); }}
              placeholder="Número do ticket de pesagem"
              className={`${MAO_DE_OBRA_INPUT_CLASS} font-mono ${duplicate ? 'border-rose-500' : ''}`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="mob-qtd" className={label}>Quantidade (Toneladas) *</label>
              <input
                id="mob-qtd"
                type="text"
                inputMode="decimal"
                required
                value={quantityText}
                onChange={(e) => { setQuantityText(e.target.value); setError(''); }}
                placeholder="Ex: 17,46"
                className={`${MAO_DE_OBRA_INPUT_CLASS} font-bold font-mono`}
              />
            </div>
            <div>
              <label htmlFor="mob-valor" className={label}>Valor por Tonelada (R$) *</label>
              <input
                id="mob-valor"
                type="text"
                inputMode="decimal"
                required
                value={shownPrice}
                onChange={(e) => { setPriceText(e.target.value); setPriceTouched(true); setError(''); }}
                className={`${MAO_DE_OBRA_INPUT_CLASS} font-bold font-mono`}
              />
            </div>
          </div>

          <div className="p-3 bg-[var(--graphite-surface-2)] border border-[var(--graphite-border-subtle)] rounded-xl flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-300">
              Total do lançamento{tons !== null && pricing.pricing ? ` (${formatTons(tons)} t × ${formatBRL(pricing.pricing.pricePerTon)})` : ' (Qtd × R$/Ton)'}:
            </span>
            <span className="text-sm font-black text-emerald-400 font-mono" aria-live="polite">{formatBRL(total ?? 0)}</span>
          </div>

          <div>
            <label htmlFor="mob-obs" className={label}>Observações (opcional)</label>
            <textarea id="mob-obs" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className={MAO_DE_OBRA_INPUT_CLASS} />
          </div>

          {(blockMessage || error) && <p role="alert" className="text-[11px] font-semibold text-rose-400">{blockMessage || error}</p>}

          <div className="pt-3 flex items-center justify-end space-x-2 border-t border-[var(--graphite-border-subtle)]">
            <button type="button" onClick={onClose} className="mac-button-secondary">Cancelar</button>
            <button type="submit" disabled={Boolean(blockMessage)} className="mac-button-primary disabled:opacity-40 disabled:cursor-not-allowed">
              <Save className="w-4 h-4" />
              <span>Salvar lançamento</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
};
