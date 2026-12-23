import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';

const sdk = vi.hoisted(() => ({ snapshots: [] as any[], getDocs: vi.fn(), setDoc: vi.fn(), sets: vi.fn() }));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [], getApp: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}),
  collection: (_db: any, name: string) => name,
  doc: (_db: any, col: string, id: string) => `${col}/${id}`,
  deleteField: () => 'APAGAR',
  getDocFromServer: vi.fn(),
  getDocsFromServer: sdk.getDocs,
  setDoc: sdk.setDoc,
  deleteDoc: vi.fn(),
  onSnapshot: (col: string, _options: any, next: any, error: any) => { sdk.snapshots.push({ col, next, error }); return () => {}; },
  writeBatch: () => ({ set: sdk.sets, delete: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) }),
}));
import {
  flushPendingFirestoreUpserts, getFirebaseSyncState, restoreFirestoreAuthoritatively,
  subscribeToFirestore, syncFirestoreSettings, upsertFirestoreRecord,
} from '../utils/firebaseSync';
import { withClearedCompanyFields } from '../utils/firestoreClearedFields';

let stop = () => {};
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  sdk.snapshots = [];
  sdk.setDoc.mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { stop(); stop = () => {}; vi.restoreAllMocks(); });

describe('campo esvaziado também some da nuvem', () => {
  const revertida = { id: 'c1', date: '2026-08-20', freightStatus: 'PENDING', freightPaidAt: undefined, transactionKey: undefined, driverId: undefined };

  it('reverter o frete apaga a data de pagamento e a chave', async () => {
    await upsertFirestoreRecord('cargas', revertida);
    expect(sdk.setDoc).toHaveBeenCalledWith('cargas/c1', { id: 'c1', date: '2026-08-20', freightStatus: 'PENDING', freightPaidAt: 'APAGAR', transactionKey: 'APAGAR', driverId: 'APAGAR' }, { merge: true });
  });

  it('continua valendo quando a gravação falha e é reenviada pela fila', async () => {
    sdk.setDoc.mockRejectedValueOnce(new Error('offline'));
    await upsertFirestoreRecord('cargas', revertida);
    await flushPendingFirestoreUpserts();
    expect(sdk.setDoc.mock.calls.at(-1)![1]).toMatchObject({ freightPaidAt: 'APAGAR', transactionKey: 'APAGAR' });
    expect(getFirebaseSyncState().pendingChanges).toBe(0);
  });

  it('o app nunca recebe a marca interna de campo apagado', async () => {
    sdk.setDoc.mockRejectedValueOnce(new Error('offline'));
    await upsertFirestoreRecord('cargas', revertida);
    const update = vi.fn();
    stop = subscribeToFirestore(update);
    sdk.snapshots.find((s) => s.col === 'cargas').next({ empty: false, metadata: { fromCache: false }, forEach: (fn: any) => fn({ id: 'c1', data: () => ({ date: '2026-08-20', freightStatus: 'PAID', freightPaidAt: '2026-08-25T12:00:00Z' }) }) });
    expect(update.mock.calls[0][1]).toEqual([{ id: 'c1', date: '2026-08-20', freightStatus: 'PENDING' }]);
  });

  it('restaurar um backup apaga o que a nuvem tem a mais nesses campos, e só o que existe lá', async () => {
    sdk.getDocs.mockImplementation(async (col: string) => col === 'cargas'
      ? { empty: false, docs: [{ id: 'c1', data: () => ({ freightPaidAt: '2026-08-25T12:00:00Z', origem: 'outra máquina' }) }] }
      : { empty: true, docs: [] });
    await restoreFirestoreAuthoritatively(regressionDatabase());
    const data = sdk.sets.mock.calls.find((c: any[]) => c[0] === 'cargas/c1')![1];
    expect(data).toEqual({ ...regressionDatabase().Cargas[0], freightPaidAt: 'APAGAR' });
  });

  it('CNPJ apagado nas Configurações sai da nuvem; o que nunca existiu não é tocado', async () => {
    const antes = { company: { name: 'Empresa', cnpj: '12.345.678/0001-90', city: 'Curitiba' } };
    const depois = { company: { name: 'Empresa', cnpj: undefined, city: 'Curitiba', state: undefined } };
    await syncFirestoreSettings({ appSettings: withClearedCompanyFields(depois, antes) });
    expect(sdk.setDoc.mock.calls[0][1].appSettings.company).toEqual({ name: 'Empresa', cnpj: 'APAGAR', city: 'Curitiba' });
  });
});

describe('estado da sincronização', () => {
  const status = () => getFirebaseSyncState().status;

  it('só diz conectada com login, sem erro e sem nada pendente', async () => {
    expect(status()).toBe('SIGNED_OUT');
    stop = subscribeToFirestore(vi.fn());
    expect(status()).toBe('CONNECTED');

    let confirm = () => {};
    sdk.setDoc.mockImplementationOnce(() => new Promise<void>((resolve) => { confirm = resolve; }));
    const write = upsertFirestoreRecord('cargas', { id: 'c1' });
    expect(getFirebaseSyncState()).toMatchObject({ status: 'SYNCING', pendingChanges: 1 });
    confirm();
    await write;
    expect(status()).toBe('CONNECTED');
  });

  it('mostra erro quando a nuvem recusa a escrita, até o reenvio dar certo', async () => {
    stop = subscribeToFirestore(vi.fn());
    sdk.setDoc.mockRejectedValueOnce(new Error('permission-denied'));
    await upsertFirestoreRecord('cargas', { id: 'c1' });
    expect(getFirebaseSyncState()).toMatchObject({ status: 'ERROR', pendingChanges: 1 });
    await flushPendingFirestoreUpserts();
    expect(status()).toBe('CONNECTED');
  });

  it('mostra erro quando a leitura em tempo real é encerrada, até refazer o login', () => {
    stop = subscribeToFirestore(vi.fn());
    sdk.snapshots[0].error(new Error('permission-denied'));
    expect(status()).toBe('ERROR');
    stop();
    expect(status()).toBe('SIGNED_OUT');
    stop = subscribeToFirestore(vi.fn());
    expect(status()).toBe('CONNECTED');
  });
});
