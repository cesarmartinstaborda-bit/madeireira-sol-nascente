import { beforeEach, describe, expect, it, vi } from 'vitest';

const cloud = vi.hoisted(() => ({ docs: new Map<string, any>(), commits: 0, gate: null as Promise<void> | null }));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [], getApp: () => ({}) }));
vi.mock('firebase/firestore', () => {
  const set = (ref: string, data: any) => cloud.docs.set(ref, { ...cloud.docs.get(ref), ...data });
  return {
    getFirestore: () => ({}), collection: (_db: any, name: string) => name, doc: (_db: any, col: string, id: string) => `${col}/${id}`,
    deleteField: () => undefined, onSnapshot: () => () => {},
    getDocsFromServer: async (col: string) => ({
      docs: [...cloud.docs].filter(([ref]) => ref.startsWith(`${col}/`)).map(([ref, data]) => ({ id: ref.split('/')[1], data: () => data })),
    }),
    setDoc: async (ref: string, data: any) => { set(ref, data); },
    deleteDoc: async (ref: string) => { cloud.docs.delete(ref); },
    writeBatch: () => {
      const operations: (() => void)[] = [];
      return {
        set: (ref: string, data: any) => operations.push(() => set(ref, data)),
        delete: (ref: string) => operations.push(() => { cloud.docs.delete(ref); }),
        commit: async () => {
          operations.forEach((run) => run());
          cloud.commits += 1;
          if (cloud.commits === 1) await cloud.gate;
        },
      };
    },
  };
});

import { deleteFirestoreRecord, restoreFirestoreAuthoritatively, upsertFirestoreRecord } from '../utils/firebaseSync';

beforeEach(() => { localStorage.clear(); cloud.docs.clear(); cloud.commits = 0; });

describe('restauração maior que um lote de gravações', () => {
  it('pagamento e exclusão feitos entre dois lotes não são desfeitos', async () => {
    let release!: () => void;
    cloud.gate = new Promise((resolve) => { release = resolve; });
    let db: any = { Cargas: Array.from({ length: 450 }, (_, i) => ({ id: `c${i}`, freightStatus: 'PENDING' })) };
    cloud.docs.set('cargas/orfa', { id: 'orfa' });

    const restore = restoreFirestoreAuthoritatively(() => db);
    await vi.waitFor(() => expect(cloud.commits).toBe(1));
    const paid = { id: 'c449', freightStatus: 'PAID' };
    db = { Cargas: db.Cargas.filter((c: any) => c.id !== 'c448').map((c: any) => (c.id === paid.id ? paid : c)) };
    await upsertFirestoreRecord('cargas', paid as any);
    await deleteFirestoreRecord('cargas', 'c448');
    release();

    expect(await restore).toMatchObject({ success: true });
    expect(cloud.commits).toBe(2);
    expect(cloud.docs.get('cargas/c449').freightStatus).toBe('PAID');
    expect(cloud.docs.has('cargas/c448')).toBe(false);
    expect(cloud.docs.has('cargas/orfa')).toBe(false);
    expect([...cloud.docs.keys()].filter((ref) => ref.startsWith('cargas/'))).toHaveLength(449);
  });
});
