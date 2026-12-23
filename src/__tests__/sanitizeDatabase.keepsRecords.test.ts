import { describe, expect, it } from 'vitest';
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
    expect(withDeposito({ date: undefined })[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(withDeposito({ value: 0 })).toHaveLength(0);
  });
});
