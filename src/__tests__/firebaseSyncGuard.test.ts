import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  snapshots: [] as any[], stop: vi.fn(), getDocs: vi.fn(), setDoc: vi.fn(), deleteDoc: vi.fn(),
}));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [], getApp: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}), collection: (_db: any, name: string) => name, doc: (_db: any, col: string, id: string) => `${col}/${id}`,
  getDoc: vi.fn(), getDocs: sdk.getDocs, getDocsFromServer: sdk.getDocs, setDoc: sdk.setDoc, deleteDoc: sdk.deleteDoc,
  onSnapshot: (col: string, a: any, b: any, c?: any) => { const next = typeof b === 'function' ? b : a; const error = typeof c === 'function' ? c : b; sdk.snapshots.push({ col, next, error }); return sdk.stop; },
  writeBatch: () => ({ set: vi.fn(), delete: vi.fn(), commit: vi.fn() }),
}));

import {
  flushPendingFirestoreUpserts,
  getStoredLastSyncTime,
  subscribeToFirestore,
  upsertFirestoreRecord,
} from '../utils/firebaseSync';
import { markPendingFirestoreRestore } from '../utils/firestorePendingOps';

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  sdk.snapshots = [];
  sdk.setDoc.mockResolvedValue(undefined);
  sdk.deleteDoc.mockResolvedValue(undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('um retrato não confirmado (fromCache ou hasPendingWrites) nunca substitui a coleção inteira, e "Última sincronização" não avança', () => {
  const update = vi.fn();
  subscribeToFirestore(update);
  const existentes = [{ id: 'v2', date: '2026-01-02' }, { id: 'v1', date: '2026-01-01' }];

  const venda = sdk.snapshots.find((s) => s.col === 'vendas');
  // Retrato do cache, com escrita local ainda não confirmada: a coleção some, exceto pelo recém-escrito.
  venda.next({ empty: false, metadata: { fromCache: true, hasPendingWrites: true }, forEach: (fn: any) => [{ id: 'v-nova' }].forEach((v) => fn({ id: v.id, data: () => v })) });
  expect(update).toHaveBeenLastCalledWith('Vendas', [{ id: 'v-nova' }], false);
  expect(getStoredLastSyncTime()).toBeNull();

  // Mesmo sem vir do cache, uma escrita local ainda pendente no servidor também não confirma.
  venda.next({ empty: false, metadata: { fromCache: false, hasPendingWrites: true }, forEach: (fn: any) => existentes.forEach((v) => fn({ id: v.id, data: () => v })) });
  expect(update).toHaveBeenLastCalledWith('Vendas', existentes, false);
  expect(getStoredLastSyncTime()).toBeNull();

  // Confirmado pelo servidor: aí sim substitui a coleção inteira e avança a sincronização.
  venda.next({ empty: false, metadata: { fromCache: false, hasPendingWrites: false }, forEach: (fn: any) => existentes.forEach((v) => fn({ id: v.id, data: () => v })) });
  expect(update).toHaveBeenLastCalledWith('Vendas', existentes, true);
  expect(getStoredLastSyncTime()).not.toBeNull();
});

it('a mesma regra vale para as outras seis coleções', () => {
  const update = vi.fn();
  subscribeToFirestore(update);
  const pares: [string, string][] = [
    ['cargas', 'Cargas'], ['depositos', 'Depositos_Klabin'], ['clientes', 'Clientes'],
    ['produtos', 'Produtos'], ['motoristas', 'Motoristas'], ['maoDeObraTickets', 'MaoDeObra_Tickets'],
  ];
  for (const [col, key] of pares) {
    const snap = sdk.snapshots.find((s) => s.col === col);
    snap.next({ empty: false, metadata: { fromCache: true, hasPendingWrites: false }, forEach: (fn: any) => [{ id: 'novo' }].forEach((v) => fn({ id: v.id, data: () => v })) });
    expect(update).toHaveBeenLastCalledWith(key, [{ id: 'novo' }], false);
  }
});

it('settings/global ignora por inteiro um retrato não confirmado, em vez de aplicar parcialmente', () => {
  const update = vi.fn();
  subscribeToFirestore(update);
  const settings = sdk.snapshots.find((s) => s.col === 'settings');

  settings.next({
    empty: false, metadata: { fromCache: true, hasPendingWrites: false },
    forEach: (fn: any) => fn({ id: 'global', data: () => ({ appSettings: { freightRatePerTon: 1 } }) }),
  });
  expect(update).not.toHaveBeenCalled();
  expect(getStoredLastSyncTime()).toBeNull();

  settings.next({
    empty: false, metadata: { fromCache: false, hasPendingWrites: false },
    forEach: (fn: any) => fn({ id: 'global', data: () => ({ appSettings: { freightRatePerTon: 1 } }) }),
  });
  expect(update).toHaveBeenLastCalledWith('Settings', { appSettings: { freightRatePerTon: 1 } }, true);
  expect(getStoredLastSyncTime()).not.toBeNull();
});

it('flushPendingFirestoreUpserts não roda em paralelo com uma chamada já em andamento', async () => {
  sdk.setDoc.mockRejectedValueOnce(new Error('offline'));
  await upsertFirestoreRecord('vendas', { id: 'v1', date: '2026-01-01' }); // fica na fila: a escrita original falhou
  sdk.setDoc.mockClear();
  let resolveFirst: (() => void) | undefined;
  sdk.setDoc.mockImplementationOnce(() => new Promise<void>((resolve) => { resolveFirst = resolve; }));
  const first = flushPendingFirestoreUpserts();
  const second = flushPendingFirestoreUpserts(); // chamada concorrente: deve ser ignorada, não enfileirada
  await Promise.resolve();
  expect(sdk.setDoc).toHaveBeenCalledTimes(1); // só a primeira rodada chegou a escrever
  resolveFirst!();
  await Promise.all([first, second]);
  expect(sdk.setDoc).toHaveBeenCalledTimes(1); // a segunda não reenviou o mesmo registro por cima
});

it('flushPendingFirestoreUpserts não roda enquanto uma restauração de backup está em andamento', async () => {
  markPendingFirestoreRestore({ collections: ['vendas'], settingsFields: [] });
  await flushPendingFirestoreUpserts();
  expect(sdk.setDoc).not.toHaveBeenCalled();
  expect(sdk.deleteDoc).not.toHaveBeenCalled();
});
