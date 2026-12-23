import { CargaRecord, KlabinDatabase, TableType, VendaRecord } from '../../types';
import { computeDashboardMetrics } from '../dashboard/computedMetrics';
import { sortByDateDescending } from '../dateSorting';
import { findMatchedDriver, getFreightRecords } from '../freightUtils';
import { isDeductedFromBalance } from '../klabinBalance';
import { MAO_DE_OBRA_CSV_COLUMNS, maoDeObraCsvRows } from '../maoDeObra';
import { clientDisplayName } from '../sales/clientDisplayName';
import { exportTableCSV } from '../storage';

/** Frete e motorista como a tela mostra: valor calculado quando falta no registro e nome atual do cadastro. */
export function withFreight<T extends CargaRecord | VendaRecord>(database: KlabinDatabase, type: 'CARGA' | 'VENDA', records: T[]) {
  const freights = new Map(getFreightRecords(database).filter((f) => f.type === type).map((f) => [f.id, f]));
  return records.map((record) => {
    const freight = freights.get(record.id);
    const driver = findMatchedDriver(database.Motoristas, record);
    return {
      ...record,
      driverPlate: driver ? [driver.name, driver.licensePlate].filter(Boolean).join(' / ') : record.driverPlate || record.licensePlate,
      freightPayable: Boolean(freight),
      freightCost: freight?.freightCost,
      freightStatus: freight?.freightStatus || 'Sem frete',
      freightPaidAt: freight?.freightStatus === 'PAID' ? freight.freightPaidAt : undefined,
    };
  });
}

/** O que o botão CSV exporta: a aba aberta, que nem sempre tem uma tela só dela. */
export type ExportTable = TableType | 'Clientes' | 'Fretes_a_Pagar' | 'Fretes_Pagos';

/** Devolve `false` quando não há registros para exportar. */
export function exportActiveTable(activeTable: ExportTable, klabinSubTab: 'CARGAS' | 'DEPOSITOS', database: KlabinDatabase, computedMetrics: ReturnType<typeof computeDashboardMetrics>): boolean {
    const table = activeTable === 'Klabin' ? (klabinSubTab === 'DEPOSITOS' ? 'Depositos_Klabin' : 'Cargas') : activeTable;
    switch (table) {
      case 'Cargas':
        return exportTableCSV('Cargas', withFreight(database, 'CARGA', sortByDateDescending(database.Cargas || [], (c) => c.date)).map((c) => ({
          ...c,
          supplier: c.supplier || 'Klabin',
          deductFromBalance: isDeductedFromBalance(c as CargaRecord),
        })), [
          { key: 'date', label: 'Data Compra' },
          { key: 'invoiceNumber', label: 'Nota Fiscal' },
          { key: 'supplier', label: 'Fornecedor' },
          { key: 'product', label: 'Produto' },
          { key: 'quantityTons', label: 'Quantidade (Ton)' },
          { key: 'valuePerTon', label: 'Valor/Ton (R$)' },
          { key: 'totalValue', label: 'Valor Total (R$)' },
          { key: 'driverPlate', label: 'Motorista / Placa' },
          { key: 'freightPayable', label: 'Frete a Pagar?' },
          { key: 'freightCost', label: 'Custo Frete (R$)' },
          { key: 'freightStatus', label: 'Situação do Frete' },
          { key: 'freightPaidAt', label: 'Pago em' },
          { key: 'deductFromBalance', label: 'Abater do Saldo?' },
          { key: 'notes', label: 'Observações' },
        ]);
      case 'Depositos_Klabin':
        return exportTableCSV('Depositos_Klabin', sortByDateDescending(database.Depositos_Klabin || [], (d) => d.date), [
          { key: 'date', label: 'Data Depósito' },
          { key: 'value', label: 'Valor Depósito (R$)' },
          { key: 'notes', label: 'Observações / Comprovante' },
        ]);
      case 'MaoDeObra':
        return exportTableCSV('MaoDeObra', maoDeObraCsvRows(sortByDateDescending(database.MaoDeObra_Tickets || [], (t) => t.date, (t) => t.createdAt)), MAO_DE_OBRA_CSV_COLUMNS);
      case 'Motoristas':
        return exportTableCSV('Motoristas', database.Motoristas || [], [
          { key: 'name', label: 'Nome Motorista' },
          { key: 'licensePlate', label: 'Placa Veículo' },
          { key: 'trailerPlate', label: 'Placa Reboque' },
          { key: 'phone', label: 'Telefone' },
          { key: 'pixKey', label: 'Chave PIX' },
          { key: 'status', label: 'Status' },
        ]);
      case 'Fretes_a_Pagar':
      case 'Fretes_Pagos': {
        const status = table === 'Fretes_Pagos' ? 'PAID' : 'PENDING';
        const freights = getFreightRecords(database).filter((f) => f.freightStatus === status);
        return exportTableCSV(table, sortByDateDescending(freights, (f) => f.date).map((f) => ({
          ...f,
          kind: f.type === 'CARGA' ? 'Carga' : 'Venda',
          invoiceNumber: (f.originalRecord as CargaRecord).invoiceNumber,
          quantityTons: f.tons,
          freightPaidAt: status === 'PAID' ? f.freightPaidAt : undefined,
        })), [
          { key: 'date', label: 'Data' },
          { key: 'driverKey', label: 'Motorista / Placa' },
          { key: 'kind', label: 'Tipo' },
          { key: 'invoiceNumber', label: 'Nota Fiscal' },
          { key: 'product', label: 'Produto' },
          { key: 'quantityTons', label: 'Quantidade (Ton)' },
          { key: 'freightCost', label: 'Frete (R$)' },
          { key: 'freightStatus', label: 'Situação do Frete' },
          { key: 'freightPaidAt', label: 'Pago em' },
        ]);
      }
      case 'Clientes':
        return exportTableCSV('Clientes', database.Clientes || [], [
          { key: 'name', label: 'Nome' },
          { key: 'contact', label: 'Contato' },
          { key: 'notes', label: 'Observações' },
        ]);
      case 'Clientes_Produtos':
      case 'Gestao_Clientes':
      case 'Vendas':
        return exportTableCSV('Vendas', withFreight(database, 'VENDA', sortByDateDescending(database.Vendas || [], (v) => v.date, (v) => v.createdAt)).map((v) => ({
          ...v,
          clientName: clientDisplayName(v as VendaRecord, database.Clientes),
          paidAt: v.status === 'PAID' ? v.paidAt : undefined,
        })), [
          { key: 'date', label: 'Data Venda' },
          { key: 'clientName', label: 'Nome Cliente' },
          { key: 'product', label: 'Produto' },
          { key: 'quantity', label: 'Quantidade' },
          { key: 'unitPrice', label: 'Preço Unitário (R$)' },
          { key: 'totalValue', label: 'Valor Total (R$)' },
          { key: 'status', label: 'Status' },
          { key: 'paidAt', label: 'Quitado em' },
          { key: 'freightCost', label: 'Frete (R$)' },
          { key: 'driverPlate', label: 'Motorista / Placa' },
          { key: 'freightStatus', label: 'Situação do Frete' },
          { key: 'notes', label: 'Observações' },
        ]);
      case 'Produtos':
        return exportTableCSV('Produtos', database.Produtos || [], [
          { key: 'name', label: 'Nome Produto' },
          { key: 'unitOfMeasure', label: 'Unidade de Medida' },
          { key: 'referencePrice', label: 'Preço de Referência' },
          { key: 'status', label: 'Status' },
        ]);
      default:
        return false;
    }
}
