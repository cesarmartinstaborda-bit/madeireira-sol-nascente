import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// A configuração do app é trocada por um projeto "demo-" antes de qualquer import do
// firebaseSync, e todo Firestore criado é ligado ao emulador local na hora da criação.
vi.mock('../../firebase-applet-config.json', () => ({
  default: {
    apiKey: 'demo-api-key',
    authDomain: `${process.env.FIRESTORE_EMULATOR_PROJECT_ID}.firebaseapp.com`,
    projectId: process.env.FIRESTORE_EMULATOR_PROJECT_ID,
    appId: 'demo-app-id',
    storageBucket: '',
    messagingSenderId: '',
    firestoreDatabaseId: '(default)',
  },
}));
const testHooks = vi.hoisted(() => ({ afterServerRead: undefined as undefined | (() => Promise<void>) }));
vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  const connected = new WeakSet<object>();
  return {
    ...actual,
    // Permite derrubar a conexão logo depois da leitura dos órfãos, antes do commit.
    getDocsFromServer: async (...args: Parameters<typeof actual.getDocsFromServer>) => {
      const result = await actual.getDocsFromServer(...args);
      await testHooks.afterServerRead?.();
      return result;
    },
    getFirestore: (...args: Parameters<typeof actual.getFirestore>) => {
      const firestore = (actual.getFirestore as (...a: unknown[]) => ReturnType<typeof actual.getFirestore>)(...args);
      if (!connected.has(firestore)) {
        const [host, port] = String(process.env.FIRESTORE_EMULATOR_HOST).split(':');
        actual.connectFirestoreEmulator(firestore, host, Number(port));
        connected.add(firestore);
      }
      return firestore;
    },
  };
});

import {
  collection, disableNetwork, doc, enableNetwork, type Firestore, getDoc, getDocsFromServer, setDoc, terminate,
} from 'firebase/firestore';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID } from './emulatorGuard';
import { regressionDatabase } from '../__tests__/fixtures/regressionDatabase';
import type { KlabinDatabase } from '../types';
import {
  flushPendingFirestoreUpserts, getFirestoreDb, restoreFirestoreAuthoritatively, retryPendingFirestoreRestore,
  subscribeToFirestore, syncFirestoreSettings,
} from '../utils/firebaseSync';
import {
  hasPendingFirestoreRestore, markPendingFirestoreSettings, readPendingFirestoreRestore, readPendingFirestoreSettings,
} from '../utils/firestorePendingOps';
import { parseBackupText } from '../utils/backup/backupFile';
import {
  CLOUD_RESTORE_TIMEOUT_MS, RESTORE_CLOUD_PENDING_MESSAGE, RESTORE_SUCCESS_MESSAGE, performRestore,
} from '../utils/backup/backupRestore';
import { createAutoBackup, loadDatabase, sanitizeDatabase, saveDatabase } from '../utils/storage';

const COLLECTIONS = ['cargas', 'depositos', 'clientes', 'vendas', 'produtos', 'motoristas', 'maoDeObraTickets'] as const;
const ticket = { id: 't1', date: '2026-08-23', ticket: null, weightKg: null, quantityTons: 2, isTora: false, status: 'PENDING', paidAt: null, clientName: null, pricePerTon: 50, laborPerTon: 50, toraPerTon: 0, priceManual: false, totalValue: 100, notes: null, createdAt: '2026-08-23T12:00:00.000Z', updatedAt: '2026-08-23T12:00:00.000Z' };

let firestore: Firestore;
/** Estado do app em memória, como o ref do hook `useKlabinDatabase`. */
let appState: KlabinDatabase;

function localDatabase(): KlabinDatabase {
  const db = regressionDatabase();
  db.MaoDeObra_Tickets = [ticket as any];
  return sanitizeDatabase(db);
}

const recordsOf = (db: KlabinDatabase): Record<(typeof COLLECTIONS)[number], any[]> => ({
  cargas: db.Cargas, depositos: db.Depositos_Klabin, clientes: db.Clientes || [], vendas: db.Vendas || [],
  produtos: db.Produtos || [], motoristas: db.Motoristas || [], maoDeObraTickets: db.MaoDeObra_Tickets || [],
});

async function clearEmulator() {
  const url = `http://${EMULATOR_HOST}/emulator/v1/projects/${EMULATOR_PROJECT_ID}/databases/(default)/documents`;
  const response = await fetch(url, { method: 'DELETE' });
  if (!response.ok) throw new Error(`Falha ao limpar o emulador: ${response.status}`);
}

/** Nuvem igual ao banco local, mais um documento em cada coleção criado por "outra máquina". */
async function seedCloud(db: KlabinDatabase) {
  for (const [name, records] of Object.entries(recordsOf(db))) {
    for (const record of records) await setDoc(doc(firestore, name, String(record.id)), JSON.parse(JSON.stringify(record)));
    await setDoc(doc(firestore, name, `${name}-outra-maquina`), { id: `${name}-outra-maquina`, origem: 'outra máquina' });
  }
  await setDoc(doc(firestore, 'settings', 'global'), {
    appSettings: {
      freightRatePerTon: 99, company: { name: 'Empresa da Nuvem', cnpj: '00.000.000/0001-00' }, companyName: 'Empresa da Nuvem',
      klabin: { defaultDeductFromBalance: false }, cycles: { lockedMonths: ['2026-01'] },
    },
    customLogo: 'data:image/png;base64,NUVEM',
  });
}

async function cloudIds(name: string): Promise<string[]> {
  return (await getDocsFromServer(collection(firestore, name))).docs.map((d) => d.id).sort();
}

async function cloudSnapshot() {
  const out: Record<string, string[]> = {};
  for (const name of COLLECTIONS) out[name] = await cloudIds(name);
  return out;
}

/** Mesmo encadeamento do App: cópia de segurança, gravação local e nuvem com o estado atual. */
async function restoreLikeApp(backupContent: unknown) {
  const parsed = parseBackupText(JSON.stringify(backupContent));
  if (!parsed.ok) throw new Error(parsed.error);
  return performRestore({
    current: appState,
    backup: parsed.backup,
    createSafetyBackup: (current) => createAutoBackup(current, { force: true }),
    persist: (restored) => saveDatabase(restored, { createBackup: false }),
    apply: (restored) => { appState = restored; },
    syncCloud: (_restored, scope) => restoreFirestoreAuthoritatively(() => appState, scope),
  });
}

const cargaDoBackup = () => ({ ...regressionDatabase().Cargas[0], id: 'c-backup' });

beforeAll(() => {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore não inicializou com a configuração de teste.');
  // Segunda trava: o app precisa estar no projeto "demo-" e ligado ao emulador local.
  expect(db.app.options.projectId).toBe(EMULATOR_PROJECT_ID);
  expect(EMULATOR_PROJECT_ID.startsWith('demo-')).toBe(true);
  expect(JSON.stringify((db as any).toJSON())).toContain(EMULATOR_HOST);
  firestore = db;
});

beforeEach(async () => {
  await enableNetwork(firestore);
  await clearEmulator();
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  testHooks.afterServerRead = undefined;
  appState = localDatabase();
  saveDatabase(appState, { createBackup: false });
  await seedCloud(localDatabase());
});

afterAll(async () => {
  if (firestore) await terminate(firestore);
});

describe('restauração contra o emulador do Firestore', () => {
  it('backup parcial só com Cargas não toca nenhum documento das outras coleções', async () => {
    const before = await cloudSnapshot();
    const outcome = await restoreLikeApp({ Cargas: [cargaDoBackup()] });
    expect(outcome).toEqual({ status: 'success', message: RESTORE_SUCCESS_MESSAGE });

    const after = await cloudSnapshot();
    expect(after.cargas).toEqual(['c-backup']);
    for (const name of COLLECTIONS.filter((c) => c !== 'cargas')) expect(after[name]).toEqual(before[name]);
    expect((await getDoc(doc(firestore, 'depositos', 'depositos-outra-maquina'))).data()).toEqual({ id: 'depositos-outra-maquina', origem: 'outra máquina' });
    const settings = (await getDoc(doc(firestore, 'settings', 'global'))).data()!;
    expect(settings.appSettings.freightRatePerTon).toBe(99);
    expect(settings.customLogo).toBe('data:image/png;base64,NUVEM');
    expect(hasPendingFirestoreRestore()).toBe(false);
  });

  it('backup completo apaga órfãos só nas coleções presentes', async () => {
    const full = JSON.parse(JSON.stringify(regressionDatabase()));
    expect('MaoDeObra_Tickets' in full).toBe(false);
    const outcome = await restoreLikeApp(full);
    expect(outcome.status).toBe('success');

    const after = await cloudSnapshot();
    for (const name of COLLECTIONS.filter((c) => c !== 'maoDeObraTickets')) {
      expect(after[name]).toEqual(recordsOf(localDatabase())[name].map((r) => String(r.id)).sort());
    }
    expect(after.maoDeObraTickets).toEqual(['maoDeObraTickets-outra-maquina', 't1']);
  });

  it('settings/global recebe só as unidades presentes, com merge', async () => {
    const outcome = await restoreLikeApp({
      Cargas: regressionDatabase().Cargas,
      appSettings: { freightRatePerTon: 18, company: { name: 'Empresa do Backup' } },
    });
    expect(outcome.status).toBe('success');
    const settings = (await getDoc(doc(firestore, 'settings', 'global'))).data()!;
    expect(settings.appSettings.freightRatePerTon).toBe(18);
    expect(settings.appSettings.company).toEqual({ name: 'Empresa do Backup' });
    expect(settings.appSettings.companyName).toBe('Empresa do Backup');
    expect(settings.appSettings.cycles).toEqual({ lockedMonths: ['2026-01'] });
    expect(settings.appSettings.klabin).toEqual({ defaultDeductFromBalance: false });
    expect(settings.customLogo).toBe('data:image/png;base64,NUVEM');
  });

  it('sem conexão falha na hora com a marca pendente; ao reconectar, a nova tentativa do login muda só o escopo', async () => {
    const before = await cloudSnapshot();
    await disableNetwork(firestore);
    const startedAt = Date.now();
    const outcome = await restoreLikeApp({ Cargas: [cargaDoBackup()] });
    expect(Date.now() - startedAt).toBeLessThan(CLOUD_RESTORE_TIMEOUT_MS);
    expect(outcome).toEqual({ status: 'cloud-pending', message: RESTORE_CLOUD_PENDING_MESSAGE });
    expect(readPendingFirestoreRestore()).toMatchObject({ pending: true, scope: { collections: ['cargas'], settingsFields: [] } });
    expect(loadDatabase().Cargas.map((c) => c.id)).toEqual(['c-backup']);

    await enableNetwork(firestore);
    expect(await cloudSnapshot()).toEqual(before);

    // Mesma chamada que o app faz no login quando há restauração pendente.
    const retry = retryPendingFirestoreRestore(() => appState);
    const limit = new Promise<'travou'>((resolve) => setTimeout(() => resolve('travou'), CLOUD_RESTORE_TIMEOUT_MS));
    expect(await Promise.race([retry, limit])).toEqual({ success: true });

    const after = await cloudSnapshot();
    expect(after.cargas).toEqual(['c-backup']);
    for (const name of COLLECTIONS.filter((c) => c !== 'cargas')) expect(after[name]).toEqual(before[name]);
    expect(hasPendingFirestoreRestore()).toBe(false);
  });

  it('conexão cai entre a leitura e o commit: o diálogo sai no tempo limite e a confirmação atrasada apaga a marca', async () => {
    const before = await cloudSnapshot();
    testHooks.afterServerRead = async () => {
      testHooks.afterServerRead = undefined;
      await disableNetwork(firestore);
    };
    const startedAt = Date.now();
    const outcome = await restoreLikeApp({ Cargas: [cargaDoBackup()] });
    const elapsed = Date.now() - startedAt;
    expect(elapsed).toBeGreaterThanOrEqual(CLOUD_RESTORE_TIMEOUT_MS - 50);
    expect(elapsed).toBeLessThan(CLOUD_RESTORE_TIMEOUT_MS + 5_000);
    expect(outcome).toEqual({ status: 'cloud-pending', message: RESTORE_CLOUD_PENDING_MESSAGE });
    expect(readPendingFirestoreRestore()).toMatchObject({ pending: true, scope: { collections: ['cargas'], settingsFields: [] } });

    // O lote ficou na fila do SDK; ao voltar a rede ele é confirmado e a própria rodada apaga a marca.
    await enableNetwork(firestore);
    await vi.waitFor(() => expect(hasPendingFirestoreRestore()).toBe(false), { timeout: 15_000, interval: 100 });
    const after = await cloudSnapshot();
    expect(after.cargas).toEqual(['c-backup']);
    for (const name of COLLECTIONS.filter((c) => c !== 'cargas')) expect(after[name]).toEqual(before[name]);
  });

  it('marca pendente no formato antigo, só com a data, vale para as 7 coleções', async () => {
    localStorage.setItem('klabin_firestore_pending_restore_v1', '2026-11-01T10:00:00.000Z');
    expect(readPendingFirestoreRestore()).toEqual({ pending: true, scope: undefined });
    expect((await retryPendingFirestoreRestore(() => appState)).success).toBe(true);

    const after = await cloudSnapshot();
    for (const name of COLLECTIONS) {
      expect(after[name]).toEqual(recordsOf(localDatabase())[name].map((r) => String(r.id)).sort());
    }
    expect(hasPendingFirestoreRestore()).toBe(false);
  });

  it('trava pendente de mudança offline em configurações sobrevive a um backup só com Cargas e sobe ao servidor depois', async () => {
    // markPendingFirestoreSettings é o mesmo primitivo local que syncFirestoreSettings usa antes
    // de tentar a rede: reproduz o estado de "trancou um mês offline" sem depender de timing de
    // retry automático do SDK do Firestore ao reconectar, o que seria uma corrida nesta rodada.
    markPendingFirestoreSettings({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });

    // Backup só com Cargas, sem appSettings: fora do escopo da restauração.
    const outcome = await restoreLikeApp({ Cargas: [cargaDoBackup()] });
    expect(outcome.status).toBe('success');

    // A trava continua pendente — a restauração não a descartou.
    expect(readPendingFirestoreSettings()).toEqual({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });
    const settingsAfterRestore = (await getDoc(doc(firestore, 'settings', 'global'))).data()!;
    expect(settingsAfterRestore.appSettings.cycles.lockedMonths).toEqual(['2026-01']); // nuvem ainda não recebeu a trava

    await flushPendingFirestoreUpserts();
    expect(readPendingFirestoreSettings()).toBeNull();
    const settingsOnServer = (await getDoc(doc(firestore, 'settings', 'global'))).data()!;
    expect(settingsOnServer.appSettings.cycles.lockedMonths).toEqual(['2026-11']); // agora subiu ao servidor

    const settingsUpdates: any[] = [];
    const stop = subscribeToFirestore((collectionKey, data) => {
      if (collectionKey === 'Settings') settingsUpdates.push(data);
    });
    await vi.waitFor(() => expect(settingsUpdates.at(-1)?.appSettings?.cycles?.lockedMonths).toEqual(['2026-11']));
    stop(); // e chega confirmado no local também
  });

  it('caso inverso: backup que traz o campo de meses trancados prevalece sobre a trava offline antiga', async () => {
    markPendingFirestoreSettings({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });

    const outcome = await restoreLikeApp({
      Cargas: regressionDatabase().Cargas,
      appSettings: { cycles: { lockedMonths: ['2026-05'] } },
    });
    expect(outcome.status).toBe('success');

    // O backup trouxe o campo: prevalece, e a trava offline obsoleta sai da fila.
    expect(readPendingFirestoreSettings()).toBeNull();
    const settingsOnServer = (await getDoc(doc(firestore, 'settings', 'global'))).data()!;
    expect(settingsOnServer.appSettings.cycles.lockedMonths).toEqual(['2026-05']);

    // Sem nada pendente, um flush depois não reenvia a trava velha por cima.
    await flushPendingFirestoreUpserts();
    const settingsAfterFlush = (await getDoc(doc(firestore, 'settings', 'global'))).data()!;
    expect(settingsAfterFlush.appSettings.cycles.lockedMonths).toEqual(['2026-05']);
  });

  it('mudança feita durante a restauração chega à nuvem sem levar junto a trava antiga da fila', async () => {
    markPendingFirestoreSettings({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });
    let change: Promise<void> | undefined;
    testHooks.afterServerRead = async () => {
      testHooks.afterServerRead = undefined;
      appState = { ...appState, appSettings: { ...appState.appSettings!, freightRatePerTon: 21 } };
      change = syncFirestoreSettings({ appSettings: { freightRatePerTon: 21 } });
    };
    const outcome = await restoreLikeApp({
      Cargas: regressionDatabase().Cargas,
      appSettings: { freightRatePerTon: 18, cycles: { lockedMonths: ['2026-05'] } },
    });
    expect(outcome.status).toBe('success');
    await change;
    const settings = (await getDocsFromServer(collection(firestore, 'settings'))).docs[0].data();
    expect(settings.appSettings.freightRatePerTon).toBe(21);
    expect(settings.appSettings.cycles.lockedMonths).toEqual(['2026-05']);
    expect(readPendingFirestoreSettings()).toBeNull();
  });

  it('CNPJ apagado sem conexão some da nuvem mesmo se a empresa for salva de novo antes do envio', async () => {
    markPendingFirestoreSettings({ appSettings: { company: { name: 'Empresa da Nuvem', cnpj: null } } });
    await syncFirestoreSettings({ appSettings: { company: { name: 'Empresa Nova' } } });
    const settings = (await getDocsFromServer(collection(firestore, 'settings'))).docs[0].data();
    expect(settings.appSettings.company).toEqual({ name: 'Empresa Nova' });
    expect(settings.appSettings.cycles.lockedMonths).toEqual(['2026-01']);
  });
});
