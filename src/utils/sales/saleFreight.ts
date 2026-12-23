import { MotoristaRecord, VendaRecord } from '../../types';
import { findMatchedDriver, freightCostOrRate } from '../freightUtils';
import { roundCents } from '../maoDeObra';

export const suggestedFreight = (quantity: number, ratePerTon: number) => roundCents(quantity * ratePerTon);

export const isFreightPayable = (venda: VendaRecord) => venda.freightPayable === 'YES' || venda.freightPayable === true;

/** Valor do frete gravado; vendas antigas sem o campo valem quantidade x tarifa. */
export const storedFreightCost = (venda: VendaRecord, ratePerTon: number) =>
  freightCostOrRate(venda.freightCost, Number(venda.quantity) || 0, ratePerTon);

/** Frete já quitado com o motorista: valor e motorista só mudam depois de reverter o pagamento. */
export const hasPaidFreight = (venda: VendaRecord, ratePerTon: number) =>
  isFreightPayable(venda) && venda.freightStatus === 'PAID' && storedFreightCost(venda, ratePerTon) > 0;

/** Motorista cadastrado (`id`) ou avulso (só `plate`) de uma venda. Placa em branco nunca identifica ninguém. */
export function resolveSaleDriver(venda: VendaRecord, motoristas: MotoristaRecord[]): { id: string; plate: string } {
  const storedId = venda.driverId || venda.motoristaId || '';
  const driver = findMatchedDriver(motoristas, venda);
  const plate = (venda.driverPlate || '').trim() || (driver ? `${driver.name} / ${driver.licensePlate}` : (venda.licensePlate || '').trim());
  return { id: driver?.id || (plate ? storedId : ''), plate };
}
