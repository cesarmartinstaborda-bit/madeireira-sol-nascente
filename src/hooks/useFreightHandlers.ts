import { useRef } from 'react';
import { KlabinDatabase, CargaRecord, VendaRecord } from '../types';
import { upsertFirestoreRecord } from '../utils/firebaseSync';
import { findFreightGroup, freightCostOrRate, getFreightGroupsByDriver, getFreightRate } from '../utils/freightUtils';
import { roundCents } from '../utils/formatters';

interface UseFreightHandlersParams {
  database: KlabinDatabase;
  mutateDatabase: (updater: (prev: KlabinDatabase) => KlabinDatabase) => KlabinDatabase;
  showToast: (msg: string) => void;
  isDateLocked: (dateStr?: string) => boolean;
}

/**
 * Freight payment handlers.
 *
 * These are keyed by driver (or by a single record) but belong to the freight domain:
 * they read Motoristas only to resolve the driver key, and write `Cargas` and `Vendas`.
 * The Motoristas collection is never mutated here.
 *
 * `isDateLocked` is injected because freight changes respect the closed cycles stored in
 * `appSettings.cycles.lockedMonths` — a dependency on the settings domain.
 */
export function useFreightHandlers({
  database,
  mutateDatabase,
  showToast,
  isDateLocked,
}: UseFreightHandlersParams) {
  const databaseRef = useRef(database);
  databaseRef.current = database;

  // Quitar grava o valor mostrado na tela: sem isso, um registro antigo sem valor
  // mudaria de preço depois de pago quando a tarifa mudasse.
  const paidCost = (stored: unknown, tons: unknown) =>
    roundCents(freightCostOrRate(stored, Number(tons) || 0, getFreightRate(databaseRef.current)));

  // Os registros vêm do mesmo agrupamento que a tela desenha, calculado sobre o estado
  // mais recente: a ação atinge exatamente as linhas do bloco. Meses trancados ficam de fora.
  const collectDriverFreights = (driverKeyOrId: string, status: 'PENDING' | 'PAID') => {
    const group = findFreightGroup(getFreightGroupsByDriver(databaseRef.current, undefined, status), driverKeyOrId);
    const records = group?.records || [];
    const open = records.filter((r) => !isDateLocked(r.date));
    return {
      targetDriverName: group?.motoristaObj?.name || group?.driverKey || driverKeyOrId,
      cargas: open.filter((r) => r.type === 'CARGA').map((r) => r.originalRecord as CargaRecord),
      vendas: open.filter((r) => r.type === 'VENDA').map((r) => r.originalRecord as VendaRecord),
      skippedLockedCount: records.length - open.length,
    };
  };

  // Pay all pending freights for a given motorista/plate (respecting locked months)
  const handlePayFreightForDriver = (driverKeyOrId: string, transactionKey?: string) => {
    const { targetDriverName, cargas, vendas, skippedLockedCount } = collectDriverFreights(driverKeyOrId, 'PENDING');
    const paidAt = new Date().toISOString();

    const updatedCargasToSync = cargas.map((carga): CargaRecord => ({
      ...carga,
      freightCost: paidCost(carga.freightCost, carga.quantityTons),
      freightStatus: 'PAID',
      freightPaidAt: paidAt,
      transactionKey: transactionKey || carga.transactionKey,
    }));
    const updatedVendasToSync = vendas.map((venda): VendaRecord => ({
      ...venda,
      freightCost: paidCost(venda.freightCost, venda.quantity),
      freightStatus: 'PAID',
      freightPaidAt: paidAt,
      transactionKey: transactionKey || venda.transactionKey,
    }));

    const paidCount = updatedCargasToSync.length + updatedVendasToSync.length;
    if (paidCount > 0) {
      const cargasById = new Map(updatedCargasToSync.map((record) => [record.id, record]));
      const vendasById = new Map(updatedVendasToSync.map((record) => [record.id, record]));

      databaseRef.current = mutateDatabase((prev) => ({
        ...prev,
        Cargas: prev.Cargas.map((record) => cargasById.get(record.id) || record),
        Vendas: (prev.Vendas || []).map((record) => vendasById.get(record.id) || record),
      }));
    }

    // Firestore payloads are prepared before scheduling React state. Deriving them
    // inside a setState updater made this branch depend on React executing the
    // updater eagerly; when it was deferred, no cloud write happened and the next
    // authoritative snapshot restored the old PENDING value.
    updatedCargasToSync.forEach((c) => upsertFirestoreRecord('cargas', c));
    updatedVendasToSync.forEach((v) => upsertFirestoreRecord('vendas', v));

    if (paidCount > 0 && skippedLockedCount > 0) {
      showToast(`Fretes quitados para ${targetDriverName} (${skippedLockedCount} registro(s) em meses trancados foram preservados).`);
    } else if (paidCount > 0) {
      showToast(`Fretes quitados com sucesso para ${targetDriverName}!`);
    } else if (skippedLockedCount > 0) {
      showToast(`Todos os fretes pendentes pertencem a meses trancados no Fechamento de Ciclo.`);
    } else {
      showToast(`Nenhum frete pendente para quitar.`);
    }
  };

  // Revert all paid freights for a given motorista/plate back to PENDING (respecting locked months)
  const handleRevertFreightForDriver = (driverKeyOrId: string) => {
    const { targetDriverName, cargas, vendas, skippedLockedCount } = collectDriverFreights(driverKeyOrId, 'PAID');
    const cleared = { freightStatus: 'PENDING' as const, freightPaidAt: undefined, transactionKey: undefined };

    const revertedCargasToSync = cargas.map((carga): CargaRecord => ({ ...carga, ...cleared }));
    const revertedVendasToSync = vendas.map((venda): VendaRecord => ({ ...venda, ...cleared }));

    const revertedCount = revertedCargasToSync.length + revertedVendasToSync.length;
    if (revertedCount > 0) {
      const cargasById = new Map(revertedCargasToSync.map((record) => [record.id, record]));
      const vendasById = new Map(revertedVendasToSync.map((record) => [record.id, record]));

      databaseRef.current = mutateDatabase((prev) => ({
        ...prev,
        Cargas: prev.Cargas.map((record) => cargasById.get(record.id) || record),
        Vendas: (prev.Vendas || []).map((record) => vendasById.get(record.id) || record),
      }));
    }

    revertedCargasToSync.forEach((c) => upsertFirestoreRecord('cargas', c));
    revertedVendasToSync.forEach((v) => upsertFirestoreRecord('vendas', v));

    if (revertedCount > 0 && skippedLockedCount > 0) {
      showToast(`Quitação revertida para ${targetDriverName} (${skippedLockedCount} registro(s) em meses trancados foram preservados).`);
    } else if (revertedCount > 0) {
      showToast(`Pagamento de frete revertido para PENDENTE (${targetDriverName}).`);
    } else if (skippedLockedCount > 0) {
      showToast(`Todos os fretes pagos pertencem a meses trancados no Fechamento de Ciclo.`);
    } else {
      showToast(`Nenhum frete quitado para reverter.`);
    }
  };

  // Toggle single freight status with entity type safety (PENDING <-> PAID)
  const handleToggleSingleFreight = (type: 'CARGA' | 'VENDA', recordId: string, transactionKey?: string) => {
    if (type === 'CARGA') {
      const carga = databaseRef.current.Cargas.find((c) => c.id === recordId);
      if (!carga) return;
      if (carga && carga.date && isDateLocked(carga.date)) {
        showToast('Operação bloqueada: o frete desta carga pertence a um mês trancado no Fechamento de Ciclo.');
        return;
      }

      const newStatus = carga.freightStatus === 'PAID' ? 'PENDING' : 'PAID';
      const updatedSingleCarga: CargaRecord = {
        ...carga,
        ...(newStatus === 'PAID' && { freightCost: paidCost(carga.freightCost, carga.quantityTons) }),
        freightStatus: newStatus,
        freightPaidAt: newStatus === 'PAID' ? new Date().toISOString() : undefined,
        transactionKey: newStatus === 'PAID' ? (transactionKey || carga.transactionKey) : undefined,
      };
      databaseRef.current = mutateDatabase((prev) => ({
        ...prev,
        Cargas: prev.Cargas.map((record) => record.id === recordId ? updatedSingleCarga : record),
      }));

      upsertFirestoreRecord('cargas', updatedSingleCarga);
      showToast('Status do frete da carga atualizado.');
    } else if (type === 'VENDA') {
      const venda = (databaseRef.current.Vendas || []).find((v) => v.id === recordId);
      if (!venda) return;
      if (venda && venda.date && isDateLocked(venda.date)) {
        showToast('Operação bloqueada: o frete desta venda pertence a um mês trancado no Fechamento de Ciclo.');
        return;
      }

      const newStatus = venda.freightStatus === 'PAID' ? 'PENDING' : 'PAID';
      const updatedSingleVenda: VendaRecord = {
        ...venda,
        ...(newStatus === 'PAID' && { freightCost: paidCost(venda.freightCost, venda.quantity) }),
        freightStatus: newStatus,
        freightPaidAt: newStatus === 'PAID' ? new Date().toISOString() : undefined,
        transactionKey: newStatus === 'PAID' ? (transactionKey || venda.transactionKey) : undefined,
      };
      databaseRef.current = mutateDatabase((prev) => ({
        ...prev,
        Vendas: (prev.Vendas || []).map((record) => record.id === recordId ? updatedSingleVenda : record),
      }));

      upsertFirestoreRecord('vendas', updatedSingleVenda);
      showToast('Status do frete da venda atualizado.');
    }
  };

  return { handlePayFreightForDriver, handleRevertFreightForDriver, handleToggleSingleFreight };
}
