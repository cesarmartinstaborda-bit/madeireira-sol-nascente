import { ClientRecord, VendaRecord } from '../../types';
import { findDuplicate } from '../entryChecks';

type SaleClient = Pick<VendaRecord, 'clientId' | 'clientName'>;

const nameKey = (name?: string) => (name || '').trim().toLowerCase();

/** Id do cliente gravado na venda; 'cli-general' é o id genérico das vendas sem cadastro e não identifica ninguém. */
export const ownClientId = (venda: SaleClient) => {
  const id = (venda.clientId || '').trim();
  return id === 'cli-general' ? '' : id;
};

/**
 * Cadastro do cliente da venda: pelo id e, só na venda sem id próprio, pelo nome gravado. A venda de
 * um cliente excluído não passa para outro de mesmo nome. Sem nome, vale "Cliente Direto".
 */
export function findSaleClient(venda: SaleClient, clientes: ClientRecord[] = []): ClientRecord | undefined {
  const id = ownClientId(venda);
  const name = nameKey(venda.clientName) || nameKey('Cliente Direto');
  return clientes.find((c) => (id ? c.id === id : nameKey(c.name) === name));
}

/** Nome atual do cliente, mesmo que ele tenha sido renomeado depois da venda. */
export function clientDisplayName(venda: SaleClient, clientes: ClientRecord[] = []): string {
  return findSaleClient(venda, clientes)?.name || (venda.clientName || '').trim() || 'Cliente Direto';
}

/** Chave que junta as vendas de um mesmo cliente, usada na tela e no PDF de cobrança. */
export function saleClientKey(venda: SaleClient, clientes: ClientRecord[] = []): string {
  return ownClientId(venda) || findSaleClient(venda, clientes)?.id || `name_${nameKey(clientDisplayName(venda, clientes))}`;
}

/** Mensagem de erro quando já existe outro cliente com o nome, ou `null` se ele pode ser gravado. */
export function duplicateClientMessage(clientes: ClientRecord[] | undefined, name: string, id?: string): string | null {
  // Quem já tem dois iguais continua podendo editar os outros campos sem mudar o nome.
  if (id && clientes?.find((c) => c.id === id)?.name.trim() === name.trim()) return null;
  const existing = findDuplicate(clientes, name, (c) => c.name, id);
  return existing ? `Já existe um cliente cadastrado com o nome "${existing.name}". Use o cadastro existente ou informe outro nome.` : null;
}
