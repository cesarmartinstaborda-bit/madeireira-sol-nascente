import { KlabinDatabase, ClientRecord, VendaRecord } from '../types';
import { upsertFirestoreRecord, deleteFirestoreRecord } from '../utils/firebaseSync';
import { generateId } from '../utils/idGenerator';
import { normalizeIsoDate } from '../utils/formatters';
import { roundCents } from '../utils/maoDeObra';
import { duplicateClientMessage, findSaleClient } from '../utils/sales/clientDisplayName';

interface UseClienteVendaHandlersParams {
  database: KlabinDatabase;
  mutateDatabase: (updater: (prev: KlabinDatabase) => KlabinDatabase) => void;
  showToast: (msg: string) => void;
  isDateLocked: (dateStr?: string) => boolean;
}

/**
 * CRUD handlers for Clientes and Vendas.
 *
 * `isDateLocked` is injected: Venda mutations respect `appSettings.cycles.lockedMonths`
 * (Clientes have no date field and are never locked).
 *
 * Note on ownership: `Clientes` is written exclusively here. `Vendas` is not — the generic
 * `RecordModal` (App.tsx's `handleSaveRecord`) never targets it (it only ever renders
 * Carga/Depósito forms), but `useFreightHandlers` writes `Vendas` too when settling
 * freight for a driver's sales.
 */
export function useClienteVendaHandlers({
  database,
  mutateDatabase,
  showToast,
  isDateLocked,
}: UseClienteVendaHandlersParams) {
  // CLIENT & VENDA HANDLERS
  // Cadastro e edição devolvem `false` quando recusados, para o formulário continuar aberto.
  const isClientNameValid = (name: string, id?: string) => {
    const error = name
      ? duplicateClientMessage(database.Clientes, name, id)
      : 'Erro de validação: O nome do cliente não pode ser vazio.';
    if (error) showToast(error);
    return !error;
  };

  const handleAddClient = (clientData: Partial<ClientRecord>): boolean => {
    const trimmedName = (clientData.name || '').trim();
    if (!isClientNameValid(trimmedName)) return false;

    const newClient: ClientRecord = {
      id: generateId('cli'),
      name: trimmedName,
      contact: (clientData.contact || '').trim() || 'Não informado',
      notes: (clientData.notes || '').trim(),
      createdAt: new Date().toISOString(),
    };
    mutateDatabase((prev) => ({
      ...prev,
      Clientes: [...(prev.Clientes || []), newClient],
    }));
    upsertFirestoreRecord('clientes', newClient);
    showToast(`Cliente ${newClient.name} cadastrado com sucesso.`);
    return true;
  };

  const handleUpdateClient = (updatedClient: ClientRecord): boolean => {
    if (!isClientNameValid((updatedClient.name || '').trim(), updatedClient.id)) return false;
    mutateDatabase((prev) => ({
      ...prev,
      Clientes: (prev.Clientes || []).map((c) => (c.id === updatedClient.id ? updatedClient : c)),
    }));
    upsertFirestoreRecord('clientes', updatedClient);
    showToast(`Cliente ${updatedClient.name} atualizado.`);
    return true;
  };

  const handleDeleteClient = (clientId: string) => {
    // Mesma regra do MCP: cliente com vendas não é excluído, senão elas ficam sem cadastro.
    const linkedCount = (database.Vendas || []).filter(
      (v) => v.clientId === clientId || findSaleClient(v, database.Clientes)?.id === clientId
    ).length;
    if (linkedCount > 0) {
      showToast(`Este cliente tem ${linkedCount} venda(s) lançada(s) e não pode ser excluído.`);
      return;
    }
    mutateDatabase((prev) => ({
      ...prev,
      Clientes: (prev.Clientes || []).filter((c) => c.id !== clientId),
    }));
    deleteFirestoreRecord('clientes', clientId);
    showToast('Cliente removido.');
  };

  const handleAddVenda = (vendaData: Partial<VendaRecord>) => {
    const vDate = normalizeIsoDate(vendaData.date);
    if (isDateLocked(vDate)) {
      showToast('Operação bloqueada: o mês selecionado está trancado no Fechamento de Ciclo.');
      return;
    }
    const clientName = (vendaData.clientName || '').trim();
    if (!clientName) {
      showToast('Erro de validação: Informe um cliente para a venda.');
      return;
    }
    const product = (vendaData.product || '').trim();
    if (!product) {
      showToast('Erro de validação: Informe um produto para a venda.');
      return;
    }

    const quantity = Number(vendaData.quantity);
    const unitPrice = Number(vendaData.unitPrice);
    if (!(quantity > 0) || !(unitPrice > 0)) {
      showToast('Erro de validação: Informe quantidade e preço maiores que zero.');
      return;
    }

    // O formulário também envia produto, frete e motorista; montar a venda só com os campos
    // básicos fazia uma venda nova com "Frete a Pagar: SIM" ser gravada sem frete.
    const newVenda: VendaRecord = {
      ...vendaData,
      id: generateId('vnd'),
      date: vDate,
      clientId: vendaData.clientId || 'cli-general',
      clientName,
      product,
      quantity,
      unitPrice,
      totalValue: Number(vendaData.totalValue) || roundCents(quantity * unitPrice),
      status: vendaData.status || 'PENDING',
      notes: (vendaData.notes || '').trim(),
      createdAt: new Date().toISOString(),
    };
    mutateDatabase((prev) => ({
      ...prev,
      Vendas: [...(prev.Vendas || []), newVenda],
    }));
    upsertFirestoreRecord('vendas', newVenda);
    showToast(`Venda lançada para ${newVenda.clientName}.`);
  };

  const handleUpdateVenda = (updatedVenda: VendaRecord) => {
    const storedDate = (database.Vendas || []).find((v) => v.id === updatedVenda.id)?.date;
    if (isDateLocked(updatedVenda.date) || isDateLocked(storedDate)) {
      showToast('Operação bloqueada: esta venda pertence a um mês trancado no Fechamento de Ciclo.');
      return;
    }
    mutateDatabase((prev) => ({
      ...prev,
      Vendas: (prev.Vendas || []).map((v) => (v.id === updatedVenda.id ? updatedVenda : v)),
    }));
    upsertFirestoreRecord('vendas', updatedVenda);
    showToast('Venda atualizada.');
  };

  const handleDeleteVenda = (vendaId: string) => {
    const existingVenda = (database.Vendas || []).find((v) => v.id === vendaId);
    if (existingVenda && isDateLocked(existingVenda.date)) {
      showToast('Operação bloqueada: não é possível excluir venda em mês trancado no Fechamento de Ciclo.');
      return;
    }
    mutateDatabase((prev) => ({
      ...prev,
      Vendas: (prev.Vendas || []).filter((v) => v.id !== vendaId),
    }));
    deleteFirestoreRecord('vendas', vendaId);
    showToast('Lançamento de venda removido.');
  };

  const handleToggleVendaStatus = (vendaId: string) => {
    const existingVenda = (database.Vendas || []).find((v) => v.id === vendaId);
    if (existingVenda && isDateLocked(existingVenda.date)) {
      showToast('Operação bloqueada: não é possível alterar status de venda em mês trancado.');
      return;
    }
    if (existingVenda?.status === 'CANCELLED') {
      showToast('Operação bloqueada: esta venda está cancelada.');
      return;
    }
    let updatedRecord: VendaRecord | null = null;
    mutateDatabase((prev) => {
      const updatedVendas = (prev.Vendas || []).map((v) => {
        if (v.id === vendaId) {
          const newStatus = v.status === 'PAID' ? 'PENDING' : 'PAID';
          updatedRecord = {
            ...v,
            status: newStatus as 'PENDING' | 'PAID',
            paidAt: newStatus === 'PAID' ? new Date().toISOString() : undefined,
          };
          return updatedRecord;
        }
        return v;
      });
      return {
        ...prev,
        Vendas: updatedVendas,
      };
    });
    if (updatedRecord) {
      upsertFirestoreRecord('vendas', updatedRecord);
    }
    showToast('Status de quitação da venda alterado.');
  };

  return {
    handleAddClient,
    handleUpdateClient,
    handleDeleteClient,
    handleAddVenda,
    handleUpdateVenda,
    handleDeleteVenda,
    handleToggleVendaStatus,
  };
}
