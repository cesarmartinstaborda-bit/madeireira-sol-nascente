import { CargaRecord, DepositoKlabinRecord } from '../types';
import { isMonthLocked } from './formatters';

/**
 * Single source of truth for the Klabin balance: depósitos recebidos - cargas abatidas.
 *
 * The pieces are exposed separately because some views compute only one half over a
 * search-filtered subset (TableCargas, TableDepositos) rather than the whole database.
 *
 * Note: `sanitizeDatabase` normalizes `deductFromBalance` to a real boolean before any
 * of these run, so in practice only the `=== true` branch fires. The `'YES'` branch is
 * kept to match the behavior of the call sites this replaced.
 */
export function isDeductedFromBalance(carga: CargaRecord): boolean {
  return carga.deductFromBalance === 'YES' || (carga.deductFromBalance as any) === true;
}

// Cada lançamento entra na soma já em centavos, como aparece na tela. Assim o saldo fecha
// igual em qualquer divisão por mês. O `|| 0` evita o "-R$ 0,00".
const toCents = (value: number): number =>
  Math.round(parseFloat((value * 100).toPrecision(12))) / 100 || 0;

const sumCents = (values: unknown[]): number =>
  toCents(values.reduce<number>((acc, v) => acc + toCents(Number(v) || 0), 0));

/** Sum of `totalValue` over all given cargas, deducted from the balance or not. */
export function sumCargas(cargas: CargaRecord[]): number {
  return sumCents((cargas || []).map((c) => c.totalValue));
}

/** Sum of `totalValue` over the cargas that are deducted from the Klabin balance. */
export function sumDeductedFromBalance(cargas: CargaRecord[]): number {
  return sumCargas((cargas || []).filter(isDeductedFromBalance));
}

/** Sum of `value` over deposit records. */
export function sumDepositos(depositos: DepositoKlabinRecord[]): number {
  return sumCents((depositos || []).map((d) => d.value));
}

export interface KlabinBalance {
  /** Saldo que veio de antes dos registros informados (0 quando não há). */
  saldoAnterior: number;
  totalDepositos: number;
  totalAbatido: number;
  /** Depósitos menos abatido, sem o saldo anterior. */
  movimento: number;
  /** Saldo anterior mais o movimento. */
  saldo: number;
}

/**
 * Fórmula única do saldo: saldo anterior + depósitos - cargas abatidas.
 *
 * Com o banco inteiro e sem `saldoAnterior`, o resultado é o "Saldo Livre Klabin"
 * (Painel, cabeçalho, Configurações e relatório consolidado).
 */
export function calcKlabinBalance(input: {
  cargas: CargaRecord[];
  depositos: DepositoKlabinRecord[];
  saldoAnterior?: number;
}): KlabinBalance {
  const saldoAnterior = toCents(input.saldoAnterior || 0);
  const totalDepositos = sumDepositos(input.depositos);
  const totalAbatido = sumDeductedFromBalance(input.cargas);
  const movimento = toCents(totalDepositos - totalAbatido);
  return {
    saldoAnterior,
    totalDepositos,
    totalAbatido,
    movimento,
    saldo: toCents(saldoAnterior + movimento),
  };
}

export interface OpenClosedKlabinRecords {
  openCargas: CargaRecord[];
  closedCargas: CargaRecord[];
  openDepositos: DepositoKlabinRecord[];
  closedDepositos: DepositoKlabinRecord[];
}

/**
 * Single source of truth for which Klabin records belong to an open
 * competency vs. a closed one (`appSettings.cycles.lockedMonths`). It only
 * decides on which screen a record is listed (Klabin or Histórico): the
 * "Saldo Livre Klabin" counts both sides.
 */
export function splitKlabinRecordsByCompetency(
  cargas: CargaRecord[],
  depositos: DepositoKlabinRecord[],
  lockedMonths: string[]
): OpenClosedKlabinRecords {
  const openCargas: CargaRecord[] = [];
  const closedCargas: CargaRecord[] = [];
  (cargas || []).forEach((c) =>
    (isMonthLocked(c.date, lockedMonths) ? closedCargas : openCargas).push(c)
  );

  const openDepositos: DepositoKlabinRecord[] = [];
  const closedDepositos: DepositoKlabinRecord[] = [];
  (depositos || []).forEach((d) =>
    (isMonthLocked(d.date, lockedMonths) ? closedDepositos : openDepositos).push(d)
  );

  return { openCargas, closedCargas, openDepositos, closedDepositos };
}

/**
 * "Saldo Livre Klabin" separado para a tela Klabin: o que sobrou (ou faltou) nos meses
 * trancados vira saldo anterior e os totais são só dos meses abertos. Trancar ou
 * destrancar um mês muda a divisão, nunca o `saldo`.
 */
export function calcKlabinBalanceWithCarryover(
  cargas: CargaRecord[],
  depositos: DepositoKlabinRecord[],
  lockedMonths: string[]
): KlabinBalance {
  const { openCargas, closedCargas, openDepositos, closedDepositos } =
    splitKlabinRecordsByCompetency(cargas, depositos, lockedMonths);
  const { saldo: saldoAnterior } = calcKlabinBalance({ cargas: closedCargas, depositos: closedDepositos });
  return calcKlabinBalance({ cargas: openCargas, depositos: openDepositos, saldoAnterior });
}

/**
 * Saldo de um mês (AAAA-MM) no Histórico: `saldoAnterior` é tudo antes dele, inclusive meses
 * que continuam abertos; `movimento` é o do mês e `saldo` é o acumulado até o fim dele.
 */
export function calcKlabinBalanceUntilMonth(
  cargas: CargaRecord[],
  depositos: DepositoKlabinRecord[],
  monthKey: string
): KlabinBalance {
  const monthOf = (record: { date: string }) => (record.date || '').slice(0, 7);
  const { saldo: saldoAnterior } = calcKlabinBalance({
    cargas: cargas.filter((c) => monthOf(c) < monthKey),
    depositos: depositos.filter((d) => monthOf(d) < monthKey),
  });
  return calcKlabinBalance({
    cargas: cargas.filter((c) => monthOf(c) === monthKey),
    depositos: depositos.filter((d) => monthOf(d) === monthKey),
    saldoAnterior,
  });
}
