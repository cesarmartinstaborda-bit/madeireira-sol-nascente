import React, { useMemo, useRef, useState } from 'react';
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
  weightKgToTons,
} from '../../utils/maoDeObra';

export const MAO_DE_OBRA_INPUT_CLASS =
  'w-full px-3 py-2 bg-[#12151a] border border-[var(--graphite-border-base)] rounded-xl text-white focus:outline-none focus:border-[var(--graphite-accent-blue)]';

interface TicketFormProps {
  tickets: MaoDeObraTicketRecord[];
  produtos: ProdutoRecord[];
  settings?: MaoDeObraSettings;
  /** Lançamento em edição; ausente = lançamento novo. */
  record?: MaoDeObraTicketRecord;
  /** Devolve a mensagem de erro, ou `null` quando salvou. */
  onSubmit: (input: MaoDeObraTicketInput) => string | null;
  onCancel?: () => void;
}

type QuantityUnit = 'KG' | 'T';

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const TicketForm: React.FC<TicketFormProps> = ({ tickets, produtos, settings, record, onSubmit, onCancel }) => {
  const isEdit = Boolean(record);
  const idSuffix = record?.id || 'novo';
  const [date, setDate] = useState(record?.date || todayIso());
  const [ticket, setTicket] = useState(record?.ticket || '');
  const [unit, setUnit] = useState<QuantityUnit>(record && record.weightKg === null ? 'T' : 'KG');
  const [quantityText, setQuantityText] = useState(
    record ? (record.weightKg !== null ? formatDecimalInput(record.weightKg, 0) : formatDecimalInput(record.quantityTons, 3)) : ''
  );
  const [isTora, setIsTora] = useState(record?.isTora ?? false);
  const [paid, setPaid] = useState(record?.status === 'PAID');
  const [priceText, setPriceText] = useState('');
  // Em lançamento novo o campo só vale se o usuário digitar; na edição, só se ele mudar o valor gravado.
  const [priceTouched, setPriceTouched] = useState(false);
  const [error, setError] = useState('');
  const ticketRef = useRef<HTMLInputElement>(null);

  const quantity = useMemo(() => {
    const value = parseDecimalBR(quantityText);
    if (value === null || Number.isNaN(value) || value <= 0) return { tons: null as number | null, kg: null as number | null };
    return unit === 'KG' ? { tons: weightKgToTons(value), kg: Math.round(value) } : { tons: value, kg: null };
  }, [quantityText, unit]);

  const manualPrice = priceTouched && priceText.trim() ? parseBRLCurrency(priceText) : null;

  const pricing = useMemo(
    () =>
      record
        ? repriceTicketForEdit(record, { isTora, manualPricePerTon: manualPrice }, settings, produtos)
        : computeTicketPricing({ date, isTora, manualPricePerTon: manualPrice, settings, produtos }),
    [record, isTora, manualPrice, settings, produtos, date]
  );

  const duplicate = findDuplicateTicket(tickets, ticket, record?.id);
  const total = pricing.ok && quantity.tons !== null ? calcMaoDeObraTotal(quantity.tons, pricing.pricing!.pricePerTon) : null;
  const blockMessage = duplicate
    ? `Já existe um lançamento com o ticket ${ticket.trim()} (${formatDateBR(duplicate.date)}).`
    : !pricing.ok
      ? pricing.error
      : '';

  const reset = () => {
    setTicket('');
    setQuantityText('');
    setPriceText('');
    setPriceTouched(false);
    setIsTora(false);
    setPaid(false);
    setError('');
    ticketRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (blockMessage) return;
    if (quantity.tons === null) {
      setError(unit === 'KG' ? 'Informe o peso líquido em kg.' : 'Informe as toneladas.');
      return;
    }
    const message = onSubmit({
      date,
      ticket: ticket.trim() || null,
      weightKg: quantity.kg,
      quantityTons: quantity.tons,
      isTora,
      paid,
      manualPricePerTon: manualPrice,
    });
    if (message) {
      setError(message);
      return;
    }
    setError('');
    if (!isEdit) reset();
  };

  const label = 'block text-slate-300 font-semibold mb-1';
  const unitButton = (value: QuantityUnit, text: string) => (
    <button
      type="button"
      onClick={() => setUnit(value)}
      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${unit === value ? 'bg-blue-950/80 text-blue-300 border-blue-800' : 'bg-[#1a1d24] text-slate-400 border-[var(--graphite-border-subtle)]'}`}
    >
      {text}
    </button>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-3 text-xs" aria-label={isEdit ? 'Editar lançamento' : 'Novo lançamento'}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <div>
          <label htmlFor={`mob-data-${idSuffix}`} className={label}>Data</label>
          <input id={`mob-data-${idSuffix}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={MAO_DE_OBRA_INPUT_CLASS} />
        </div>
        <div>
          <label htmlFor={`mob-ticket-${idSuffix}`} className={label}>Ticket</label>
          <input
            id={`mob-ticket-${idSuffix}`}
            ref={ticketRef}
            type="text"
            value={ticket}
            onChange={(e) => { setTicket(e.target.value); setError(''); }}
            placeholder="Opcional"
            className={`${MAO_DE_OBRA_INPUT_CLASS} font-mono ${duplicate ? 'border-rose-500' : ''}`}
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor={`mob-peso-${idSuffix}`} className="block text-slate-300 font-semibold">
              {unit === 'KG' ? 'Peso líquido (kg)' : 'Toneladas'}
            </label>
            <div className="flex items-center gap-1">{unitButton('KG', 'kg')}{unitButton('T', 't')}</div>
          </div>
          <input
            id={`mob-peso-${idSuffix}`}
            type="text"
            inputMode="decimal"
            value={quantityText}
            onChange={(e) => { setQuantityText(e.target.value); setError(''); }}
            placeholder={unit === 'KG' ? 'Ex: 17460' : 'Ex: 17,46'}
            className={`${MAO_DE_OBRA_INPUT_CLASS} font-mono font-bold`}
          />
        </div>
        <div>
          <label htmlFor={`mob-valor-${idSuffix}`} className={label}>Valor/t (R$)</label>
          <input
            id={`mob-valor-${idSuffix}`}
            type="text"
            inputMode="decimal"
            value={priceTouched ? priceText : pricing.ok ? formatBRLCurrencyInput(pricing.pricing!.pricePerTon) : ''}
            onChange={(e) => { setPriceText(e.target.value); setPriceTouched(true); }}
            placeholder="Automático"
            className={`${MAO_DE_OBRA_INPUT_CLASS} font-mono`}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
          <input type="checkbox" checked={isTora} onChange={(e) => setIsTora(e.target.checked)} className="accent-[var(--graphite-accent-blue)]" />
          Tora
        </label>
        <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
          <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="accent-[var(--graphite-accent-blue)]" />
          Pago
        </label>
        {priceTouched && (
          <button type="button" onClick={() => { setPriceTouched(false); setPriceText(''); }} className="text-[11px] text-blue-400 hover:underline">
            Voltar ao valor automático
          </button>
        )}
        <div className="ml-auto flex items-center gap-3">
          <span aria-live="polite" className="font-mono font-bold text-emerald-400">
            {quantity.tons !== null && pricing.ok && total !== null
              ? `${formatTons(quantity.tons)} t × ${formatBRL(pricing.pricing!.pricePerTon)} = ${formatBRL(total)}`
              : '—'}
          </span>
          {!isEdit && (
            <button type="submit" disabled={Boolean(blockMessage)} className="mac-button-primary h-[34px] disabled:opacity-40 disabled:pointer-events-none">
              Lançar
            </button>
          )}
        </div>
      </div>

      {pricing.ok && (
        <p className="text-[11px] text-slate-500">
          {pricing.pricing!.priceManual || priceTouched ? 'Valor/t ajustado manualmente neste lançamento. ' : ''}
          Mão de obra {formatBRL(pricing.pricing!.laborPerTon)}/t{isTora ? ` + tora ${formatBRL(pricing.pricing!.toraPerTon)}/t` : ''}.
        </p>
      )}
      {(blockMessage || error) && <p role="alert" className="text-[11px] font-semibold text-rose-400">{blockMessage || error}</p>}

      {isEdit && (
        <div className="pt-3 flex items-center justify-end space-x-2 border-t border-[var(--graphite-border-subtle)]">
          <button type="button" onClick={onCancel} className="mac-button-secondary">Cancelar</button>
          <button type="submit" disabled={Boolean(blockMessage)} className="mac-button-primary disabled:opacity-40 disabled:pointer-events-none">Salvar lançamento</button>
        </div>
      )}
    </form>
  );
};
