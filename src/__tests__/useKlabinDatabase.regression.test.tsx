import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';
const cloud = vi.hoisted(() => ({ listener: null as any, unsubscribe: vi.fn(), seed: vi.fn().mockResolvedValue(false), flush: vi.fn().mockResolvedValue(undefined), restore: vi.fn().mockResolvedValue({ success: true }) }));
vi.mock('../utils/firebaseSync', async () => {
  const pending = await import('../utils/firestorePendingOps');
  return {
    subscribeToFirestore: (cb: any) => { cloud.listener = cb; return cloud.unsubscribe; }, checkAndSeedFirestoreIfEmpty: cloud.seed, flushPendingFirestoreUpserts: cloud.flush, restoreFirestoreAuthoritatively: cloud.restore, isFirebaseConfigured: () => true,
    // Mesmo contrato da função real: lê o banco no início da rodada e usa o escopo salvo na marca.
    retryPendingFirestoreRestore: (getDatabase: () => any) => cloud.restore(getDatabase(), pending.readPendingFirestoreRestore().scope),
  };
});
// A sincronização agora espera o Firebase Auth: `auth.current` é o usuário no
// mount e `auth.cb` deixa o teste disparar login/logout depois.
const auth = vi.hoisted(() => ({ cb: null as null | ((u: any) => void), current: null as any }));
vi.mock('../utils/googleAuth', () => ({ getCurrentGoogleUser: () => auth.current, onFirebaseUser: (cb: any) => { auth.cb = cb; cb(auth.current); return vi.fn(); } }));
import { useKlabinDatabase } from '../hooks/useKlabinDatabase';
import { getAutoBackups, sanitizeDatabase } from '../utils/storage';
beforeEach(() => { localStorage.clear(); localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(regressionDatabase())); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-09-06T12:00:00Z')); vi.clearAllMocks(); cloud.listener = null; auth.cb = null; auth.current = { uid: 'test-user', email: 'cesarmartinstaborda@gmail.com' }; });
afterEach(() => { cleanup(); vi.useRealTimers(); });
it('persiste mutações locais e adia backup; snapshots e setter bruto não agendam backup', () => {
  const { result } = renderHook(useKlabinDatabase);
  expect(getAutoBackups()).toHaveLength(0);
  act(() => result.current.mutateDatabase(prev => ({ ...prev, Depositos_Klabin: [{ id: 'new', date: '2026-09-01', value: 2000 }] })));
  expect(JSON.parse(localStorage.getItem('klabin_base_app_database_v1')!).Depositos_Klabin[0].value).toBe(2000);
  expect(getAutoBackups()).toHaveLength(0);
  act(() => vi.runOnlyPendingTimers());
  expect(getAutoBackups()[0].data.Depositos_Klabin[0].value).toBe(2000);
  act(() => cloud.listener('Depositos_Klabin', [], true));
  expect(result.current.database.Depositos_Klabin).toEqual([]);
  act(() => vi.advanceTimersByTime(100000));
  expect(getAutoBackups()[0].data.Depositos_Klabin[0].value).toBe(2000);
  act(() => result.current.setDatabase(sanitizeDatabase(regressionDatabase())));
  act(() => vi.advanceTimersByTime(100000));
  expect(getAutoBackups()[0].data.Depositos_Klabin[0].value).toBe(2000);
  expect(getAutoBackups()[0].data.Depositos_Klabin[0].value).toBe(2000);
});
it('executa a transformação imediatamente sobre a referência mais recente e devolve o estado aplicado', () => {
  const { result } = renderHook(useKlabinDatabase);
  let updaterExecutions = 0;
  let next: any;

  act(() => {
    next = result.current.mutateDatabase((prev) => {
      updaterExecutions++;
      return { ...prev, Depositos_Klabin: [{ id: 'sync', date: '2026-09-02', value: 4100 }] };
    });
  });

  expect(updaterExecutions).toBe(1);
  expect(next.Depositos_Klabin[0].value).toBe(4100);
  expect(result.current.database.Depositos_Klabin[0].value).toBe(4100);
});
it('mescla Settings conforme presença dos campos, mantém demais coleções e encerra uma assinatura', async () => {
  const view = renderHook(useKlabinDatabase);
  const before = view.result.current.database;
  act(() => cloud.listener('Settings', { customLogo: 'data:image/png;base64,AAAA' }));
  expect(view.result.current.database.appSettings).toEqual(before.appSettings);
  expect(view.result.current.database.Cargas).toEqual(before.Cargas);
  act(() => cloud.listener('Settings', { customLogo: null }));
  expect(view.result.current.database.customLogo).toBeUndefined();
  expect(cloud.seed).toHaveBeenCalledTimes(1);
  await act(async () => { await Promise.resolve(); });
  expect(cloud.flush).toHaveBeenCalledTimes(1);
  view.unmount(); expect(cloud.unsubscribe).toHaveBeenCalledTimes(1);
});
it('só assina o Firestore depois que o Firebase Auth confirma um usuário e cancela ao sair', () => {
  auth.current = null; // sem sessão no mount
  const { unmount } = renderHook(useKlabinDatabase);
  expect(cloud.listener).toBeNull();
  expect(cloud.seed).not.toHaveBeenCalled();
  act(() => auth.cb!({ uid: 'u1', email: 'cesarmartinstaborda@gmail.com' }));
  expect(typeof cloud.listener).toBe('function');
  expect(cloud.seed).toHaveBeenCalledTimes(1);
  act(() => auth.cb!(null)); // logout / sessão expirada
  expect(cloud.unsubscribe).toHaveBeenCalledTimes(1);
  unmount();
});
it('login tardio usa dados locais atuais e callbacks após logout não sobrescrevem o banco', () => {
  auth.current = null;
  const { result } = renderHook(useKlabinDatabase);
  act(() => result.current.mutateDatabase(prev => ({ ...prev, Depositos_Klabin: [{ id: 'latest', date: '2026-09-01', value: 3000 }] })));
  act(() => auth.cb!({ uid: 'u1' }));
  expect(cloud.seed.mock.calls[0][0].Depositos_Klabin[0].id).toBe('latest');
  act(() => auth.cb!({ uid: 'u1' }));
  expect(cloud.seed).toHaveBeenCalledTimes(1);
  const lateSnapshot = cloud.listener;
  act(() => auth.cb!(null));
  act(() => lateSnapshot('Depositos_Klabin', []));
  expect(result.current.database.Depositos_Klabin[0].id).toBe('latest');
});

it('no login, refaz a restauração pendente com o banco local antes de qualquer envio e não semeia a nuvem', async () => {
  localStorage.setItem('klabin_firestore_pending_restore_v1', '2026-09-06T11:00:00.000Z');
  cloud.restore.mockImplementationOnce(async () => {
    localStorage.removeItem('klabin_firestore_pending_restore_v1');
    return { success: true };
  });
  renderHook(() => useKlabinDatabase());
  await vi.waitFor(() => expect(cloud.flush).toHaveBeenCalledTimes(1));
  // Marcador antigo (só a data): sem escopo, a nova tentativa vale para todas as coleções.
  expect(cloud.restore).toHaveBeenCalledWith(expect.objectContaining({ Cargas: sanitizeDatabase(regressionDatabase()).Cargas }), undefined);
  expect(cloud.seed).not.toHaveBeenCalled();
});

it('se a restauração pendente falhar de novo, nada é reenviado e a marca continua', async () => {
  localStorage.setItem('klabin_firestore_pending_restore_v1', '2026-09-06T11:00:00.000Z');
  cloud.restore.mockResolvedValueOnce({ success: false });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  renderHook(() => useKlabinDatabase());
  await vi.waitFor(() => expect(warn).toHaveBeenCalledWith('[Firestore] Inicialização:', expect.any(Error)));
  await Promise.resolve(); await Promise.resolve();
  expect(cloud.flush).not.toHaveBeenCalled();
  expect(localStorage.getItem('klabin_firestore_pending_restore_v1')).not.toBeNull();
});

it('rede volta com o app aberto, sem reiniciar: reenvia a fila de escritas pendentes', async () => {
  renderHook(() => useKlabinDatabase());
  await vi.waitFor(() => expect(cloud.flush).toHaveBeenCalledTimes(1)); // flush de boot
  act(() => { window.dispatchEvent(new Event('online')); });
  await vi.waitFor(() => expect(cloud.flush).toHaveBeenCalledTimes(2));
});

