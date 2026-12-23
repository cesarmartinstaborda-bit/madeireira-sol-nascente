import { ClientRecord, VendaRecord } from '../../types';
import { sortByDateDescending } from '../dateSorting';
import { dateSearchFields, matchesSearch, plateSearchFields } from '../searchText';
import { clientDisplayName, findSaleClient, ownClientId, saleClientKey } from './clientDisplayName';

export function groupClientSales(baseList: VendaRecord[], vendaSearchTerm: string, clientes: ClientRecord[]) {
  // Filter by search term if provided
  const filteredSales = baseList.filter((v) =>
    matchesSearch(vendaSearchTerm, [clientDisplayName(v, clientes), v.product, ...dateSearchFields(v.date), v.notes, ...plateSearchFields(v.driverPlate)])
  );

  // Grouping map by client
  const groupsMap = new Map<
    string,
    {
      key: string;
      clientId: string;
      clientName: string;
      clientContact?: string;
      sales: VendaRecord[];
      totalQuantity: number;
      totalValue: number;
    }
  >();

  filteredSales.forEach((venda) => {
    // Find client record if exists to get authoritative name and contact
    const clientObj = findSaleClient(venda, clientes);
    const groupKey = saleClientKey(venda, clientes);

    let group = groupsMap.get(groupKey);
    if (!group) {
      group = {
        key: groupKey,
        clientId: ownClientId(venda) || clientObj?.id || '',
        clientName: clientDisplayName(venda, clientes),
        clientContact: clientObj?.contact,
        sales: [],
        totalQuantity: 0,
        totalValue: 0,
      };
      groupsMap.set(groupKey, group);
    }

    group.sales.push(venda);
    group.totalQuantity += Number(venda.quantity) || 0;
    group.totalValue += Number(venda.totalValue) || 0;
  });

  const groupsArray = Array.from(groupsMap.values());

  // Sort sales inside each group by date descending
  groupsArray.forEach((g) => {
    g.sales = sortByDateDescending(g.sales, (sale) => sale.date, (sale) => sale.createdAt);
  });

  // Sort client groups:
  // In PENDING: by highest pending total value first, then client name
  // In PAID: by highest paid total value first, then client name
  groupsArray.sort((a, b) => {
    if (b.totalValue !== a.totalValue) {
      return b.totalValue - a.totalValue;
    }
    return a.clientName.localeCompare(b.clientName);
  });

  return groupsArray;
}
