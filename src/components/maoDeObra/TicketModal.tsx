import React, { useMemo, useRef, useState } from 'react';
import { Save } from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { Dialog } from '../shell/Dialog';
import { MaoDeObraSettings, MaoDeObraTicketRecord, ProdutoRecord } from '../../types';
import { MaoDeObraTicketInput } from '../../hooks/useMaoDeObraHandlers';
import { confirmationMessage, dateWarning, quantityWarning } from '../../utils/entryChecks';
import { formatBRL, formatBRLCurrencyInput, formatDateBR, parseBRLCurrency, totalOrStored } from '../../utils/formatters';
import {
  computeTicketPricing,
  findDuplicateTicket,
  formatDecimalInput,
  formatTons,
  parseDecimalBR,
  repriceTicketForEdit,
  weightKgToTons,
} from '../../utils/maoDeObra';

export const MAO_DE_OBRA_INPUT_CLASS = 'field';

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

const label = 'field-label';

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
  /** Pergunta "salvar mesmo assim?" em aberto; a janela do lançamento continua montada por baixo. */
  const [confirmation, setConfirmation] = useState<string | null>(null);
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

  // Texto intacto na edição mantém as toneladas gravadas: o campo mostra no máximo três casas.
  const quantityUnchanged = record !== undefined && quantityText === formatDecimalInput(record.quantityTons, 3);
  const parsedQty = quantityUnchanged ? record.quantityTons : parseDecimalBR(quantityText);
  const tons = parsedQty !== null && !Number.isNaN(parsedQty) && parsedQty > 0 ? parsedQty : null;
  const saved = record && { quantity: record.quantityTons, price: record.pricePerTon, total: record.totalValue };
  const total = tons !== null && pricing.pricing ? totalOrStored(tons, pricing.pricing.pricePerTon, saved) : null;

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
    // O campo de data aceita ano com mais de quatro dígitos.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Informe uma data válida.');
      return;
    }
    if (tons === null) {
      setError('Informe a quantidade em toneladas.');
      return;
    }
    // Na edição só avisa do que mudou.
    const question = confirmationMessage([
      record?.quantityTons === tons ? null : quantityWarning(tons),
      record?.date === date ? null : dateWarning(date),
      record?.status === 'PAID' && total !== null && total !== record.totalValue
        ? `Este lançamento já foi recebido: o valor passa de ${formatBRL(record.totalValue)} para ${formatBRL(total)}.`
        : null,
    ]);
    if (question) {
      setConfirmation(question);
      return;
    }
    save();
  };

  const save = () => {
    setConfirmation(null);
    if (tons === null) return;
    const message = onSubmit({
      date,
      ticket: ticket.trim() || null,
      // O peso em kg só sobrevive se ainda corresponde às toneladas mostradas na janela.
      weightKg: record && record.weightKg !== null && weightKgToTons(record.weightKg) === tons ? record.weightKg : null,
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

  return (
    <>
      <Dialog
        title={isEdit ? 'Editar lançamento de mão de obra' : 'Novo lançamento de mão de obra'}
        onCancel={onClose}
        closeButton
        size="lg"
        onSubmit={handleSubmit}
        bodyClassName="space-y-4"
        footer={
          <>
            <button type="button" onClick={onClose} className="btn-secondary">Cancelar</button>
            <button type="submit" disabled={Boolean(blockMessage)} className="btn-primary disabled:opacity-40 disabled:cursor-not-allowed">
              <Save className="w-4 h-4" />
              <span>Salvar lançamento</span>
            </button>
          </>
        }
      >
        <div>
          <label htmlFor="mob-data" className={label}>Data do Lançamento *</label>
          <input id="mob-data" type="date" required value={date} onChange={(e) => { setDate(e.target.value); setError(''); }} className={`${MAO_DE_OBRA_INPUT_CLASS} field-date`} />
        </div>

        <div>
          <label htmlFor="mob-tipo" className={label}>Tipo *</label>
          <select id="mob-tipo" value={isTora ? 'TORA' : 'MO'} onChange={(e) => { setIsTora(e.target.value === 'TORA'); setPriceTouched(false); setPriceText(''); setError(''); }} className={`${MAO_DE_OBRA_INPUT_CLASS} field-select`}>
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
            className={`${MAO_DE_OBRA_INPUT_CLASS}${duplicate ? ' border-danger' : ''}`}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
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
              className={MAO_DE_OBRA_INPUT_CLASS}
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
              className={MAO_DE_OBRA_INPUT_CLASS}
            />
          </div>
        </div>

        <div className="notice justify-between">
          <span>
            Total do lançamento{tons !== null && pricing.pricing ? ` (${formatTons(tons)} t × ${formatBRL(pricing.pricing.pricePerTon)})` : ' (Qtd × R$/Ton)'}:
          </span>
          <span className="font-semibold text-fg tabular-nums" aria-live="polite">{formatBRL(total ?? 0)}</span>
        </div>

        <div>
          <label htmlFor="mob-obs" className={label}>Observações (opcional)</label>
          <textarea id="mob-obs" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className={MAO_DE_OBRA_INPUT_CLASS} />
        </div>

        {(blockMessage || error) && <p role="alert" className="text-small font-medium text-danger">{blockMessage || error}</p>}
      </Dialog>
      <ConfirmModal
        isOpen={confirmation !== null}
        title="Confira antes de salvar"
        message={confirmation ?? ''}
        confirmLabel="Salvar mesmo assim"
        tone="primary"
        onClose={() => setConfirmation(null)}
        onConfirm={save}
      />
    </>
  );
};
