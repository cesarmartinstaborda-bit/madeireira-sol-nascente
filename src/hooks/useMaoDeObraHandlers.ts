import { KlabinDatabase, MaoDeObraTicketRecord } from '../types';
import { deleteFirestoreRecord, upsertFirestoreRecord } from '../utils/firebaseSync';
import { totalOrStored } from '../utils/formatters';
import { generateId } from '../utils/idGenerator';
import {
  computeTicketPricing,
  findDuplicateTicket,
  getSettings,
  normalizeTicket,
  repriceTicketForEdit,
  weightKgToTons,
} from '../utils/maoDeObra';

/** O que a tela informa; preço, cliente, situação e datas de controle ficam com o hook. */
export interface MaoDeObraTicketInput {
  date: string;
  ticket: string | null;
  /** Peso líquido em kg inteiros, ou `null` quando a quantidade veio em toneladas. */
  weightKg: number | null;
  /** Usado quando `weightKg` é `null`. */
  quantityTons: number | null;
  isTora: boolean;
  /** Observações livres; vazio vira `null`. */
  notes: string | null;
  /** R$/t ajustado à mão; `null` = preço automático. */
  manualPricePerTon: number | null;
}

interface UseMaoDeObraHandlersParams {
  database: KlabinDatabase;
  mutateDatabase: (updater: (prev: KlabinDatabase) => KlabinDatabase) => void;
  showToast: (msg: string) => void;
  isDateLocked: (dateStr?: string) => boolean;
}

const LOCKED_MESSAGE = 'Competência trancada: lançamentos desse mês não podem ser alterados.';

/**
 * Lançamentos do módulo Mão de Obra (coleção própria `maoDeObraTickets`).
 *
 * Cada ação atualiza o estado local e espelha o registro no Firestore. Marcar como pago ou
 * voltar para em aberto só troca `status`/`paidAt` e continua disponível em mês trancado;
 * criar, editar e excluir respeitam o fechamento de competência.
 */
export function useMaoDeObraHandlers({ database, mutateDatabase, showToast, isDateLocked }: UseMaoDeObraHandlersParams) {
  const tickets = database.MaoDeObra_Tickets || [];

  /** Devolve a mensagem de erro (para o formulário mostrar na hora) ou `null` quando salvou. */
  const handleSaveTicket = (input: MaoDeObraTicketInput, editingId?: string): string | null => {
    const original = editingId ? tickets.find((t) => t.id === editingId) : undefined;
    if (editingId && !original) return 'Lançamento não encontrado.';
    if (!input.date) return 'Informe a data.';
    if ([input.date, original?.date].some((d) => d && isDateLocked(d))) {
      showToast(LOCKED_MESSAGE);
      return LOCKED_MESSAGE;
    }

    const quantityTons = input.weightKg !== null ? weightKgToTons(input.weightKg) : input.quantityTons;
    if (quantityTons === null || !Number.isFinite(quantityTons) || quantityTons <= 0) return 'Informe o peso líquido ou as toneladas.';

    const ticket = normalizeTicket(input.ticket);
    const duplicate = findDuplicateTicket(tickets, ticket, editingId);
    if (duplicate) return `Já existe um lançamento com o ticket ${ticket} (${duplicate.date.split('-').reverse().join('/')}).`;

    const settings = getSettings(database.appSettings);
    const priced = original
      ? repriceTicketForEdit(original, { isTora: input.isTora, manualPricePerTon: input.manualPricePerTon }, settings, database.Produtos)
      : computeTicketPricing({
          date: input.date,
          isTora: input.isTora,
          manualPricePerTon: input.manualPricePerTon,
          settings,
          produtos: database.Produtos,
        });
    if (!priced.ok) return priced.error;

    const now = new Date().toISOString();
    const record: MaoDeObraTicketRecord = {
      id: original?.id ?? generateId('mot'),
      date: input.date,
      ticket,
      weightKg: input.weightKg,
      quantityTons,
      isTora: input.isTora,
      // Lançamento novo entra sempre como pendente; a situação só muda por Quitar e Reverter.
      status: original ? original.status : 'PENDING',
      paidAt: original ? original.paidAt : null,
      clientName: original ? original.clientName : settings.clientName?.trim() || null,
      ...priced.pricing!,
      totalValue: totalOrStored(
        quantityTons,
        priced.pricing!.pricePerTon,
        original && { quantity: original.quantityTons, price: original.pricePerTon, total: original.totalValue }
      ),
      notes: input.notes && input.notes.trim() ? input.notes.trim() : null,
      createdAt: original?.createdAt ?? now,
      updatedAt: now,
    };

    mutateDatabase((prev) => ({
      ...prev,
      MaoDeObra_Tickets: original
        ? (prev.MaoDeObra_Tickets || []).map((t) => (t.id === record.id ? record : t))
        : [record, ...(prev.MaoDeObra_Tickets || [])],
    }));
    upsertFirestoreRecord('maoDeObraTickets', record);
    showToast(original ? 'Lançamento de mão de obra atualizado.' : 'Lançamento de mão de obra registrado.');
    return null;
  };

  const handleDeleteTicket = (id: string) => {
    const original = tickets.find((t) => t.id === id);
    if (!original) return;
    if (isDateLocked(original.date)) {
      showToast(LOCKED_MESSAGE);
      return;
    }
    mutateDatabase((prev) => ({
      ...prev,
      MaoDeObra_Tickets: (prev.MaoDeObra_Tickets || []).filter((t) => t.id !== id),
    }));
    deleteFirestoreRecord('maoDeObraTickets', id);
    showToast('Lançamento de mão de obra excluído.');
  };

  const handleSetTicketStatus = (id: string, status: 'PENDING' | 'PAID') => {
    const original = tickets.find((t) => t.id === id);
    if (!original) return;
    const now = new Date().toISOString();
    const record: MaoDeObraTicketRecord = { ...original, status, paidAt: status === 'PAID' ? now : null, updatedAt: now };
    mutateDatabase((prev) => ({
      ...prev,
      MaoDeObra_Tickets: (prev.MaoDeObra_Tickets || []).map((t) => (t.id === id ? record : t)),
    }));
    upsertFirestoreRecord('maoDeObraTickets', record);
    showToast(status === 'PAID' ? 'Lançamento marcado como pago.' : 'Lançamento voltou para em aberto.');
  };

  return { handleSaveTicket, handleDeleteTicket, handleSetTicketStatus };
}
