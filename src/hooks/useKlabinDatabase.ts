import { useState, useEffect, useRef } from 'react';
import { KlabinDatabase } from '../types';
import { loadDatabase, saveDatabase, sanitizeDatabase, createAutoBackup, getDatabaseLoadIssue } from '../utils/storage';
import { onFirebaseUser } from '../utils/googleAuth';
import {
  subscribeToFirestore,
  checkAndSeedFirestoreIfEmpty,
  flushPendingFirestoreUpserts,
  isFirebaseConfigured,
  retryPendingFirestoreRestore,
} from '../utils/firebaseSync';
import { hasPendingFirestoreRestore } from '../utils/firestorePendingOps';
import { mergeUnconfirmedCollection } from '../utils/firebaseSyncReconcile';

/**
 * Owns the application database state: local persistence and real-time Firestore sync.
 *
 * - `database`: current sanitized state, seeded from localStorage.
 * - `setDatabase`: raw setter, for callers that persist/sync on their own. Also used by cloud snapshots.
 * - `mutateDatabase`: applies a user mutation, sanitizing and auto-backing up the result.
 */
export function useKlabinDatabase() {
  const [database, setDatabaseState] = useState<KlabinDatabase>(() => loadDatabase());
  const [loadIssue, setLoadIssue] = useState<string | null>(() => getDatabaseLoadIssue());
  const [saveFailed, setSaveFailed] = useState(false);

  const databaseRef = useRef(database);

  // Todo mundo grava por aqui: o ref muda junto com o estado, sem esperar a renderização. Uma ação do
  // usuário logo depois de um snapshot da nuvem parte dele, em vez de sobrescrevê-lo com o estado anterior.
  const setDatabase = (update: KlabinDatabase | ((prev: KlabinDatabase) => KlabinDatabase)) => {
    const next = typeof update === 'function' ? update(databaseRef.current) : update;
    databaseRef.current = next;
    setDatabaseState(next);
  };

  // Persist locally whenever state changes (without triggering auto-backup on mount/reload/snapshots)
  useEffect(() => {
    setSaveFailed(!saveDatabase(database, { createBackup: false }));
  }, [database]);

  // Helper for applying user mutations. The state updater stays pure: the
  // primary localStorage write is handled by the effect above on every change.
  // Auto-backup is fired here (throttled inside createAutoBackup) and off the
  // click, so a status toggle no longer serializes the whole DB synchronously.
  const mutateDatabase = (updater: (prev: KlabinDatabase) => KlabinDatabase) => {
    // Compute from the latest committed/mutated value ourselves instead of
    // putting the updater inside React's queue. Domain handlers may need the
    // record produced by the mutation immediately to mirror it to Firestore;
    // React is free to defer a setState updater, which previously made those
    // handlers occasionally skip their cloud write.
    const next = sanitizeDatabase(updater(databaseRef.current));
    setDatabase(next);
    setTimeout(() => createAutoBackup(next), 0);
    return next;
  };

  // Auth gates synchronization; without configuration/session the app stays local.
  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    let unsubscribe = () => {};
    let activeUser: string | null = null;
    const stopAuth = onFirebaseUser((user) => {
      const uid = user?.uid ?? null;
      if (uid === activeUser) return;
      unsubscribe();
      unsubscribe = () => {};
      activeUser = uid;
      if (!user) return;
      // Seed first: if the cloud is genuinely empty, the complete local database
      // must be uploaded before retrying individual queued records. Running both
      // checks concurrently could make one queued document render the cloud
      // non-empty and prevent the remaining local records from being seeded.
      // A restauração de backup que não chegou à nuvem (sem login/conexão) é refeita
      // primeiro, com o estado local atual; snapshots ficam ignorados até ela confirmar.
      const initialSync = hasPendingFirestoreRestore()
        ? retryPendingFirestoreRestore(() => databaseRef.current).then((result) => {
            if (!result.success) throw new Error('Restauração pendente ainda não sincronizada.');
          })
        : checkAndSeedFirestoreIfEmpty(databaseRef.current).then(() => undefined);
      initialSync
        .catch((err) => {
          console.warn('[Firestore] Inicialização:', err);
        })
        .then(() => (hasPendingFirestoreRestore() ? undefined : flushPendingFirestoreUpserts()))
        .catch((err) => {
          console.warn('[Firestore] Reenvio de alterações locais pendentes:', err);
        });

      const stopFirestoreSubscription = subscribeToFirestore((collectionKey, data, confirmed) => {
        if (activeUser !== uid) return;
        setDatabase((prev) => {
          if (collectionKey === 'Settings') {
            const updated = {
              ...prev,
              // Uma seção que a nuvem ainda não tem continua com o valor local.
              appSettings: { ...prev.appSettings, ...data.appSettings },
              customLogo: data.customLogo !== undefined ? data.customLogo : prev.customLogo,
            };
            return sanitizeDatabase(updated);
          }

          const key = collectionKey as keyof KlabinDatabase;
          const nextList = confirmed
            ? data
            : mergeUnconfirmedCollection(
                (prev[key] as unknown as Array<{ id: string }>) ?? [],
                (data as Array<{ id: string }>) ?? []
              );
          const updated = {
            ...prev,
            [collectionKey]: nextList,
          };
          return sanitizeDatabase(updated);
        });
      });

      // Rede volta com o app aberto (sem reiniciar): reenvia a fila de
      // escritas/exclusões pendentes. flushPendingFirestoreUpserts já se
      // protege contra rodar em paralelo com o flush do boot (acima) ou com
      // uma restauração de backup em andamento.
      const handleOnline = () => {
        flushPendingFirestoreUpserts().catch((err) => {
          console.warn('[Firestore] Reenvio ao reconectar:', err);
        });
      };
      window.addEventListener('online', handleOnline);

      unsubscribe = () => {
        window.removeEventListener('online', handleOnline);
        stopFirestoreSubscription();
      };
    });
    return () => { activeUser = null; stopAuth(); unsubscribe(); };
  }, []);

  /** Troca o banco inteiro (restauração) com o ref já atualizado para quem ler em seguida. */
  const replaceDatabase = (next: KlabinDatabase) => setDatabase(next);
  /** Estado atual, inclusive mudanças ainda não renderizadas nem gravadas no localStorage. */
  const getLatestDatabase = () => databaseRef.current;

  const storageIssue = saveFailed
    ? 'Não foi possível salvar as últimas alterações neste computador (espaço local cheio ou bloqueado). Exporte um backup em Configurações antes de fechar o aplicativo.'
    : loadIssue;
  const dismissLoadIssue = () => setLoadIssue(null);

  return { database, setDatabase, mutateDatabase, replaceDatabase, getLatestDatabase, storageIssue, canDismissStorageIssue: !saveFailed, dismissLoadIssue };
}
