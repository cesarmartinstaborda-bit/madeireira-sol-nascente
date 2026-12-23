import { KlabinDatabase, ProdutoRecord } from '../types';
import { upsertFirestoreRecord, deleteFirestoreRecord } from '../utils/firebaseSync';
import { generateId } from '../utils/idGenerator';
import { findDuplicate } from '../utils/entryChecks';

interface UseProdutoHandlersParams {
  database: KlabinDatabase;
  mutateDatabase: (updater: (prev: KlabinDatabase) => KlabinDatabase) => void;
  showToast: (msg: string) => void;
}

/**
 * CRUD handlers for the Produtos catalog.
 *
 * Takes the whole `database` rather than just the Produtos slice: deleting a product
 * checks Cargas and Vendas for existing references, and soft-deletes (INACTIVE) instead
 * of removing when any history exists.
 *
 * `Produtos` is owned exclusively here — the generic `RecordModal` (App.tsx's
 * `handleSaveRecord`) only ever renders Carga/Depósito forms and never targets this
 * collection.
 */
export function useProdutoHandlers({
  database,
  mutateDatabase,
  showToast,
}: UseProdutoHandlersParams) {
  /** Avisa e devolve `false` quando o cadastro não pode ser salvo. */
  const validateProduto = (prod: Partial<ProdutoRecord>): boolean => {
    const name = (prod.name || '').trim();
    if (!name) {
      showToast('Erro de validação: Nome do produto é obrigatório.');
      return false;
    }
    if (!(Number(prod.referencePrice) > 0)) {
      showToast('Informe um preço de referência maior que zero.');
      return false;
    }
    // Quem já tem nomes repetidos ainda pode editar os outros campos: só um nome novo é conferido.
    const saved = (database.Produtos || []).filter((p) => p.id === prod.id);
    const duplicate = findDuplicate(saved, name, (p) => p.name)
      ? undefined
      : findDuplicate(database.Produtos, name, (p) => p.name, prod.id);
    if (duplicate) {
      showToast(
        duplicate.status === 'INACTIVE'
          ? `O produto "${duplicate.name}" já existe e está inativo. Edite-o para ativar de novo.`
          : `O produto "${duplicate.name}" já está cadastrado.`
      );
      return false;
    }
    return true;
  };

  const handleAddProduto = (prodData: Partial<ProdutoRecord>): boolean => {
    if (!validateProduto(prodData)) return false;
    const newProd: ProdutoRecord = {
      id: generateId('p'),
      name: (prodData.name || '').trim(),
      unitOfMeasure: prodData.unitOfMeasure || 'ton',
      referencePrice: Number(prodData.referencePrice),
      status: prodData.status || 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    mutateDatabase((prev) => ({
      ...prev,
      Produtos: [...(prev.Produtos || []), newProd],
    }));
    upsertFirestoreRecord('produtos', newProd);
    showToast(`Produto ${newProd.name} cadastrado com sucesso.`);
    return true;
  };

  const handleUpdateProduto = (updatedProd: ProdutoRecord): boolean => {
    if (!validateProduto(updatedProd)) return false;
    mutateDatabase((prev) => ({
      ...prev,
      Produtos: (prev.Produtos || []).map((p) => (p.id === updatedProd.id ? updatedProd : p)),
    }));
    upsertFirestoreRecord('produtos', updatedProd);
    showToast(`Produto ${updatedProd.name} atualizado.`);
    return true;
  };

  const handleDeleteProduto = (prodId: string) => {
    const targetProd = (database.Produtos || []).find((p) => p.id === prodId);
    if (!targetProd) return;

    const prodNameLower = targetProd.name.trim().toLowerCase();
    const hasCargas = (database.Cargas || []).some(
      (c) => c.productId === prodId || (c.product && c.product.trim().toLowerCase() === prodNameLower)
    );
    const hasVendas = (database.Vendas || []).some(
      (v) => v.productId === prodId || (v.product && v.product.trim().toLowerCase() === prodNameLower)
    );

    if (hasCargas || hasVendas) {
      const inactivated: ProdutoRecord = {
        ...targetProd,
        status: 'INACTIVE',
      };
      mutateDatabase((prev) => ({
        ...prev,
        Produtos: (prev.Produtos || []).map((p) => (p.id === prodId ? inactivated : p)),
      }));
      upsertFirestoreRecord('produtos', inactivated);
      showToast(`Produto ${targetProd.name} possui histórico e foi desativado (INATIVO) para preservar os registros.`);
    } else {
      mutateDatabase((prev) => ({
        ...prev,
        Produtos: (prev.Produtos || []).filter((p) => p.id !== prodId),
      }));
      deleteFirestoreRecord('produtos', prodId);
      showToast(`Produto ${targetProd.name} removido do catálogo.`);
    }
  };

  return { handleAddProduto, handleUpdateProduto, handleDeleteProduto };
}
