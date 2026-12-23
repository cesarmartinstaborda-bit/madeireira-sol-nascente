import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Mesmo truque dos outros testes do emulador: projeto "demo-" e todo Firestore criado já
// ligado ao emulador local, antes de qualquer import de firebaseSync.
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
import {
  collection, disableNetwork, doc, enableNetwork, type Firestore, getDocFromServer, getDocsFromServer, getFirestore, setDoc, terminate,
} from 'firebase/firestore';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID } from './emulatorGuard';
import {
  checkAndSeedFirestoreIfEmpty,
  flushPendingFirestoreUpserts,
  getFirestoreDb,
  getPendingFirestoreUpserts,
  upsertFirestoreRecord,
} from '../utils/firebaseSync';
import type { KlabinDatabase } from '../types';

let firestore: Firestore;
// Cliente isolado para preparar e ler a nuvem, como "outro computador" ou o conector MCP.
// O cliente do app fica com o cache frio até o teste abri-lo offline.
let otherClient: Firestore;

async function clearEmulator() {
  const url = `http://${EMULATOR_HOST}/emulator/v1/projects/${EMULATOR_PROJECT_ID}/databases/(default)/documents`;
  const response = await fetch(url, { method: 'DELETE' });
  if (!response.ok) throw new Error(`Falha ao limpar o emulador: ${response.status}`);
}

async function serverIds(col: string): Promise<string[]> {
  return (await getDocsFromServer(collection(otherClient, col))).docs.map((d) => d.id).sort();
}

async function serverRecord(col: string, id: string): Promise<any> {
  return (await getDocFromServer(doc(otherClient, col, id))).data();
}

function localDatabase(records: Partial<Record<keyof KlabinDatabase, any[]>>): KlabinDatabase {
  return {
    Cargas: [], Depositos_Klabin: [], Clientes: [], Vendas: [], Produtos: [], Motoristas: [], MaoDeObra_Tickets: [],
    ...records,
  } as unknown as KlabinDatabase;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

beforeAll(() => {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore não inicializou com a configuração de teste.');
  expect(db.app.options.projectId).toBe(EMULATOR_PROJECT_ID);
  expect(EMULATOR_PROJECT_ID.startsWith('demo-')).toBe(true);
  firestore = db;
  const otherApp = initializeApp({ apiKey: 'demo-api-key', projectId: EMULATOR_PROJECT_ID, appId: 'demo-app-id' }, 'outro-cliente');
  otherClient = getFirestore(otherApp);
});

beforeEach(async () => {
  await enableNetwork(firestore);
  await clearEmulator();
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterAll(async () => {
  if (firestore) await terminate(firestore);
});

describe('abertura do app sem internet contra o emulador do Firestore', () => {
  // Primeiro teste do arquivo de propósito: o cliente do app ainda está com o cache vazio,
  // igual ao app recém-aberto sem rede.
  it('abre offline com a nuvem cheia: não semeia nem enfileira registro não alterado, e ao reconectar não sobrescreve a versão mais nova nem ressuscita o que outro cliente apagou', async () => {
    // Nuvem: c-1 foi alterada por outro cliente enquanto este app estava fechado; c-apagada foi excluída lá.
    const cloudCargas = [
      { id: 'c-1', date: '2026-10-01', valor: 'nuvem-nova', origem: 'conector MCP' },
      { id: 'c-2', date: '2026-10-02', valor: 2 },
      { id: 'c-3', date: '2026-10-03', valor: 3 },
    ];
    for (const r of cloudCargas) await setDoc(doc(otherClient, 'cargas', r.id), r);
    for (const id of ['d-1', 'd-2']) await setDoc(doc(otherClient, 'depositos', id), { id, date: '2026-10-01', value: 10 });
    for (const id of ['v-1', 'v-2']) await setDoc(doc(otherClient, 'vendas', id), { id, date: '2026-10-01', total: 100 });

    // Local (localStorage): c-1 com o conteúdo antigo e c-apagada ainda presente.
    const local = localDatabase({
      Cargas: [
        { id: 'c-1', date: '2026-10-01', valor: 'local-antigo' },
        { id: 'c-2', date: '2026-10-02', valor: 2 },
        { id: 'c-3', date: '2026-10-03', valor: 3 },
        { id: 'c-apagada', date: '2026-10-04', valor: 4 },
      ],
      Depositos_Klabin: [{ id: 'd-1', date: '2026-10-01', value: 10 }, { id: 'd-2', date: '2026-10-01', value: 10 }],
      Vendas: [{ id: 'v-1', date: '2026-10-01', total: 100 }, { id: 'v-2', date: '2026-10-01', total: 100 }],
    });

    // App abre sem rede: o boot (useKlabinDatabase → onFirebaseUser) dispara a verificação
    // de nuvem vazia sem esperar por ela.
    await disableNetwork(firestore);
    const boot = checkAndSeedFirestoreIfEmpty(local);
    await settle();

    // Nada foi alterado pelo usuário: a fila tem que estar vazia.
    expect.soft(getPendingFirestoreUpserts().map((p) => `${p.collection}/${p.record.id}`)).toEqual([]);

    // O usuário altera c-2 offline: essa sim entra na fila (e só ela).
    void upsertFirestoreRecord('cargas', { id: 'c-2', date: '2026-10-02', valor: 'editada-offline' });
    await settle();
    expect.soft(getPendingFirestoreUpserts().map((p) => `${p.collection}/${p.record.id}`)).toEqual(['cargas/c-2']);

    // Rede volta com o app aberto: o boot termina e a fila é entregue (como no evento online).
    await enableNetwork(firestore);
    await boot;
    await flushPendingFirestoreUpserts();
    await settle();

    expect.soft((await serverRecord('cargas', 'c-2'))?.valor).toBe('editada-offline');

    expect.soft((await serverRecord('cargas', 'c-1'))?.valor).toBe('nuvem-nova');
    expect.soft(await serverIds('cargas')).toEqual(['c-1', 'c-2', 'c-3']);
    expect.soft(getPendingFirestoreUpserts()).toEqual([]);
  }, 30_000);

  it('nuvem realmente vazia e app online: continua semeando a nuvem com os dados locais', async () => {
    const local = localDatabase({
      Cargas: [{ id: 'c-1', date: '2026-10-01' }, { id: 'c-2', date: '2026-10-02' }],
      Vendas: [{ id: 'v-1', date: '2026-10-01' }, { id: 'v-2', date: '2026-10-02' }],
      MaoDeObra_Tickets: [{ id: 't-1', date: '2026-10-01' }, { id: 't-2', date: '2026-10-02' }],
    });

    expect(await checkAndSeedFirestoreIfEmpty(local)).toBe(true);
    expect(await serverIds('cargas')).toEqual(['c-1', 'c-2']);
    expect(await serverIds('vendas')).toEqual(['v-1', 'v-2']);
    expect(await serverIds('maoDeObraTickets')).toEqual(['t-1', 't-2']);
    expect(getPendingFirestoreUpserts()).toEqual([]);
  }, 20_000);
});
