import { describe, expect, it } from 'vitest';
import { CargaRecord, DepositoKlabinRecord, KlabinDatabase } from '../types';
import {
  calcKlabinBalanceWithCarryover,
  splitKlabinRecordsByCompetency,
} from '../utils/klabinBalance';
import { computeDashboardMetrics } from '../utils/dashboard/computedMetrics';

const carga = (id: string, date: string, totalValue: number): CargaRecord => ({
  id,
  date,
  product: 'Pinus',
  productId: 'p1',
  quantityTons: 1,
  valuePerTon: totalValue,
  totalValue,
  deductFromBalance: true,
} as CargaRecord);

const deposito = (id: string, date: string, value: number): DepositoKlabinRecord => ({
  id,
  date,
  value,
  notes: '',
} as DepositoKlabinRecord);

// Julho aberto, Agosto trancado.
const cargas = [carga('c-jul', '2026-07-10', 150), carga('c-ago', '2026-08-20', 200)];
const depositos = [deposito('d-jul', '2026-07-11', 500), deposito('d-ago', '2026-08-21', 1000)];
const lockedMonths = ['2026-08'];

describe('splitKlabinRecordsByCompetency', () => {
  it('separa cargas e depósitos entre competência aberta e trancada', () => {
    const result = splitKlabinRecordsByCompetency(cargas, depositos, lockedMonths);
    expect(result.openCargas.map((c) => c.id)).toEqual(['c-jul']);
    expect(result.closedCargas.map((c) => c.id)).toEqual(['c-ago']);
    expect(result.openDepositos.map((d) => d.id)).toEqual(['d-jul']);
    expect(result.closedDepositos.map((d) => d.id)).toEqual(['d-ago']);
  });

  it('sem meses trancados, tudo fica aberto', () => {
    const result = splitKlabinRecordsByCompetency(cargas, depositos, []);
    expect(result.openCargas).toHaveLength(2);
    expect(result.closedCargas).toHaveLength(0);
  });
});

describe('calcKlabinBalanceWithCarryover: regra do Saldo Livre Klabin', () => {
  it('os totais são só das competências abertas', () => {
    const { totalDepositos, totalAbatido, movimento } = calcKlabinBalanceWithCarryover(cargas, depositos, lockedMonths);
    expect(totalDepositos).toBe(500);
    expect(totalAbatido).toBe(150);
    expect(movimento).toBe(350); // 500 (depósito jul) - 150 (carga jul)
  });

  it('a sobra das competências trancadas entra como saldo anterior', () => {
    const { saldoAnterior, saldo } = calcKlabinBalanceWithCarryover(cargas, depositos, lockedMonths);
    expect(saldoAnterior).toBe(800); // 1000 (depósito ago) - 200 (carga ago)
    expect(saldo).toBe(1150);
  });

  it('trancar ou destrancar uma competência não muda o saldo', () => {
    for (const locked of [[], ['2026-07'], ['2026-08'], ['2026-07', '2026-08']]) {
      expect(calcKlabinBalanceWithCarryover(cargas, depositos, locked).saldo).toBe(1150);
    }
  });
});

describe('computeDashboardMetrics — mesma fonte usada por Header/Configurações/Resumo/Caixa', () => {
  const baseDatabase: KlabinDatabase = {
    Cargas: cargas,
    Depositos_Klabin: depositos,
    Frete: [],
    Clientes: [],
    Produtos: [],
    Motoristas: [],
    Vendas: [],
    appSettings: { freightRatePerTon: 15, cycles: { lockedMonths } },
  } as unknown as KlabinDatabase;

  it('saldo, depósitos e abatido contam todas as competências e fecham entre si', () => {
    const metrics = computeDashboardMetrics(baseDatabase);
    expect(metrics.saldoLiquidoKlabin).toBe(1150);
    expect(metrics.saldoAnteriorKlabin).toBe(800);
    expect(metrics.totalDepositos).toBe(1500);
    expect(metrics.totalAbatido).toBe(350);
  });

  it('destrancar o mês no appSettings não muda o saldo, só o saldo anterior', () => {
    const reaberta: KlabinDatabase = {
      ...baseDatabase,
      appSettings: { ...baseDatabase.appSettings, cycles: { lockedMonths: [] } },
    };
    const metrics = computeDashboardMetrics(reaberta);
    expect(metrics.saldoLiquidoKlabin).toBe(1150);
    expect(metrics.saldoAnteriorKlabin).toBe(0);
  });

  it('volume e valor total de compras refletem o banco inteiro, como o saldo', () => {
    const metrics = computeDashboardMetrics(baseDatabase);
    expect(metrics.totalComprasVal).toBe(350); // 150 + 200, as duas cargas
  });
});
