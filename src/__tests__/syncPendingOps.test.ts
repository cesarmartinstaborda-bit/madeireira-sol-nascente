import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';

const sdk = vi.hoisted(() => ({
  snapshots: [] as any[], stop: vi.fn(), getDocs: vi.fn(), setDoc: vi.fn(), deleteDoc: vi.fn(),
  commit: vi.fn(), sets: vi.fn(), deletes: vi.fn(),
}));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [], getApp: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}), collection: (_db: any, name: string) => name, doc: (_db: any, col: string, id: string) => `${col}/${id}`,
  getDoc: vi.fn(), getDocs: sdk.getDocs, getDocsFromServer: sdk.getDocs, setDoc: sdk.setDoc, deleteDoc: sdk.deleteDoc,
  onSnapshot: (col: string, a: any, b: any, c?: any) => { const next = typeof b === 'function' ? b : a; const error = typeof c === 'function' ? c : b; sdk.snapshots.push({ col, next, error }); return sdk.stop; },
  writeBatch: () => ({ set: sdk.sets, delete: sdk.deletes, commit: sdk.commit }),
}));

import {
  deleteFirestoreRecord,
  flushPendingFirestoreUpserts,
  getPendingFirestoreUpserts,
  restoreFirestoreAuthoritatively,
  subscribeToFirestore,
  syncFirestoreSettings,
  upsertFirestoreRecord,
} from '../utils/firebaseSync';
import {
  hasPendingFirestoreRestore,
  readPendingFirestoreDeletes,
  readPendingFirestoreSettings,
} from '../utils/firestorePendingOps';

const snapshot = (docs: any[]) => ({
  empty: docs.length === 0,
  metadata: { fromCache: false },
  forEach: (fn: any) => docs.forEach((d) => fn({ id: d.id, data: () => d })),
});
const denied = () => Promise.reject(new Error('permission-denied'));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  sdk.snapshots = [];
  sdk.getDocs.mockResolvedValue({ empty: true, docs: [] });
  sdk.commit.mockResolvedValue(undefined);
  sdk.setDoc.mockResolvedValue(undefined);
  sdk.deleteDoc.mockResolvedValue(undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('exclusão sem login fica pendente, não volta pelo snapshot e é concluída depois', async () => {
  sdk.deleteDoc.mockImplementationOnce(denied);
  await deleteFirestoreRecord('maoDeObraTickets', 'mob-1');
  expect(readPendingFirestoreDeletes()).toEqual([{ collection: 'maoDeObraTickets', id: 'mob-1' }]);

  const update = vi.fn();
  subscribeToFirestore(update);
  sdk.snapshots.find((s) => s.col === 'maoDeObraTickets').next(snapshot([{ id: 'mob-1' }, { id: 'mob-2' }]));
  expect(update.mock.calls.at(-1)![1].map((r: any) => r.id)).toEqual(['mob-2']);

  await flushPendingFirestoreUpserts();
  expect(sdk.deleteDoc).toHaveBeenLastCalledWith('maoDeObraTickets/mob-1');
  expect(readPendingFirestoreDeletes()).toEqual([]);
});

it('exclusão confirmada sai da fila e uma gravação nova do mesmo id supera a exclusão pendente', async () => {
  await deleteFirestoreRecord('cargas', 'c1');
  expect(readPendingFirestoreDeletes()).toEqual([]);

  sdk.deleteDoc.mockImplementationOnce(denied);
  await deleteFirestoreRecord('cargas', 'c2');
  sdk.setDoc.mockImplementationOnce(denied);
  await upsertFirestoreRecord('cargas', { id: 'c2', date: '2026-09-01' });
  expect(readPendingFirestoreDeletes()).toEqual([]);
  expect(getPendingFirestoreUpserts('cargas')).toHaveLength(1);
});

it('restauração sem login preserva fila e dados, ignora snapshots e conclui depois sem reaplicar o que já foi enviado', async () => {
  sdk.setDoc.mockImplementation(denied);
  sdk.deleteDoc.mockImplementation(denied);
  await upsertFirestoreRecord('maoDeObraTickets', { id: 'mob-1', quantityTons: 3 });
  await deleteFirestoreRecord('cargas', 'old');

  sdk.getDocs.mockImplementation(denied);
  const db = regressionDatabase();
  expect((await restoreFirestoreAuthoritatively(db)).success).toBe(false);
  expect(hasPendingFirestoreRestore()).toBe(true);
  expect(getPendingFirestoreUpserts()).toHaveLength(1);
  expect(readPendingFirestoreDeletes()).toHaveLength(1);

  const update = vi.fn();
  subscribeToFirestore(update);
  sdk.snapshots.find((s) => s.col === 'cargas').next(snapshot([{ id: 'remota-antiga' }]));
  expect(update).not.toHaveBeenCalled();

  // Alteração feita durante a nova tentativa continua na fila depois do sucesso.
  sdk.getDocs.mockResolvedValue({ empty: true, docs: [] });
  sdk.commit.mockImplementationOnce(async () => {
    await upsertFirestoreRecord('maoDeObraTickets', { id: 'mot-9', ticket: 'Nova' });
  });
  expect((await restoreFirestoreAuthoritatively(db)).success).toBe(true);
  expect(hasPendingFirestoreRestore()).toBe(false);
  expect(readPendingFirestoreDeletes()).toEqual([]);
  expect(getPendingFirestoreUpserts().map((p) => p.record.id)).toEqual(['mot-9']);

  sdk.snapshots.find((s) => s.col === 'cargas').next(snapshot([{ id: 'c-nuvem' }]));
  expect(update).toHaveBeenCalledWith('Cargas', [expect.objectContaining({ id: 'c-nuvem' })], true);
});

it('trancar um mês sem login fica pendente, ignora o retrato velho do servidor e sobe ao reconectar', async () => {
  sdk.setDoc.mockImplementationOnce(denied);
  const trancado = { cycles: { lockedMonths: ['2026-11'] } };
  await syncFirestoreSettings({ appSettings: trancado });
  expect(readPendingFirestoreSettings()).toEqual({ appSettings: trancado });

  const update = vi.fn();
  subscribeToFirestore(update);
  sdk.snapshots
    .find((s) => s.col === 'settings')
    .next(snapshot([{ id: 'global', appSettings: { cycles: { lockedMonths: [] } } }]));
  expect(update).not.toHaveBeenCalled(); // settings pendente: não deixa o servidor destrancar de volta

  await flushPendingFirestoreUpserts();
  expect(sdk.setDoc).toHaveBeenLastCalledWith('settings/global', { appSettings: trancado }, { merge: true });
  expect(readPendingFirestoreSettings()).toBeNull();
});

it('trava de mês e outra configuração feitas sem login sobem juntas, sem mandar seção que não mudou', async () => {
  sdk.setDoc.mockImplementation(denied);
  await syncFirestoreSettings({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });
  await syncFirestoreSettings({ appSettings: { freightRatePerTon: 20 } });
  sdk.setDoc.mockReset().mockResolvedValue(undefined);
  await flushPendingFirestoreUpserts();
  expect(sdk.setDoc).toHaveBeenLastCalledWith('settings/global', { appSettings: { cycles: { lockedMonths: ['2026-11'] }, freightRatePerTon: 20 } }, { merge: true });
  expect(readPendingFirestoreSettings()).toBeNull();
});

it('mudança de logo chegada durante uma restauração sem escopo não trava o descarte da trava de mês já superada', async () => {
  sdk.setDoc.mockImplementationOnce(denied);
  await syncFirestoreSettings({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });
  expect(readPendingFirestoreSettings()).toEqual({ appSettings: { cycles: { lockedMonths: ['2026-11'] } } });

  const db = regressionDatabase();
  db.appSettings = { ...db.appSettings, cycles: { lockedMonths: ['2026-10'] } }; // retrato novo e autoritativo
  (db as any).customLogo = 'logo-restaurado';

  // Durante o commit da restauração (sem escopo), chega uma mudança só de logo, que também fica
  // pendente por falta de login.
  sdk.setDoc.mockImplementationOnce(denied);
  sdk.commit.mockImplementationOnce(async () => {
    await syncFirestoreSettings({ customLogo: 'logo-novo-offline' });
  });

  expect((await restoreFirestoreAuthoritatively(db)).success).toBe(true);

  // A trava de mês antiga, já superada pelo retrato da restauração, saiu da fila; o logo, mudado
  // depois da captura inicial, continua pendente — não foi descartado por engano junto com ela.
  expect(readPendingFirestoreSettings()).toEqual({ customLogo: 'logo-novo-offline' });
});
