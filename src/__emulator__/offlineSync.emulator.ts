import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Mesmo truque do restore.emulator.ts: projeto "demo-" e todo Firestore criado já ligado
// ao emulador local, antes de qualquer import de firebaseSync.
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
vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  const connected = new WeakSet<object>();
  return {
    ...actual,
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

import { initializeApp } from 'firebase/app';
import { collection, disableNetwork, doc, enableNetwork, type Firestore, getFirestore, getDocsFromServer, setDoc, terminate } from 'firebase/firestore';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID } from './emulatorGuard';
import {
  deleteFirestoreRecord,
  flushPendingFirestoreUpserts,
  getFirestoreDb,
  getStoredLastSyncTime,
  subscribeToFirestore,
  syncFirestoreSettings,
  upsertFirestoreRecord,
} from '../utils/firebaseSync';
import { mergeUnconfirmedCollection } from '../utils/firebaseSyncReconcile';
import { readPendingFirestoreSettings } from '../utils/firestorePendingOps';

// Coleção Firestore -> chave do KlabinDatabase, igual ao mapeamento real de subscribeToFirestore.
const KEY_BY_COLLECTION: Record<string, string> = {
  cargas: 'Cargas', depositos: 'Depositos_Klabin', clientes: 'Clientes', vendas: 'Vendas',
  produtos: 'Produtos', motoristas: 'Motoristas', maoDeObraTickets: 'MaoDeObra_Tickets',
};
const COLLECTIONS = Object.keys(KEY_BY_COLLECTION);
// Base de mais de um registro em todas as coleções, inclusive Cargas (a única que não
// perdeu dados no teste manual original, mas por coincidência de volume, não por estar blindada).
const BASELINE_COUNT: Record<string, number> = {
  cargas: 3, depositos: 2, clientes: 2, vendas: 57, produtos: 2, motoristas: 2, maoDeObraTickets: 10,
};

let firestore: Firestore;
// Cliente isolado só para semear/ler a nuvem: o cliente do app (acima) precisa ficar
// intocado até o teste decidir, de propósito, chamá-lo offline — senão o cache dele já
// fica morno com os documentos semeados e deixa de reproduzir o "app abre offline" real.
let seedFirestore: Firestore;

async function clearEmulator() {
  const url = `http://${EMULATOR_HOST}/emulator/v1/projects/${EMULATOR_PROJECT_ID}/databases/(default)/documents`;
  const response = await fetch(url, { method: 'DELETE' });
  if (!response.ok) throw new Error(`Falha ao limpar o emulador: ${response.status}`);
}

async function serverIds(col: string): Promise<string[]> {
  return (await getDocsFromServer(collection(firestore, col))).docs.map((d) => d.id).sort();
}

async function serverSettings(): Promise<any> {
  const snap = await getDocsFromServer(collection(firestore, 'settings'));
  return snap.docs.find((d) => d.id === 'global')?.data();
}

/** Nuvem com a base de cada coleção, mais um documento criado por "outra máquina" (nunca visto localmente). */
async function seedBaseline(): Promise<Record<string, any[]>> {
  const baseline: Record<string, any[]> = {};
  for (const col of COLLECTIONS) {
    const records = Array.from({ length: BASELINE_COUNT[col] }, (_, i) => ({ id: `${col}-${i}`, date: '2026-01-01', valor: i }));
    baseline[col] = records;
    for (const record of records) await setDoc(doc(seedFirestore, col, record.id), record);
    await setDoc(doc(seedFirestore, col, `${col}-outra-maquina`), { id: `${col}-outra-maquina`, origem: 'outra máquina' });
  }
  return baseline;
}

/** Estado local como o app carregaria do localStorage: a base, sem o documento de "outra máquina". */
function localStateFromBaseline(baseline: Record<string, any[]>): Record<string, any[]> {
  const local: Record<string, any[]> = {};
  for (const col of COLLECTIONS) local[KEY_BY_COLLECTION[col]] = baseline[col];
  return local;
}

/** Mesmo contrato do callback real de subscribeToFirestore, repetido pelos testes deste arquivo:
 * confirmado substitui a coleção inteira; não confirmado só soma/atualiza, nunca remove. */
function applySnapshot(local: Record<string, any[]>, collectionKey: string, data: any, confirmed: boolean) {
  if (collectionKey === 'Settings') return;
  local[collectionKey] = confirmed ? data : mergeUnconfirmedCollection(local[collectionKey] ?? [], data);
}

/** Como um handler de domínio: muda o estado local na hora e, à parte, tenta a nuvem. */
function createOffline(local: Record<string, any[]>, col: string, record: any) {
  local[KEY_BY_COLLECTION[col]] = [...local[KEY_BY_COLLECTION[col]], record];
  void upsertFirestoreRecord(col, record);
}
function editOffline(local: Record<string, any[]>, col: string, record: any) {
  local[KEY_BY_COLLECTION[col]] = local[KEY_BY_COLLECTION[col]].map((r: any) => (r.id === record.id ? record : r));
  void upsertFirestoreRecord(col, record);
}
function deleteOffline(local: Record<string, any[]>, col: string, id: string) {
  local[KEY_BY_COLLECTION[col]] = local[KEY_BY_COLLECTION[col]].filter((r: any) => r.id !== id);
  void deleteFirestoreRecord(col, id);
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

beforeAll(() => {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore não inicializou com a configuração de teste.');
  expect(db.app.options.projectId).toBe(EMULATOR_PROJECT_ID);
  expect(EMULATOR_PROJECT_ID.startsWith('demo-')).toBe(true);
  firestore = db;
  const seedApp = initializeApp({ apiKey: 'demo-api-key', projectId: EMULATOR_PROJECT_ID, appId: 'demo-app-id' }, 'seed-app');
  seedFirestore = getFirestore(seedApp);
});

beforeEach(async () => {
  await enableNetwork(firestore);
  await clearEmulator();
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterAll(async () => {
  if (firestore) await terminate(firestore);
});

describe('sincronização offline contra o emulador do Firestore', () => {
  it('fica offline com o estado local já carregado: criar, editar e excluir em vendas, mão de obra e cargas preserva a coleção inteira e sincroniza sem perda ao reconectar', async () => {
    const baseline = await seedBaseline();
    const local = localStateFromBaseline(baseline);
    const lastSyncOffline = getStoredLastSyncTime();

    await disableNetwork(firestore); // antes do primeiro retrato
    const stop = subscribeToFirestore((collectionKey, data, confirmed) => applySnapshot(local, collectionKey, data, confirmed));

    for (const col of ['vendas', 'maoDeObraTickets', 'cargas']) {
      const key = KEY_BY_COLLECTION[col];
      const before = BASELINE_COUNT[col];
      const novo = { id: `${col}-novo`, date: '2026-02-01', valor: 999 };

      createOffline(local, col, novo);
      await settle();
      expect(local[key]).toHaveLength(before + 1);

      editOffline(local, col, { ...novo, valor: 1000 });
      await settle();
      expect(local[key]).toHaveLength(before + 1);
      expect(local[key].find((r: any) => r.id === novo.id)?.valor).toBe(1000);

      deleteOffline(local, col, novo.id);
      await settle();
      expect(local[key]).toHaveLength(before);
    }

    // "Última sincronização" não avança enquanto offline, mesmo com todas essas escritas.
    expect(getStoredLastSyncTime()).toBe(lastSyncOffline);
    stop();

    await enableNetwork(firestore);
    await flushPendingFirestoreUpserts();

    for (const col of ['vendas', 'maoDeObraTickets', 'cargas']) {
      const ids = await serverIds(col);
      // Base + "outra máquina" preservado; o registro criado e depois excluído não sobra na nuvem.
      expect(ids).toEqual([...baseline[col].map((r) => r.id), `${col}-outra-maquina`].sort());
    }

    // Uma nova rodada confirmada avança "Última sincronização".
    const confirmedState: Record<string, any[]> = {};
    const stop2 = subscribeToFirestore((collectionKey, data, confirmed) => applySnapshot(confirmedState, collectionKey, data, confirmed));
    await vi.waitFor(() => expect(getStoredLastSyncTime()).not.toBe(lastSyncOffline));
    stop2();
  }, 30_000);

  it('fecha o app com uma escrita pendente (a fila em memória do SDK se perde) e, ao reabrir online, o flush de boot reenvia sem duplicar nem apagar nada', async () => {
    const baseline = await seedBaseline();
    await disableNetwork(firestore);

    // A escrita original (void, sem await) representa a chamada que o handler de domínio faz;
    // o app fecha antes dela terminar, então nunca mais ninguém espera essa promessa específica —
    // só a fila em localStorage (PENDING_UPSERTS_KEY) sobrevive a esse "restart".
    void upsertFirestoreRecord('vendas', { id: 'vendas-restart', date: '2026-03-01', valor: 50 });

    await enableNetwork(firestore);
    await flushPendingFirestoreUpserts(); // o que o boot faz ao reabrir (onFirebaseUser)

    await vi.waitFor(async () => expect(await serverIds('vendas')).toContain('vendas-restart'));
    const ids = await serverIds('vendas');
    expect(ids).toEqual([...baseline.vendas.map((r) => r.id), 'vendas-outra-maquina', 'vendas-restart'].sort());
  }, 20_000);

  it('a rede volta com o app aberto, sem reiniciar: a escrita em voo é confirmada sozinha e o novo flush de reconexão não duplica nem apaga nada', async () => {
    const baseline = await seedBaseline();
    await disableNetwork(firestore);

    const write = upsertFirestoreRecord('vendas', { id: 'vendas-reconecta', date: '2026-03-02', valor: 70 });
    await enableNetwork(firestore);
    await write; // a própria escrita em voo confirma sozinha, sem precisar do boot

    // O listener de reconexão (novo) chama o mesmo flush; precisa ser inofensivo com a fila já vazia.
    await flushPendingFirestoreUpserts();

    const ids = await serverIds('vendas');
    expect(ids.filter((id) => id === 'vendas-reconecta')).toHaveLength(1); // sem duplicar
    expect(ids).toEqual([...baseline.vendas.map((r) => r.id), 'vendas-outra-maquina', 'vendas-reconecta'].sort());
  }, 20_000);

  it('reconecta sem nenhuma escrita: a coleção ainda confirma e larga o modo só-soma (precisa de includeMetadataChanges)', async () => {
    await seedBaseline();
    await disableNetwork(firestore);

    const confirmedFlags: boolean[] = [];
    const stop = subscribeToFirestore((collectionKey, _data, confirmed) => {
      if (collectionKey !== 'Clientes') return;
      confirmedFlags.push(confirmed);
    });
    await settle();
    expect(confirmedFlags.at(-1)).toBe(false); // offline: só cache, nunca confirmado

    // Nenhuma escrita em clientes: a única mudança possível é de metadata (fromCache -> false).
    await enableNetwork(firestore);
    await vi.waitFor(() => expect(confirmedFlags.at(-1)).toBe(true), { timeout: 5_000 });
    stop();
  }, 20_000);

  it('tranca um mês offline, fecha o app, reabre online: o mês continua trancado no local e no servidor', async () => {
    await setDoc(doc(seedFirestore, 'settings', 'global'), { appSettings: { cycles: { lockedMonths: [] } } });
    await disableNetwork(firestore);

    // handleToggleLockMonth -> handleUpdateAppSettings -> syncFirestoreSettings, sem esperar
    // (void): o app fecha antes de a escrita terminar; só a fila em localStorage sobrevive.
    void syncFirestoreSettings({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });
    await settle();
    expect(readPendingFirestoreSettings()).toEqual({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });

    // Reabre o app online: o flush de boot reenvia a configuração pendente.
    await enableNetwork(firestore);
    await flushPendingFirestoreUpserts();
    expect(readPendingFirestoreSettings()).toBeNull();

    const settingsOnServer = await serverSettings();
    expect(settingsOnServer.appSettings.cycles.lockedMonths).toEqual(['2026-11']);

    // No local, o listener agora recebe a confirmação com o mês trancado.
    const settingsUpdates: any[] = [];
    const stop = subscribeToFirestore((collectionKey, data) => {
      if (collectionKey === 'Settings') settingsUpdates.push(data);
    });
    await vi.waitFor(() => expect(settingsUpdates.at(-1)?.appSettings?.cycles?.lockedMonths).toEqual(['2026-11']));
    stop();
  }, 20_000);

  it('campo esvaziado some do documento na nuvem, e o que outra máquina gravou continua lá', async () => {
    const pago = { id: 'c-pago', date: '2026-08-20', freightStatus: 'PAID', freightPaidAt: '2026-08-25T12:00:00Z', transactionKey: 'pix-1', driverId: 'm1' };
    await setDoc(doc(seedFirestore, 'cargas', pago.id), { ...pago, origem: 'outra máquina' });

    await upsertFirestoreRecord('cargas', { ...pago, freightStatus: 'PENDING', freightPaidAt: undefined, transactionKey: undefined });

    const saved = (await getDocsFromServer(collection(seedFirestore, 'cargas'))).docs.find((d) => d.id === pago.id)?.data();
    expect(saved).toEqual({ id: 'c-pago', date: '2026-08-20', freightStatus: 'PENDING', driverId: 'm1', origem: 'outra máquina' });
  }, 20_000);

  it('CNPJ apagado nas Configurações some da nuvem sem mexer no resto', async () => {
    await setDoc(doc(seedFirestore, 'settings', 'global'), { appSettings: { company: { name: 'Empresa', cnpj: '00', city: 'Curitiba' }, freightRatePerTon: 15 } });
    await syncFirestoreSettings({ appSettings: { company: { name: 'Empresa', cnpj: null } } });
    expect((await serverSettings()).appSettings).toEqual({ company: { name: 'Empresa', city: 'Curitiba' }, freightRatePerTon: 15 });
  }, 20_000);
});
