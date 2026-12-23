import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';

const APAGAR = '<<deleteField>>';
const sdk = vi.hoisted(() => ({
  snaps: [] as { col: string; next: (snap: any) => void }[], user: null as any,
  getDocs: vi.fn(), setDoc: vi.fn(), sets: vi.fn(), deletes: vi.fn(), commit: vi.fn(),
}));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [], getApp: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}), collection: (_db: any, name: string) => name, doc: (_db: any, col: string, id: string) => `${col}/${id}`,
  deleteField: () => '<<deleteField>>', getDocs: sdk.getDocs, getDocsFromServer: sdk.getDocs, setDoc: sdk.setDoc, deleteDoc: vi.fn(),
  onSnapshot: (col: string, _options: any, next: any) => { sdk.snaps.push({ col, next }); return () => {}; },
  writeBatch: () => ({ set: sdk.sets, delete: sdk.deletes, commit: sdk.commit }),
}));
vi.mock('../utils/googleAuth', () => ({ getCurrentGoogleUser: () => null, onFirebaseUser: (cb: any) => { cb(sdk.user); return () => {}; }, initAuth: () => () => {}, googleSignIn: vi.fn(), googleSignOut: vi.fn(), getAccessToken: async () => null }));
vi.mock('@/assets/icon.png', () => ({ default: '/test-icon.png' }));
// Guarda as funções que o App entrega à tela de Configurações.
const received = vi.hoisted(() => ({ props: null as any }));
vi.mock('../components/ConfiguracoesAjustes', () => ({ ConfiguracoesAjustes: (props: any) => { received.props = props; return null; } }));

import App from '../App';
import { hasPendingFirestoreRestore, markPendingFirestoreRestore, readPendingFirestoreSettings } from '../utils/firestorePendingOps';

const KEY = 'klabin_base_app_database_v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!);
const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
const empresa = { name: 'Empresa', cnpj: '11.111.111/0001-11', city: 'Curitiba', state: 'PR' };
const openApp = (appSettings: any) => {
  const db: any = regressionDatabase();
  db.appSettings = { ...db.appSettings, ...appSettings };
  localStorage.setItem(KEY, JSON.stringify(db));
  render(<App />);
  return db;
};
const snapshot = (col: string, docs: any[]) => sdk.snaps.find((s) => s.col === col)!.next({
  empty: docs.length === 0, metadata: { fromCache: false, hasPendingWrites: false },
  forEach: (visit: any) => docs.forEach(({ id, ...data }) => visit({ id, data: () => data })),
});
const offline = () => sdk.setDoc.mockRejectedValue(new Error('offline'));
const online = () => sdk.setDoc.mockReset().mockResolvedValue(undefined);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app_startup_preference', 'LAST_USED');
  localStorage.setItem('app_last_active_table', 'Configuracoes');
  vi.clearAllMocks();
  sdk.snaps = [];
  sdk.user = null;
  sdk.getDocs.mockResolvedValue({ empty: false, docs: [] });
  sdk.commit.mockResolvedValue(undefined);
  online();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('restauração e configurações que esperavam na fila', () => {
  it('a trava antiga da fila não vai junto com uma mudança feita depois da restauração', async () => {
    offline();
    const db = openApp({ cycles: { lockedMonths: [] } });
    await act(async () => received.props.onToggleLockMonth('2026-05'));
    expect(readPendingFirestoreSettings()!.appSettings.cycles.lockedMonths).toEqual(['2026-05']);

    online();
    let confirm!: () => void;
    sdk.commit.mockImplementationOnce(() => new Promise<void>((resolve) => { confirm = resolve; }));
    const backup = { data: db, presentCollections: ['Cargas'], warnings: [] };
    let restore!: Promise<any>;
    await act(async () => { restore = received.props.onRestoreBackup(backup); await wait(); });
    expect(stored().appSettings.cycles.lockedMonths).toEqual([]);
    // A nuvem ainda não confirmou e o usuário muda outra configuração.
    await act(async () => received.props.onUpdateAppSettings({ freightRatePerTon: 21 }));
    expect(sdk.setDoc.mock.lastCall![1]).toEqual({ appSettings: { freightRatePerTon: 21 } });
    await act(async () => { confirm(); await restore; });
    expect(readPendingFirestoreSettings()).toBeNull();
  });

  it('mudança feita sem conexão depois da restauração continua na fila', async () => {
    offline();
    const db = openApp({ cycles: { lockedMonths: [] } });
    await act(async () => received.props.onToggleLockMonth('2026-05'));
    let confirm!: () => void;
    sdk.commit.mockImplementationOnce(() => new Promise<void>((resolve) => { confirm = resolve; }));
    let restore!: Promise<any>;
    await act(async () => { restore = received.props.onRestoreBackup({ data: db, presentCollections: ['Cargas'], warnings: [] }); await wait(); });
    await act(async () => received.props.onUpdateAppSettings({ freightRatePerTon: 21 }));
    await act(async () => { confirm(); await restore; });
    expect(readPendingFirestoreSettings()).toEqual({ appSettings: { freightRatePerTon: 21 } });
  });
});

describe('CNPJ, cidade e UF apagados', () => {
  const semCnpj = { ...empresa, cnpj: undefined };

  it('continuam marcados quando a empresa é salva de novo antes de a nuvem confirmar', async () => {
    offline();
    openApp({ company: empresa });
    await act(async () => received.props.onUpdateAppSettings({ company: semCnpj }));
    online();
    await act(async () => received.props.onUpdateAppSettings({ company: { ...semCnpj, city: 'Telêmaco Borba' } }));
    expect(sdk.setDoc.mock.lastCall![1].appSettings.company).toEqual({ name: 'Empresa', cnpj: APAGAR, city: 'Telêmaco Borba', state: 'PR' });
    expect(readPendingFirestoreSettings()).toBeNull();
  });

  it('preenchidos de novo, valem com o valor novo', async () => {
    offline();
    openApp({ company: empresa });
    await act(async () => received.props.onUpdateAppSettings({ company: semCnpj }));
    await act(async () => received.props.onUpdateAppSettings({ company: { ...empresa, cnpj: '22' } }));
    expect(readPendingFirestoreSettings()!.appSettings.company).toEqual({ ...empresa, cnpj: '22' });
  });
});

describe('snapshot da nuvem e ação do usuário no mesmo instante', () => {
  beforeEach(() => { sdk.user = { uid: 'u' }; });

  it('trancar um mês parte da lista que acabou de chegar', async () => {
    openApp({ cycles: { lockedMonths: [] } });
    await act(async () => { await wait(); });
    await act(async () => {
      snapshot('settings', [{ id: 'global', appSettings: { cycles: { lockedMonths: ['2026-01'] } } }]);
      received.props.onToggleLockMonth('2026-05');
    });
    expect([...sdk.setDoc.mock.lastCall![1].appSettings.cycles.lockedMonths].sort()).toEqual(['2026-01', '2026-05']);
    expect([...stored().appSettings.cycles.lockedMonths].sort()).toEqual(['2026-01', '2026-05']);
  });

  it('coleção e logo que chegaram no mesmo instante não são desfeitos', async () => {
    openApp({});
    await act(async () => { await wait(); });
    await act(async () => {
      snapshot('depositos', [{ id: 'd-nuvem', date: '2026-08-25', value: 700 }]);
      received.props.onUpdateCustomLogo('data:image/png;base64,AAAA');
      received.props.onUpdateAppSettings({ freightRatePerTon: 21 });
    });
    expect(stored().Depositos_Klabin.map((d: any) => d.id)).toEqual(['d-nuvem']);
    expect(stored().customLogo).toBe('data:image/png;base64,AAAA');
    expect(stored().appSettings.freightRatePerTon).toBe(21);
  });
});

it.each([['{}'], [JSON.stringify({ Cargas: [], Depositos_Klabin: [], Clientes: [] })]])('banco local vazio com restauração pendente não apaga a nuvem: %s', async (raw) => {
  localStorage.setItem(KEY, raw);
  markPendingFirestoreRestore();
  sdk.user = { uid: 'u' };
  sdk.getDocs.mockResolvedValue({ empty: false, docs: [{ id: 'real', data: () => ({}) }] });
  render(<App />);
  await act(async () => { await wait(); });
  expect(sdk.deletes).not.toHaveBeenCalled();
  expect(sdk.sets).not.toHaveBeenCalled();
  expect(hasPendingFirestoreRestore()).toBe(false);
});
