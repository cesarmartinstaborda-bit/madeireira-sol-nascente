import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ getDoc: vi.fn(), getDocFromServer: vi.fn() }));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [], getApp: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}),
  doc: (_db: any, col: string, id: string) => `${col}/${id}`,
  getDoc: sdk.getDoc,
  getDocFromServer: sdk.getDocFromServer,
  getDocs: vi.fn(),
  getDocsFromServer: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  onSnapshot: () => () => {},
  writeBatch: () => ({ set: vi.fn(), delete: vi.fn(), commit: vi.fn() }),
}));

import { getFirebaseSyncState, testFirebaseConnection } from '../utils/firebaseSync';

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('leitura confirmada pelo servidor avança "Última sincronização"', async () => {
  sdk.getDocFromServer.mockResolvedValue({ exists: () => true, data: () => ({}) });

  const result = await testFirebaseConnection();

  expect(result.success).toBe(true);
  expect(getFirebaseSyncState().lastSuccessfulSyncAt).not.toBeNull();
  expect(sdk.getDoc).not.toHaveBeenCalled();
});

it('sem conexão com o servidor não avança "Última sincronização", mesmo com resposta em cache disponível', async () => {
  // getDoc resolveria do cache sem avisar; o teste de conexão não pode usá-lo mais para isso.
  sdk.getDoc.mockResolvedValue({ exists: () => true, data: () => ({}), metadata: { fromCache: true } });
  sdk.getDocFromServer.mockRejectedValue(new Error('client is offline'));

  const result = await testFirebaseConnection();

  expect(result.success).toBe(false);
  expect(getFirebaseSyncState().lastSuccessfulSyncAt).toBeNull();
  expect(sdk.getDoc).not.toHaveBeenCalled();
});
