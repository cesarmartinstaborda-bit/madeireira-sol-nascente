import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeDashboardMetrics } from '../utils/dashboard/computedMetrics';
import { sanitizeDatabase } from '../utils/storage';
import { regressionDatabase } from './fixtures/regressionDatabase';

const withCarga = (over: Record<string, unknown>) => {
  const db: any = regressionDatabase();
  return sanitizeDatabase({ ...db, Cargas: [{ ...db.Cargas[0], ...over }] }).Cargas;
};
const withDeposito = (over: Record<string, unknown>) =>
  sanitizeDatabase({ ...regressionDatabase(), Depositos_Klabin: [{ id: 'd1', date: '2026-08-21', value: 1000, ...over }] }).Depositos_Klabin;

describe('a leitura do banco não apaga lançamento real', () => {
  it.each(['000', '0', 'TESTE', 'xxx'])('mantém carga com nota ou fornecedor "%s"', (text) => {
    expect(withCarga({ invoiceNumber: text })).toHaveLength(1);
    expect(withCarga({ supplier: text })).toHaveLength(1);
  });

  it.each([{ product: '' }, { quantityTons: 0 }, { valuePerTon: 0 }])('continua descartando carga inválida %o', (over) => {
    expect(withCarga(over)).toHaveLength(0);
  });

  it('mantém depósito sem data, usando o dia da criação quando houver', () => {
    expect(withDeposito({ date: undefined, createdAt: '2026-08-25T12:00:00Z' })).toMatchObject([{ value: 1000, date: '2026-08-25' }]);
    expect(withDeposito({ date: undefined })[0].date).toBe('2000-01-01');
    expect(withDeposito({ value: 0 })).toHaveLength(0);
  });
});

describe('lançamento sem data não depende do dia em que o banco é lido', () => {
  afterEach(() => { vi.useRealTimers(); });
  const readOn = (day: string, read: () => { date: string }[]) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${day}T15:00:00Z`));
    return read()[0].date;
  };

  it.each([
    [{}, '2000-01-01'],
    [{ createdAt: 'lixo' }, '2000-01-01'],
    [{ updatedAt: '2026-08-27T12:00:00Z' }, '2026-08-27'],
    [{ createdAt: '', updatedAt: '2026-08-27T12:00:00Z' }, '2026-08-27'],
    [{ createdAt: '2026-08-25T12:00:00Z', updatedAt: '2026-08-27T12:00:00Z' }, '2026-08-25'],
  ])('%o vira %s em depósitos e cargas', (over, expected) => {
    for (const date of [undefined, '', 'lixo']) {
      for (const day of ['2026-11-30', '2026-12-01']) {
        expect(readOn(day, () => withDeposito({ createdAt: undefined, ...over, date }))).toBe(expected);
        expect(readOn(day, () => withCarga({ createdAt: undefined, ...over, date }))).toBe(expected);
      }
    }
  });

  it('vale também para vendas e lançamentos de mão de obra', () => {
    const venda = { id: 'v', product: 'P', quantity: 1, unitPrice: 9, totalValue: 9, clientName: 'K' };
    const ticket = { id: 't', quantityTons: 3, pricePerTon: 10, totalValue: 30 };
    for (const day of ['2026-11-30', '2026-12-01']) {
      for (const [over, expected] of [[{}, '2000-01-01'], [{ createdAt: '2026-03-04T12:00:00Z' }, '2026-03-04']] as const) {
        expect(readOn(day, () => sanitizeDatabase({ Vendas: [{ ...venda, ...over }] }).Vendas)).toBe(expected);
        expect(readOn(day, () => sanitizeDatabase({ MaoDeObra_Tickets: [{ ...ticket, ...over }] }).MaoDeObra_Tickets!)).toBe(expected);
      }
    }
  });

  it('data em formato brasileiro ou com hora continua sendo aproveitada', () => {
    expect(withDeposito({ date: '21/08/2026' })[0].date).toBe('2026-08-21');
    expect(withCarga({ date: '2026-08-21T10:00:00Z' })[0].date).toBe('2026-08-21');
  });

  it('depósito e carga com a data fixa continuam contando no saldo', () => {
    const db: any = regressionDatabase();
    delete db.Cargas[0].date;
    delete db.Depositos_Klabin[0].date;
    expect(computeDashboardMetrics(sanitizeDatabase(db)).saldoLiquidoKlabin).toBe(800);
  });
});
