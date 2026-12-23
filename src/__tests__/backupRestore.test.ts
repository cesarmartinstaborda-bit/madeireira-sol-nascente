import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';
import type { KlabinDatabase } from '../types';
import {
  BACKUP_FORMAT_ID,
  BACKUP_FORMAT_VERSION,
  MAX_BACKUP_FILE_BYTES,
  checkBackupFileSize,
  inspectAutoBackupEntry,
  parseBackupText,
  type ParsedBackup,
} from '../utils/backup/backupFile';
import { CLOUD_RESTORE_TIMEOUT_MS, RESTORE_CLOUD_PENDING_MESSAGE, buildRestoredDatabase, getCloudRestoreScope, performRestore, summarizeRestore } from '../utils/backup/backupRestore';
import { createAutoBackup, exportDatabaseJSON, sanitizeDatabase, saveDatabase, validateAndSanitizeBackupJSON } from '../utils/storage';

const ticket = { id: 't1', date: '2026-08-23', quantityTons: 2, pricePerTon: 50, status: 'PENDING', createdAt: '2026-08-23T12:00:00Z' };

function currentDatabase(): KlabinDatabase {
  const db = regressionDatabase();
  db.MaoDeObra_Tickets = [ticket as any];
  db.appSettings = {
    freightRatePerTon: 22,
    company: { name: 'Empresa Atual', cnpj: '12.345.678/0001-90', city: 'Telêmaco Borba', state: 'PR' },
    cycles: { lockedMonths: ['2026-07', '2026-08'] },
  };
  db.customLogo = 'data:image/png;base64,ATUAL';
  return sanitizeDatabase(db);
}

function parseOk(value: unknown): ParsedBackup {
  const result = parseBackupText(JSON.stringify(value));
  if (!result.ok) throw new Error(`backup recusado: ${result.error}`);
  return result.backup;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('validação do arquivo de backup', () => {
  it('1. recusa JSON alheio sem nenhuma coleção conhecida', () => {
    const result = parseBackupText('{"teste":"rodada 3"}');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/nenhuma coleção/i);
  });

  it('2. recusa JSON malformado, raiz que não é objeto e arquivo acima do limite', () => {
    const malformed = parseBackupText('{"Cargas": [');
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.error).toMatch(/JSON válido/);
    expect(parseBackupText('[1,2]').ok).toBe(false);
    expect(parseBackupText('"texto"').ok).toBe(false);

    expect(MAX_BACKUP_FILE_BYTES).toBe(10 * 1024 * 1024);
    expect(checkBackupFileSize(MAX_BACKUP_FILE_BYTES)).toBeNull();
    expect(checkBackupFileSize(MAX_BACKUP_FILE_BYTES + 1)).toMatch(/limite de 10 MB/);
    const huge = JSON.stringify({ Cargas: [], notas: 'x'.repeat(MAX_BACKUP_FILE_BYTES) });
    const oversized = parseBackupText(huge);
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.error).toMatch(/limite de 10 MB/);
  });

  it('6. recusa coleção conhecida com tipo errado ou itens que não são registros', () => {
    for (const bad of [
      { Cargas: { c1: {} } },
      { Cargas: [], Vendas: 'nada' },
      { Cargas: [null] },
      { Clientes: [{ id: 'cl1', name: 'X' }, [1, 2]] },
      { MaoDeObra_Tickets: [42] },
      { Cargas: [], appSettings: [] },
      { Cargas: [], customLogo: 123 },
    ]) {
      const result = parseBackupText(JSON.stringify(bad));
      expect(result.ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it('avisa sobre chaves desconhecidas sem bloquear', () => {
    const backup = parseOk({ Cargas: [], extra: 1 });
    expect(backup.warnings.some((w) => w.includes('"extra"'))).toBe(true);
  });
});

describe('restauração', () => {
  it('3. backup antigo sem marcador é aceito e restaura igual a antes', () => {
    const legacy = JSON.parse(readFileSync('qa-evidence-2026-08-26/Madeireira_Backup_2026-08-26_0230.json', 'utf8'));
    const backup = parseOk(legacy);
    expect(backup.hasMarker).toBe(false);
    expect(backup.exportedAt).toBeNull();
    const current = currentDatabase();
    const restored = buildRestoredDatabase(current, backup);
    // Referência independente: a validação anterior a esta correção, que substituía tudo.
    const before = validateAndSanitizeBackupJSON(JSON.parse(JSON.stringify(legacy))).sanitizedDb!;
    // Únicas diferenças intencionais: o que o arquivo não traz (Mão de Obra, anterior ao
    // módulo, e o logotipo) fica como estava em vez de ser zerado.
    expect('MaoDeObra_Tickets' in legacy).toBe(false);
    expect('customLogo' in legacy).toBe(false);
    expect(restored).toEqual({ ...before, MaoDeObra_Tickets: current.MaoDeObra_Tickets, customLogo: current.customLogo });
  });

  it('3b. cópia automática antiga sem Mão de Obra não zera os lançamentos atuais', () => {
    const old = regressionDatabase();
    delete (old as any).MaoDeObra_Tickets;
    const result = inspectAutoBackupEntry({ data: old, timestamp: '2026-09-01T10:00:00Z' });
    expect(result.ok).toBe(true);
    expect(result.backup!.presentCollections).not.toContain('MaoDeObra_Tickets');
    const restored = buildRestoredDatabase(currentDatabase(), result.backup!);
    expect(restored.MaoDeObra_Tickets).toHaveLength(1);
  });

  it('6b. coleção com registros, todos inválidos, é recusada em vez de zerar', async () => {
    const backup = parseOk({ Cargas: [{}, {}] });
    const current = currentDatabase();
    expect(summarizeRestore(current, backup).blockingError).toMatch(/Cargas Klabin.*nenhum é válido/);
    const persist = vi.fn(() => true);
    const outcome = await performRestore({
      current, backup, createSafetyBackup: () => true, persist, apply: vi.fn(), syncCloud: async () => ({ success: true }),
    });
    expect(outcome.status).toBe('failed');
    expect(persist).not.toHaveBeenCalled();
  });

  it('7c. cópia de segurança e gravação local informam falha real do armazenamento', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cota excedida', 'QuotaExceededError');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(createAutoBackup(currentDatabase(), { force: true })).toBe(false);
    expect(saveDatabase(currentDatabase(), { createBackup: false })).toBe(false);
  });

  it('4. backup novo com marcador é aceito e a exportação grava marcador, versão e data', async () => {
    let blob: Blob | undefined;
    Object.assign(URL, { createObjectURL: (b: Blob) => { blob = b; return 'blob:teste'; }, revokeObjectURL: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    exportDatabaseJSON(currentDatabase());
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob!);
    });
    const exported = JSON.parse(text);
    expect(exported.backupFormat).toBe(BACKUP_FORMAT_ID);
    expect(exported.backupFormatVersion).toBe(BACKUP_FORMAT_VERSION);
    expect(Number.isNaN(Date.parse(exported.exportedAt))).toBe(false);
    expect(exported.customLogo).toBe('data:image/png;base64,ATUAL');

    const backup = parseOk(exported);
    expect(backup.hasMarker).toBe(true);
    expect(backup.exportedAt).toBe(exported.exportedAt);
    expect(backup.warnings).toEqual([]);
    expect(backup.presentCollections).toHaveLength(7);

    expect(parseBackupText(JSON.stringify({ ...exported, backupFormat: 'outro-app' })).ok).toBe(false);
    expect(parseBackupText(JSON.stringify({ ...exported, backupFormatVersion: BACKUP_FORMAT_VERSION + 1 })).ok).toBe(false);
  });

  it('4b. aceita o envelope do Google Drive e lê o banco de dentro dele', () => {
    const backup = parseOk({ version: '1.0.0', exportTimestamp: '2026-08-20T12:00:00Z', database: regressionDatabase(), metadata: {} });
    expect(backup.presentCollections).toContain('Depositos_Klabin');
    expect(backup.warnings).toEqual([]);
  });

  it('5. backup parcial mantém coleções ausentes, Mão de Obra, configurações, meses trancados e logo', () => {
    const current = currentDatabase();
    const backup = parseOk({ Cargas: [], Depositos_Klabin: [{ id: 'd9', date: '2026-09-01', value: 50 }] });
    const restored = buildRestoredDatabase(current, backup);
    expect(restored.Cargas).toEqual([]);
    expect(restored.Depositos_Klabin.map((d) => d.id)).toEqual(['d9']);
    for (const key of ['Clientes', 'Vendas', 'Produtos', 'Motoristas', 'MaoDeObra_Tickets'] as const) {
      expect(restored[key]).toEqual(current[key]);
    }
    expect(restored.MaoDeObra_Tickets).toHaveLength(1);
    expect(restored.appSettings).toEqual(current.appSettings);
    expect(restored.appSettings?.cycles?.lockedMonths).toEqual(['2026-07', '2026-08']);
    expect(restored.customLogo).toBe(current.customLogo);

    const scope = getCloudRestoreScope(backup);
    expect(scope.collections.sort()).toEqual(['cargas', 'depositos']);
    expect(scope.settingsFields).toEqual([]);
  });

  it('5b. configurações presentes no backup valem, inclusive lista vazia de meses e logo nulo', () => {
    localStorage.setItem('klabin_locked_months', JSON.stringify(['2025-01']));
    const backup = parseOk({
      MaoDeObra_Tickets: [],
      customLogo: null,
      appSettings: { freightRatePerTon: 18, company: { name: 'Empresa do Backup' }, cycles: { lockedMonths: [] } },
    });
    const restored = buildRestoredDatabase(currentDatabase(), backup);
    expect(restored.MaoDeObra_Tickets).toEqual([]);
    expect(restored.customLogo).toBeUndefined();
    expect(restored.appSettings?.freightRatePerTon).toBe(18);
    expect(restored.appSettings?.company).toEqual({ name: 'Empresa do Backup', cnpj: undefined, city: undefined, state: undefined });
    expect(restored.appSettings?.cycles?.lockedMonths).toEqual([]);
    expect(restored.Cargas).toEqual(currentDatabase().Cargas);
    expect(getCloudRestoreScope(backup).settingsFields.sort()).toEqual([
      'appSettings.company', 'appSettings.companyName', 'appSettings.cycles.lockedMonths', 'appSettings.freightRatePerTon', 'customLogo',
    ]);
  });

  it('7. falha na cópia de segurança aborta sem alterar nada', async () => {
    const current = currentDatabase();
    const snapshot = JSON.stringify(current);
    const persist = vi.fn(() => true);
    const apply = vi.fn();
    const syncCloud = vi.fn(async () => ({ success: true }));
    const outcome = await performRestore({
      current,
      backup: parseOk({ Cargas: [] }),
      createSafetyBackup: () => false,
      persist,
      apply,
      syncCloud,
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.message).toMatch(/cópia de segurança/);
    expect(outcome.message).toMatch(/Nada foi alterado/);
    expect(persist).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    expect(syncCloud).not.toHaveBeenCalled();
    expect(JSON.stringify(current)).toBe(snapshot);
  });

  it('7b. falha ao gravar localmente aborta sem aplicar nem sincronizar', async () => {
    const apply = vi.fn();
    const syncCloud = vi.fn(async () => ({ success: true }));
    const outcome = await performRestore({
      current: currentDatabase(), backup: parseOk({ Cargas: [] }),
      createSafetyBackup: () => true, persist: () => false, apply, syncCloud,
    });
    expect(outcome.status).toBe('failed');
    expect(apply).not.toHaveBeenCalled();
    expect(syncCloud).not.toHaveBeenCalled();
  });

  it('sucesso só depois da nuvem; falha na nuvem vira aviso de pendência', async () => {
    const base = { current: currentDatabase(), backup: parseOk({ Cargas: [] }), createSafetyBackup: () => true, persist: () => true, apply: vi.fn() };
    const ok = await performRestore({ ...base, syncCloud: async () => ({ success: true }) });
    expect(ok).toMatchObject({ status: 'success', message: 'Backup restaurado com sucesso.' });
    const pending = await performRestore({ ...base, syncCloud: async () => ({ success: false }) });
    expect(pending.status).toBe('cloud-pending');
    expect(pending.message).toMatch(/próximo login/);
    expect(base.apply).toHaveBeenCalledTimes(2);
  });
});

describe('tempo limite e mensagens', () => {
  it('nuvem sem resposta: a restauração termina em 20 s com o aviso de nuvem pendente', async () => {
    vi.useFakeTimers();
    try {
      expect(CLOUD_RESTORE_TIMEOUT_MS).toBe(20_000);
      const apply = vi.fn();
      const outcome = performRestore({
        current: currentDatabase(), backup: parseOk({ Cargas: [] }),
        createSafetyBackup: () => true, persist: () => true, apply,
        syncCloud: () => new Promise(() => {}),
      });
      let settled = false;
      void outcome.then(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(CLOUD_RESTORE_TIMEOUT_MS - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await outcome).toEqual({ status: 'cloud-pending', message: RESTORE_CLOUD_PENDING_MESSAGE });
      expect(RESTORE_CLOUD_PENDING_MESSAGE).toBe('Backup restaurado neste computador. A nuvem será atualizada no próximo login.');
      expect(apply).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('mensagem de tamanho nunca repete o número do limite', () => {
    expect(checkBackupFileSize(10_485_774)).toBe('O arquivo tem 10,01 MB e passa do limite de 10 MB para backups.');
    expect(checkBackupFileSize(MAX_BACKUP_FILE_BYTES + 1)).toContain('10,01 MB');
    expect(checkBackupFileSize(15 * 1024 * 1024)).toContain('15,00 MB');
  });
});
