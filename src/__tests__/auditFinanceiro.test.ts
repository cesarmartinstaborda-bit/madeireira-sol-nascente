import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { computeDashboardMetrics } from '../utils/dashboard/computedMetrics';
import { sanitizeDatabase } from '../utils/storage';
import { regressionDatabase } from './fixtures/regressionDatabase';

let dir: string;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'sol-audit-')); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Roda o script de auditoria como na linha de comando e devolve o resumo dele. */
function audit(raw: unknown): Record<string, number> {
  const input = join(dir, 'banco.json');
  const output = join(dir, 'saida.json');
  rmSync(output, { force: true });
  writeFileSync(input, JSON.stringify(raw));
  spawnSync(process.execPath, ['scripts/audit-financeiro.js', input, `--json-out=${output}`]);
  return JSON.parse(readFileSync(output, 'utf8')).resumo;
}

const FRETE = 'Custo Total de Fretes (R$)';
const db = (over: object): any => ({ ...regressionDatabase(), Cargas: [], Vendas: [], ...over });
const carga = (over: object) => ({ ...regressionDatabase().Cargas[0], ...over });
const venda = (over: object) => ({ ...regressionDatabase().Vendas![0], ...over });

it.each([true, 'YES', 'SIM'])('carga do antigo Pro Cabos (%s) não tem frete', (proCabos) => {
  expect(audit(db({ Cargas: [carga({}), carga({ id: 'c2', proCabos })] }))[FRETE]).toBe(30);
});

it('venda cancelada não tem frete', () => {
  expect(audit(db({ Vendas: [venda({}), venda({ id: 'v2', status: 'CANCELLED' })] }))[FRETE]).toBe(45);
});

it('auditoria e app chegam aos mesmos centavos', () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T,>(options: T[]): T => options[Math.floor(random() * options.length)];
  const stored = (key: string, value: number) => (random() < 0.5 ? { [key]: value } : {});
  for (let round = 0; round < 60; round++) {
    const raw = db({
      Cargas: Array.from({ length: 8 }, (_, i) => ({
        id: `c${i}`, date: '2026-05-01', product: 'Pinus', quantityTons: Math.round(random() * 40000) / 1000 + 0.001, valuePerTon: Math.round(random() * 30000) / 100 + 0.01,
        ...stored('totalValue', random() * 5000), ...stored('freightCost', Math.round(random() * 50000) / 100),
        freightPayable: pick(['YES', 'NO', undefined]), deductFromBalance: pick(['YES', 'NO', undefined]), proCabos: pick([true, undefined, undefined]),
      })),
      Depositos_Klabin: Array.from({ length: 3 }, (_, i) => ({ id: `d${i}`, date: '2026-05-01', value: random() * 9000 + 1 })),
      Vendas: Array.from({ length: 3 }, (_, i) => ({
        id: `v${i}`, date: '2026-05-01', clientName: 'Cliente', quantity: Math.round(random() * 9000) / 1000 + 0.001, unitPrice: 10,
        status: pick(['CANCELLED', 'PAID', 'PENDING']), freightPayable: pick(['YES', 'NO']), freightCost: 50,
      })),
    });
    const resumo = audit(raw);
    const app = computeDashboardMetrics(sanitizeDatabase(structuredClone(raw)));
    expect(resumo['Saldo Líquido Disponível Klabin (R$)'], `saldo, rodada ${round}`).toBeCloseTo(app.saldoLiquidoKlabin, 2);
    expect(resumo['Total Abatido do Saldo Klabin (R$)'], `abatido, rodada ${round}`).toBeCloseTo(app.totalAbatido, 2);
    expect(resumo['Valor Total Compras de Cargas (R$)'], `compras, rodada ${round}`).toBeCloseTo(app.totalComprasVal, 2);
    expect(resumo[FRETE], `frete, rodada ${round}`).toBeCloseTo(app.totalFreteVal, 2);
  }
}, 60_000);
