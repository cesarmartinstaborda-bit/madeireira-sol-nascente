import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';

const sdk = vi.hoisted(() => ({
  getDocs: vi.fn(), setDoc: vi.fn(), commit: vi.fn(), sets: vi.fn(), deletes: vi.fn(),
}));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [], getApp: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}), collection: (_db: any, name: string) => name, doc: (_db: any, col: string, id: string) => `${col}/${id}`,
  getDoc: vi.fn(), getDocs: sdk.getDocs, getDocsFromServer: sdk.getDocs, setDoc: sdk.setDoc, deleteDoc: vi.fn(),
  onSnapshot: () => () => {},
  writeBatch: () => ({ set: sdk.sets, delete: sdk.deletes, commit: sdk.commit }),
}));

import {
  flushPendingFirestoreUpserts,
  isFirestoreSyncSuspended,
  restoreFirestoreAuthoritatively,
  retryPendingFirestoreRestore,
  syncFirestoreSettings,
  upsertFirestoreRecord,
  getPendingFirestoreUpserts,
} from '../utils/firebaseSync';
import {
  hasPendingFirestoreRestore,
  markPendingFirestoreRestore,
  readPendingFirestoreRestore,
  readPendingFirestoreSettings,
  widenWithPendingRestoreScope,
} from '../utils/firestorePendingOps';
import { parseBackupText } from '../utils/backup/backupFile';
import { buildRestoredDatabase, getCloudRestoreScope } from '../utils/backup/backupRestore';
import { sanitizeDatabase } from '../utils/storage';

const remote: Record<string, string[]> = {
  cargas: ['c1', 'c-outra-maquina'],
  depositos: ['d1', 'd-outra-maquina'],
  maoDeObraTickets: ['t-outra-maquina'],
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  sdk.getDocs.mockImplementation(async (col: string) => ({ empty: !remote[col], docs: (remote[col] || []).map((id) => ({ id })) }));
  sdk.commit.mockResolvedValue(undefined);
  sdk.setDoc.mockRejectedValue(new Error('offline'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

function partialBackup() {
  const result = parseBackupText(JSON.stringify({ Depositos_Klabin: [{ id: 'd9', date: '2026-09-01', value: 50 }] }));
  if (!result.ok) throw new Error(result.error);
  return result.backup;
}

it('8. com a nuvem ligada, coleção ausente no backup não gera leitura nem exclusão no Firestore', async () => {
  const current = sanitizeDatabase(regressionDatabase());
  const backup = partialBackup();
  const restored = buildRestoredDatabase(current, backup);
  const scope = getCloudRestoreScope(backup);

  expect(await restoreFirestoreAuthoritatively(restored, scope)).toEqual({ success: true });

  const readCollections = sdk.getDocs.mock.calls.map(([col]) => col);
  expect(readCollections).toEqual(['depositos']);
  const deleted = sdk.deletes.mock.calls.map(([ref]) => ref);
  expect(deleted.sort()).toEqual(['depositos/d-outra-maquina', 'depositos/d1']);
  const written = sdk.sets.mock.calls.map(([ref]) => ref);
  expect(written).toEqual(['depositos/d9']);
  expect(hasPendingFirestoreRestore()).toBe(false);
});

it('8b. fila pendente de coleção ausente sobrevive, e a nova tentativa respeita o mesmo escopo', async () => {
  await upsertFirestoreRecord('cargas', { id: 'c-fila', date: '2026-09-02' });
  expect(getPendingFirestoreUpserts()).toHaveLength(1);

  const current = sanitizeDatabase(regressionDatabase());
  const backup = partialBackup();
  const restored = buildRestoredDatabase(current, backup);
  sdk.commit.mockRejectedValueOnce(new Error('offline'));
  expect((await restoreFirestoreAuthoritatively(restored, getCloudRestoreScope(backup))).success).toBe(false);
  expect(readPendingFirestoreRestore()).toMatchObject({ pending: true, scope: { collections: ['depositos'], settingsFields: [] } });

  sdk.getDocs.mockClear(); sdk.deletes.mockClear();
  expect((await restoreFirestoreAuthoritatively(restored, readPendingFirestoreRestore().scope)).success).toBe(true);
  expect(sdk.getDocs.mock.calls.map(([col]) => col)).toEqual(['depositos']);
  expect(sdk.deletes.mock.calls.every(([ref]) => String(ref).startsWith('depositos/'))).toBe(true);
  expect(getPendingFirestoreUpserts().map((p) => p.record.id)).toEqual(['c-fila']);
  expect(hasPendingFirestoreRestore()).toBe(false);
});

it('8c. configurações presentes vão só nos campos do backup, com mergeFields', async () => {
  const result = parseBackupText(JSON.stringify({ Cargas: [], appSettings: { freightRatePerTon: 18 } }));
  if (!result.ok) throw new Error(result.error);
  const restored = buildRestoredDatabase(sanitizeDatabase(regressionDatabase()), result.backup);
  await restoreFirestoreAuthoritatively(restored, getCloudRestoreScope(result.backup));
  const settings = sdk.sets.mock.calls.find(([ref]) => ref === 'settings/global')!;
  expect(settings[2]).toEqual({ mergeFields: ['appSettings.freightRatePerTon'] });
  expect(settings[1].appSettings.freightRatePerTon).toBe(18);
});

it('8d. restauração descarta fila de settings obsoleta e não a reenvia por cima do servidor depois', async () => {
  // Trava de mês feita offline antes da restauração: fica na fila porque setDoc rejeita por padrão neste arquivo.
  await syncFirestoreSettings({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });
  expect(readPendingFirestoreSettings()).not.toBeNull();

  const current = sanitizeDatabase(regressionDatabase());
  current.appSettings = { ...current.appSettings, cycles: { lockedMonths: ['2026-10'] } };
  expect((await restoreFirestoreAuthoritatively(current)).success).toBe(true);
  expect(readPendingFirestoreSettings()).toBeNull(); // obsoleta: a restauração já é o retrato novo

  sdk.setDoc.mockClear();
  await flushPendingFirestoreUpserts();
  expect(sdk.setDoc).not.toHaveBeenCalled(); // sem isso, reenviaria 2026-11 por cima do 2026-10 recém-gravado
});

it('marcador pendente antigo (só a data) continua valendo para todas as coleções', () => {
  localStorage.setItem('klabin_firestore_pending_restore_v1', '2026-11-01T10:00:00.000Z');
  expect(readPendingFirestoreRestore()).toEqual({ pending: true, scope: undefined });
});

it('nova restauração com outra pendente soma os escopos; com marcador antigo vira escopo total', () => {
  const a = { collections: ['cargas'], settingsFields: ['customLogo'] };
  const b = { collections: ['depositos'], settingsFields: ['appSettings.freightRatePerTon'] };
  expect(widenWithPendingRestoreScope(b)).toEqual(b);
  markPendingFirestoreRestore(a);
  expect(widenWithPendingRestoreScope(b)).toEqual({
    collections: ['cargas', 'depositos'], settingsFields: ['customLogo', 'appSettings.freightRatePerTon'],
  });
  localStorage.setItem('klabin_firestore_pending_restore_v1', '2026-11-01T10:00:00.000Z');
  expect(widenWithPendingRestoreScope(b)).toBeUndefined();
});

it('sem conexão: a marca com o escopo é gravada antes de qualquer espera e nada é enviado ao Firestore', async () => {
  const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const backup = partialBackup();
  const restored = buildRestoredDatabase(sanitizeDatabase(regressionDatabase()), backup);
  const result = await restoreFirestoreAuthoritatively(restored, getCloudRestoreScope(backup));
  expect(result).toMatchObject({ success: false, offline: true });
  expect(readPendingFirestoreRestore()).toMatchObject({ pending: true, scope: { collections: ['depositos'] } });
  expect(sdk.getDocs).not.toHaveBeenCalled();
  expect(sdk.commit).not.toHaveBeenCalled();
  onLine.mockRestore();
});

it('commit sem resposta: a marca já está gravada enquanto a nuvem espera', async () => {
  let confirm!: () => void;
  sdk.commit.mockImplementationOnce(() => new Promise<void>((resolve) => { confirm = resolve; }));
  const backup = partialBackup();
  const restored = buildRestoredDatabase(sanitizeDatabase(regressionDatabase()), backup);
  const run = restoreFirestoreAuthoritatively(restored, getCloudRestoreScope(backup));
  expect(readPendingFirestoreRestore()).toMatchObject({ pending: true, scope: { collections: ['depositos'] } });
  await vi.waitFor(() => expect(sdk.commit).toHaveBeenCalledTimes(1));
  expect(hasPendingFirestoreRestore()).toBe(true);
  // Confirma no fim: a fila de rodadas é única no módulo e não pode ficar presa para os outros testes.
  confirm();
  await run;
});

it('uma rodada por vez; a confirmação atrasada só apaga a própria marca e a nova tentativa usa os dados do momento', async () => {
  let confirmFirst!: () => void;
  sdk.commit.mockImplementationOnce(() => new Promise<void>((resolve) => { confirmFirst = resolve; }));
  const backup = partialBackup();
  const restored = buildRestoredDatabase(sanitizeDatabase(regressionDatabase()), backup);
  const first = restoreFirestoreAuthoritatively(restored, getCloudRestoreScope(backup));
  await vi.waitFor(() => expect(sdk.commit).toHaveBeenCalledTimes(1));

  let latest = restored;
  const second = retryPendingFirestoreRestore(() => latest);
  latest = { ...restored, Depositos_Klabin: [] };
  await new Promise((r) => setTimeout(r, 10));
  // A segunda rodada não lê nem grava nada enquanto a primeira não termina.
  expect(sdk.getDocs).toHaveBeenCalledTimes(1);
  expect(sdk.commit).toHaveBeenCalledTimes(1);

  confirmFirst();
  expect((await first).success).toBe(true);
  // A marca agora é da segunda rodada: a confirmação atrasada da primeira não a apaga.
  expect(hasPendingFirestoreRestore()).toBe(true);
  expect((await second).success).toBe(true);
  expect(sdk.getDocs).toHaveBeenCalledTimes(2);
  expect(sdk.sets.mock.calls.filter(([ref]) => String(ref).startsWith('depositos/')).map(([ref]) => ref)).toEqual(['depositos/d9']);
  expect(hasPendingFirestoreRestore()).toBe(false);
});


it('mudança feita enquanto a restauração lê a nuvem entra na restauração', async () => {
  let latest = sanitizeDatabase(regressionDatabase());
  sdk.getDocs.mockImplementation(async () => {
    latest = { ...latest, appSettings: { ...latest.appSettings!, freightRatePerTon: 21 } };
    return { empty: true, docs: [] };
  });
  expect((await restoreFirestoreAuthoritatively(() => latest)).success).toBe(true);
  expect(sdk.sets.mock.calls.find(([ref]) => ref === 'settings/global')![1].appSettings.freightRatePerTon).toBe(21);
});

it('configurações vão no primeiro lote, antes de qualquer mudança feita entre dois lotes', async () => {
  const db = sanitizeDatabase(regressionDatabase());
  db.Depositos_Klabin = Array.from({ length: 450 }, (_, i) => ({ id: `d${i}`, date: '2026-09-01', value: 1 }));
  let inFirstBatch = false;
  sdk.commit.mockImplementationOnce(async () => { inFirstBatch = sdk.sets.mock.calls.some(([ref]) => ref === 'settings/global'); });
  await restoreFirestoreAuthoritatively(db);
  expect(sdk.commit).toHaveBeenCalledTimes(2);
  expect(inFirstBatch).toBe(true);
});

it('a sincronização volta a funcionar depois da restauração, com ou sem falha', async () => {
  const db = sanitizeDatabase(regressionDatabase());
  sdk.getDocs.mockImplementationOnce(async () => { expect(isFirestoreSyncSuspended()).toBe(true); throw new Error('offline'); });
  expect((await restoreFirestoreAuthoritatively(db)).success).toBe(false);
  expect(isFirestoreSyncSuspended()).toBe(false);
  expect((await restoreFirestoreAuthoritatively(() => { throw new Error('falha'); })).success).toBe(false);
  expect(isFirestoreSyncSuspended()).toBe(false);
  expect((await restoreFirestoreAuthoritatively(db)).success).toBe(true);
  expect(isFirestoreSyncSuspended()).toBe(false);
});
