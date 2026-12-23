import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  Firestore,
  collection,
  doc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocsFromServer,
  writeBatch,
} from 'firebase/firestore';
import {
  KlabinDatabase,
  CargaRecord,
  DepositoKlabinRecord,
  ClientRecord,
  VendaRecord,
  ProdutoRecord,
  MotoristaRecord,
  MaoDeObraTicketRecord,
} from '../types';
import { sortByDateDescending } from './dateSorting';
import { isSnapshotConfirmed } from './firebaseSyncReconcile';
import {
  acknowledgeFirestoreSettings,
  cancelRestoreOfEmptyDatabase,
  clearAllPendingFirestoreDeletes,
  clearPendingFirestoreDelete,
  clearPendingFirestoreRestore,
  hasPendingFirestoreRestore,
  hasPendingFirestoreSettings,
  markPendingFirestoreRestore,
  markPendingFirestoreSettings,
  pendingDeleteIds,
  queueFirestoreDelete,
  readPendingFirestoreDeletes,
  readPendingFirestoreRestore,
  readPendingFirestoreSettings,
  widenWithPendingRestoreScope,
  type FirestoreRestoreScope,
} from './firestorePendingOps';
import {
  clearedByRestore,
  toFirestoreSettingsWrite,
  toFirestoreWrite,
  toQueuedRecord,
  withoutClearedFields,
} from './firestoreClearedFields';
import { getSyncHealth, reportListening, reportReadError, reportSnapshot, reportWriteResult } from './firestoreSyncHealth';
import firebaseConfigJson from '../../firebase-applet-config.json';

// Read Firebase configuration directly from config json with fallback to Vite environment
const rawConfig = firebaseConfigJson as Record<string, any>;
const firebaseConfig = {
  apiKey: rawConfig.apiKey || import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: rawConfig.authDomain || import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: rawConfig.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: rawConfig.storageBucket || import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: rawConfig.messagingSenderId || import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: rawConfig.appId || import.meta.env.VITE_FIREBASE_APP_ID,
};
const firestoreDatabaseId = rawConfig.firestoreDatabaseId || import.meta.env.VITE_FIREBASE_DATABASE_ID;

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
}

export type FirebaseSyncStatus =
  | 'CONNECTED'
  | 'SYNCING'
  | 'OFFLINE'
  | 'SIGNED_OUT'
  | 'NOT_CONFIGURED'
  | 'ERROR';

const LAST_SYNC_KEY = 'klabin_last_successful_sync_at';
const PENDING_UPSERTS_KEY = 'klabin_firestore_pending_upserts_v1';

export function getStoredLastSyncTime(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}

export function recordSuccessfulSync(): void {
  try {
    const now = new Date().toISOString();
    localStorage.setItem(LAST_SYNC_KEY, now);
    reportSnapshot();
  } catch (e) {
    console.error(e);
  }
}

/**
 * Performs a safe, read-only verification of the Firebase connection without writing or deleting any document.
 */
export async function testFirebaseConnection(): Promise<{ success: boolean; message: string; error?: any }> {
  if (!isFirebaseConfigured()) {
    return { success: false, message: 'Firebase não está configurado neste ambiente.' };
  }

  const firestore = getFirestoreDb();
  if (!firestore) {
    return { success: false, message: 'Não foi possível inicializar o Firestore.' };
  }

  try {
    const docRef = doc(firestore, 'settings', 'global');
    // getDocFromServer força a ida ao servidor; se vier do cache local (offline), rejeita
    // em vez de responder silenciosamente como sucesso.
    await getDocFromServer(docRef);
    recordSuccessfulSync();
    return { success: true, message: 'Conexão com Firebase funcionando.' };
  } catch (error: any) {
    console.error('[Firestore Test Error]:', error);
    return { success: false, message: 'Não foi possível conectar ao Firebase.', error };
  }
}

/**
 * Returns current real-time diagnostic status of the Firebase sync subsystem.
 */
export function getFirebaseSyncState(): {
  isConfigured: boolean;
  status: FirebaseSyncStatus;
  lastSuccessfulSyncAt: string | null;
  /** Alterações feitas aqui que o servidor ainda não confirmou. */
  pendingChanges: number;
} {
  const isConfigured = isFirebaseConfigured();
  const pendingChanges =
    readPendingFirestoreUpserts().length +
    readPendingFirestoreDeletes().length +
    (hasPendingFirestoreSettings() ? 1 : 0) +
    (hasPendingFirestoreRestore() ? 1 : 0);
  const health = getSyncHealth();

  let status: FirebaseSyncStatus = 'CONNECTED';
  if (!isConfigured) status = 'NOT_CONFIGURED';
  else if (typeof navigator !== 'undefined' && !navigator.onLine) status = 'OFFLINE';
  else if (!health.listening) status = 'SIGNED_OUT';
  else if (health.readError || (health.writeError && pendingChanges > 0)) status = 'ERROR';
  else if (pendingChanges > 0) status = 'SYNCING';

  return { isConfigured, status, lastSuccessfulSyncAt: getStoredLastSyncTime(), pendingChanges };
}

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let hasLoggedConfigWarning = false;
let isSyncSuspended = false;
let isFlushingPendingFirestoreUpserts = false;

export function setFirestoreSyncSuspended(suspended: boolean): void {
  isSyncSuspended = suspended;
}

export function isFirestoreSyncSuspended(): boolean {
  return isSyncSuspended;
}

export function getFirestoreDb(): Firestore | null {
  if (!isFirebaseConfigured()) {
    if (!hasLoggedConfigWarning) {
      console.info('Firebase não configurado. Aplicação funcionando somente com armazenamento local.');
      hasLoggedConfigWarning = true;
    }
    return null;
  }

  try {
    if (!db) {
      app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
      db = firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);
    }
    return db;
  } catch (error) {
    console.error('[Firestore] Erro ao inicializar o Firestore:', error);
    return null;
  }
}

export type FirestoreCollectionKey =
  | 'cargas'
  | 'depositos'
  | 'clientes'
  | 'vendas'
  | 'produtos'
  | 'motoristas'
  | 'maoDeObraTickets';

const FIRESTORE_COLLECTION_KEYS: FirestoreCollectionKey[] = [
  'cargas', 'depositos', 'clientes', 'vendas', 'produtos', 'motoristas',
  'maoDeObraTickets',
];

interface PendingFirestoreUpsert {
  collection: FirestoreCollectionKey;
  record: Record<string, any>;
}

function readPendingFirestoreUpserts(): PendingFirestoreUpsert[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_UPSERTS_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is PendingFirestoreUpsert =>
      Boolean(item?.record?.id) &&
      FIRESTORE_COLLECTION_KEYS.includes(item?.collection)
    );
  } catch {
    return [];
  }
}

function writePendingFirestoreUpserts(items: PendingFirestoreUpsert[]): void {
  try {
    if (items.length === 0) localStorage.removeItem(PENDING_UPSERTS_KEY);
    else localStorage.setItem(PENDING_UPSERTS_KEY, JSON.stringify(items));
  } catch (error) {
    console.error('[Firestore] Falha ao persistir fila local de sincronização:', error);
  }
}

/**
 * O Firestore rejeita `undefined` em qualquer nível. As configurações têm campos opcionais
 * aninhados (ex.: `appSettings.company.cnpj`) que a sanitização deixa como `undefined`;
 * sem esta limpeza a gravação de `settings/global` falhava sempre.
 */
function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, stripUndefinedDeep(item)])
    ) as T;
  }
  return value;
}

function queueFirestoreUpsert(collectionKey: FirestoreCollectionKey, record: Record<string, any>): Record<string, any> {
  const cleanRecord = toQueuedRecord(collectionKey, record);
  const pending = readPendingFirestoreUpserts().filter(
    (item) => !(item.collection === collectionKey && String(item.record.id) === String(cleanRecord.id))
  );
  pending.push({ collection: collectionKey, record: cleanRecord });
  writePendingFirestoreUpserts(pending);
  // Gravar de novo o mesmo documento supera uma exclusão ainda não confirmada.
  clearPendingFirestoreDelete(collectionKey, String(cleanRecord.id));
  return cleanRecord;
}

function acknowledgeFirestoreUpsert(
  collectionKey: FirestoreCollectionKey,
  record: Record<string, any>
): void {
  const serializedRecord = JSON.stringify(record);
  const pending = readPendingFirestoreUpserts();
  const remaining = pending.filter((item) => {
    if (item.collection !== collectionKey || String(item.record.id) !== String(record.id)) return true;
    // A newer local update for the same document must remain queued.
    return JSON.stringify(item.record) !== serializedRecord;
  });
  if (remaining.length !== pending.length) writePendingFirestoreUpserts(remaining);
}

function discardPendingFirestoreUpsert(collectionKey: FirestoreCollectionKey, id: string): void {
  const pending = readPendingFirestoreUpserts();
  const remaining = pending.filter(
    (item) => !(item.collection === collectionKey && String(item.record.id) === String(id))
  );
  if (remaining.length !== pending.length) writePendingFirestoreUpserts(remaining);
}

export function getPendingFirestoreUpserts(collectionKey?: FirestoreCollectionKey): PendingFirestoreUpsert[] {
  const pending = readPendingFirestoreUpserts();
  return collectionKey ? pending.filter((item) => item.collection === collectionKey) : pending;
}

function overlayPendingFirestoreUpserts<T extends { id: string }>(
  collectionKey: FirestoreCollectionKey,
  remoteRecords: T[]
): T[] {
  // Documentos com exclusão local ainda não confirmada não voltam pelo snapshot remoto.
  const deleting = pendingDeleteIds(collectionKey);
  const recordsById = new Map(
    remoteRecords.filter((record) => !deleting.has(String(record.id))).map((record) => [String(record.id), record])
  );
  for (const pending of readPendingFirestoreUpserts()) {
    if (pending.collection === collectionKey) {
      recordsById.set(String(pending.record.id), pending.record as T);
    }
  }
  return Array.from(recordsById.values(), (record) => withoutClearedFields(collectionKey, record));
}

/**
 * Normalizes entity/table names to Firestore collection names
 */
export function toFirestoreCollectionName(name: string): FirestoreCollectionKey | null {
  const normalized = name.toLowerCase().replace(/[^a-z]/g, '');
  // Antes das regras genéricas. As coleções antigas do módulo (maoDeObraLancamentos, Clientes e
  // Produtos) ficam órfãs de propósito: não são lidas, gravadas nem apagadas.
  if (normalized.includes('maodeobra')) return 'maoDeObraTickets';
  if (normalized.includes('carga')) return 'cargas';
  if (normalized.includes('deposito')) return 'depositos';
  if (normalized.includes('cliente')) return 'clientes';
  if (normalized.includes('venda')) return 'vendas';
  if (normalized.includes('produto')) return 'produtos';
  if (normalized.includes('motorista')) return 'motoristas';
  return null;
}

/**
 * Upserts a single document in Firestore (Create or Update)
 */
export async function upsertFirestoreRecord(
  collectionName: FirestoreCollectionKey | string,
  record: any
): Promise<void> {
  const firestore = getFirestoreDb();
  if (!record || !record.id) return;

  const colKey = toFirestoreCollectionName(collectionName) || (collectionName.toLowerCase() as FirestoreCollectionKey);
  const cleanData = queueFirestoreUpsert(colKey, record);
  if (!firestore) return;
  try {
    const docRef = doc(firestore, colKey, String(record.id));
    await setDoc(docRef, toFirestoreWrite(colKey, cleanData), { merge: true });
    acknowledgeFirestoreUpsert(colKey, cleanData);
    reportWriteResult(true);
  } catch (error) {
    reportWriteResult(false);
    console.error(`[Firestore Error] upsert ${colKey}/${record?.id}:`, error);
  }
}

/** Retries writes and deletes made locally while Firestore was unavailable or unauthenticated. */
export async function flushPendingFirestoreUpserts(): Promise<void> {
  if (isFlushingPendingFirestoreUpserts) return;
  if (hasPendingFirestoreRestore()) return;
  isFlushingPendingFirestoreUpserts = true;
  try {
    const firestore = getFirestoreDb();
    if (!firestore) return;

    for (const pending of readPendingFirestoreDeletes()) {
      try {
        await deleteDoc(doc(firestore, pending.collection, pending.id));
        clearPendingFirestoreDelete(pending.collection, pending.id);
        reportWriteResult(true);
      } catch (error) {
        reportWriteResult(false);
        console.warn(`[Firestore] Exclusão pendente mantida para nova tentativa (${pending.collection}/${pending.id}):`, error);
      }
    }

    for (const pending of readPendingFirestoreUpserts()) {
      try {
        const docRef = doc(firestore, pending.collection, String(pending.record.id));
        await setDoc(docRef, toFirestoreWrite(pending.collection, pending.record), { merge: true });
        acknowledgeFirestoreUpsert(pending.collection, pending.record);
        reportWriteResult(true);
      } catch (error) {
        reportWriteResult(false);
        console.warn(`[Firestore] Escrita pendente mantida para nova tentativa (${pending.collection}/${pending.record.id}):`, error);
      }
    }

    const pendingSettings = readPendingFirestoreSettings();
    if (pendingSettings) {
      try {
        await setDoc(doc(firestore, 'settings', 'global'), toFirestoreSettingsWrite(pendingSettings), { merge: true });
        acknowledgeFirestoreSettings(pendingSettings);
        reportWriteResult(true);
      } catch (error) {
        reportWriteResult(false);
        console.warn('[Firestore] Configurações pendentes mantidas para nova tentativa:', error);
      }
    }
  } finally {
    isFlushingPendingFirestoreUpserts = false;
  }
}

/**
 * Deletes a single document from Firestore
 */
export async function deleteFirestoreRecord(
  collectionName: FirestoreCollectionKey | string,
  id: string
): Promise<void> {
  if (!id) return;
  const colKey = toFirestoreCollectionName(collectionName) || (collectionName.toLowerCase() as FirestoreCollectionKey);
  // An explicit delete supersedes any older local upsert for this document. It stays
  // queued until the server confirms it, so a snapshot cannot resurrect the record.
  discardPendingFirestoreUpsert(colKey, id);
  queueFirestoreDelete(colKey, id);
  const firestore = getFirestoreDb();
  if (!firestore) return;

  try {
    const docRef = doc(firestore, colKey, String(id));
    await deleteDoc(docRef);
    clearPendingFirestoreDelete(colKey, id);
    reportWriteResult(true);
  } catch (error) {
    reportWriteResult(false);
    console.error(`[Firestore Error] delete ${colKey}/${id}:`, error);
  }
}

/**
 * Sinks global settings (freight rate, custom logo) to settings/global
 */
export async function syncFirestoreSettings(settings: {
  appSettings?: any;
  customLogo?: string | null;
}): Promise<void> {
  const partial: Record<string, any> = {};
  if (settings.appSettings !== undefined) partial.appSettings = settings.appSettings;
  if (settings.customLogo !== undefined) partial.customLogo = settings.customLogo;

  const merged = markPendingFirestoreSettings(stripUndefinedDeep(partial));

  const firestore = getFirestoreDb();
  if (!firestore) return;

  try {
    const docRef = doc(firestore, 'settings', 'global');
    await setDoc(docRef, toFirestoreSettingsWrite(merged), { merge: true });
    acknowledgeFirestoreSettings(merged);
    reportWriteResult(true);
  } catch (error) {
    reportWriteResult(false);
    console.error('[Firestore Error] sync settings/global:', error);
  }
}

/**
 * Checks if a database is empty or contains only the demo data shipped by older versions
 */
export function isDemoDatabase(database: KlabinDatabase): boolean {
  if (!database) return true;

  const demoCargaIds = new Set(['crg-101', 'crg-102']);
  const demoDepositoIds = new Set(['dep-201']);
  const demoClientIds = new Set(['cli-1', 'cli-2']);
  const demoVendaIds = new Set(['vnd-301']);
  const demoProdIds = new Set(['prod-1', 'prod-2', 'prod-3', 'prod-4', 'prod-5']);
  const demoMotIds = new Set(['mot-1', 'mot-2', 'mot-3']);

  const hasNonDemoCarga = database.Cargas.some((c) => !demoCargaIds.has(c.id));
  const hasNonDemoDeposito = database.Depositos_Klabin.some((d) => !demoDepositoIds.has(d.id));
  const hasNonDemoCliente = (database.Clientes || []).some((c) => !demoClientIds.has(c.id));
  const hasNonDemoVenda = (database.Vendas || []).some((v) => !demoVendaIds.has(v.id));
  const hasNonDemoProduto = (database.Produtos || []).some((p) => !demoProdIds.has(p.id));
  const hasNonDemoMotorista = (database.Motoristas || []).some((m) => !demoMotIds.has(m.id));
  // O módulo Mão de Obra não tem dados de demonstração: qualquer registro é real.
  const hasMaoDeObra = (database.MaoDeObra_Tickets || []).length > 0;

  return !(
    hasNonDemoCarga ||
    hasNonDemoDeposito ||
    hasNonDemoCliente ||
    hasNonDemoVenda ||
    hasNonDemoProduto ||
    hasNonDemoMotorista ||
    hasMaoDeObra
  );
}

/**
 * Checks if Firestore is completely empty across all 6 collections.
 * Only seeds local data if Firestore is completely empty AND local data contains real user records (not demo).
 */
export async function checkAndSeedFirestoreIfEmpty(database: KlabinDatabase): Promise<boolean> {
  const firestore = getFirestoreDb();
  if (!firestore) return false;

  try {
    // Só o servidor pode dizer que a nuvem está vazia. Offline, getDocs responde do cache
    // (vazio no app recém-aberto) e a semeadura enfileirava registros não alterados, que ao
    // reconectar sobrescreviam versões mais novas e ressuscitavam excluídos por outro cliente.
    // Sem servidor, getDocsFromServer rejeita e a semeadura fica para a próxima abertura.
    const [cargasSnap, depositosSnap, clientesSnap, vendasSnap, produtosSnap, motoristasSnap, ...maoDeObraSnaps] =
      await Promise.all([
        getDocsFromServer(collection(firestore, 'cargas')),
        getDocsFromServer(collection(firestore, 'depositos')),
        getDocsFromServer(collection(firestore, 'clientes')),
        getDocsFromServer(collection(firestore, 'vendas')),
        getDocsFromServer(collection(firestore, 'produtos')),
        getDocsFromServer(collection(firestore, 'motoristas')),
        getDocsFromServer(collection(firestore, 'maoDeObraTickets')),
      ]);

    const isCompletelyEmpty =
      cargasSnap.empty &&
      depositosSnap.empty &&
      clientesSnap.empty &&
      vendasSnap.empty &&
      produtosSnap.empty &&
      motoristasSnap.empty &&
      maoDeObraSnaps.every((snap) => snap.empty);

    if (isCompletelyEmpty) {
      if (isDemoDatabase(database)) {
        console.info(
          '[Firestore] Banco Firestore vazio detectado. Dados padrão de demonstração NÃO foram propagados para a nuvem.'
        );
        return false;
      } else {
        console.info(
          '[Firestore] Banco Firestore vazio e dados reais detectados localmente. Inicializando banco na nuvem com dados existentes.'
        );
        for (const c of database.Cargas) await upsertFirestoreRecord('cargas', c);
        for (const d of database.Depositos_Klabin) await upsertFirestoreRecord('depositos', d);
        for (const cli of database.Clientes || []) await upsertFirestoreRecord('clientes', cli);
        for (const v of database.Vendas || []) await upsertFirestoreRecord('vendas', v);
        for (const p of database.Produtos || []) await upsertFirestoreRecord('produtos', p);
        for (const m of database.Motoristas || []) await upsertFirestoreRecord('motoristas', m);
        for (const t of database.MaoDeObra_Tickets || []) await upsertFirestoreRecord('maoDeObraTickets', t);
        if (database.appSettings || database.customLogo) {
          await syncFirestoreSettings({
            appSettings: database.appSettings,
            customLogo: database.customLogo,
          });
        }
        return true;
      }
    }
    return false;
  } catch (error) {
    console.warn('[Firestore] Falha na verificação de inicialização do Firestore:', error);
    return false;
  }
}

/**
 * Guards against treating an empty cache-only snapshot as authoritative.
 * When Firestore can't reach the backend (e.g. misconfigured database id), the SDK
 * may still resolve onSnapshot from an empty local cache instead of erroring out.
 * Only a snapshot confirmed by the server (fromCache === false) may report emptiness
 * as real; an empty snapshot still pending server confirmation is discarded.
 */
function isUnconfirmedEmptySnapshot(
  snap: { empty: boolean; metadata: { fromCache: boolean } },
  label: string
): boolean {
  if (snap.empty && snap.metadata.fromCache) {
    console.warn(
      `[Firestore] Snapshot vazio de ${label} veio do cache local (sem confirmação do servidor); mantendo estado local atual.`
    );
    return true;
  }
  return false;
}

function handleSnapshotError(label: string, err: unknown): void {
  console.error(label, err);
  reportReadError();
}

/**
 * Subscribes to all 7 Firestore collections and settings in realtime.
 * Sends authoritative collection snapshots to the callback to ensure creations, updates,
 * and remote deletions are accurately reflected without resurrection.
 */
export function subscribeToFirestore(
  onCollectionUpdate: (collectionKey: string, data: any, confirmed: boolean) => void
): () => void {
  const firestore = getFirestoreDb();
  if (!firestore) {
    return () => {};
  }

  const unsubscribes: (() => void)[] = [];
  reportListening(true);

  try {
    // 1. Cargas
    const unsubCargas = onSnapshot(
      collection(firestore, 'cargas'),
      { includeMetadataChanges: true },
      (snap) => {
        if (isSyncSuspended || hasPendingFirestoreRestore()) return;
        if (isUnconfirmedEmptySnapshot(snap, 'cargas')) return;
        const confirmed = isSnapshotConfirmed(snap);
        if (confirmed) recordSuccessfulSync();
        let list: CargaRecord[] = [];
        snap.forEach((d) => list.push({ ...d.data(), id: d.id } as CargaRecord));
        list = overlayPendingFirestoreUpserts('cargas', list);
        // Firestore devolve os documentos em ordem de id (uuid), não de data, e
        // essa ordem é o que fica salvo no localStorage. Ordenar já na entrada
        // faz qualquer tela ou PDF herdar a ordem certa, mesmo sem ordenar de novo.
        onCollectionUpdate('Cargas', sortByDateDescending(list, (c) => c.date), confirmed);
      },
      (err) => handleSnapshotError('[Firestore Error] snapshot cargas:', err)
    );
    unsubscribes.push(unsubCargas);

    // 2. Depositos
    const unsubDepositos = onSnapshot(
      collection(firestore, 'depositos'),
      { includeMetadataChanges: true },
      (snap) => {
        if (isSyncSuspended || hasPendingFirestoreRestore()) return;
        if (isUnconfirmedEmptySnapshot(snap, 'depositos')) return;
        const confirmed = isSnapshotConfirmed(snap);
        if (confirmed) recordSuccessfulSync();
        let list: DepositoKlabinRecord[] = [];
        snap.forEach((d) => list.push({ ...d.data(), id: d.id } as DepositoKlabinRecord));
        list = overlayPendingFirestoreUpserts('depositos', list);
        onCollectionUpdate('Depositos_Klabin', sortByDateDescending(list, (d) => d.date), confirmed);
      },
      (err) => handleSnapshotError('[Firestore Error] snapshot depositos:', err)
    );
    unsubscribes.push(unsubDepositos);

    // 3. Clientes
    const unsubClientes = onSnapshot(
      collection(firestore, 'clientes'),
      { includeMetadataChanges: true },
      (snap) => {
        if (isSyncSuspended || hasPendingFirestoreRestore()) return;
        if (isUnconfirmedEmptySnapshot(snap, 'clientes')) return;
        const confirmed = isSnapshotConfirmed(snap);
        if (confirmed) recordSuccessfulSync();
        let list: ClientRecord[] = [];
        snap.forEach((d) => list.push({ ...d.data(), id: d.id } as ClientRecord));
        list = overlayPendingFirestoreUpserts('clientes', list);
        onCollectionUpdate('Clientes', list, confirmed);
      },
      (err) => handleSnapshotError('[Firestore Error] snapshot clientes:', err)
    );
    unsubscribes.push(unsubClientes);

    // 4. Vendas
    const unsubVendas = onSnapshot(
      collection(firestore, 'vendas'),
      { includeMetadataChanges: true },
      (snap) => {
        if (isSyncSuspended || hasPendingFirestoreRestore()) return;
        if (isUnconfirmedEmptySnapshot(snap, 'vendas')) return;
        const confirmed = isSnapshotConfirmed(snap);
        if (confirmed) recordSuccessfulSync();
        let list: VendaRecord[] = [];
        snap.forEach((d) => list.push({ ...d.data(), id: d.id } as VendaRecord));
        list = overlayPendingFirestoreUpserts('vendas', list);
        onCollectionUpdate('Vendas', sortByDateDescending(list, (v) => v.date), confirmed);
      },
      (err) => handleSnapshotError('[Firestore Error] snapshot vendas:', err)
    );
    unsubscribes.push(unsubVendas);

    // 5. Produtos
    const unsubProdutos = onSnapshot(
      collection(firestore, 'produtos'),
      { includeMetadataChanges: true },
      (snap) => {
        if (isSyncSuspended || hasPendingFirestoreRestore()) return;
        if (isUnconfirmedEmptySnapshot(snap, 'produtos')) return;
        const confirmed = isSnapshotConfirmed(snap);
        if (confirmed) recordSuccessfulSync();
        let list: ProdutoRecord[] = [];
        snap.forEach((d) => list.push({ ...d.data(), id: d.id } as ProdutoRecord));
        list = overlayPendingFirestoreUpserts('produtos', list);
        onCollectionUpdate('Produtos', list, confirmed);
      },
      (err) => handleSnapshotError('[Firestore Error] snapshot produtos:', err)
    );
    unsubscribes.push(unsubProdutos);

    // 6. Motoristas
    const unsubMotoristas = onSnapshot(
      collection(firestore, 'motoristas'),
      { includeMetadataChanges: true },
      (snap) => {
        if (isSyncSuspended || hasPendingFirestoreRestore()) return;
        if (isUnconfirmedEmptySnapshot(snap, 'motoristas')) return;
        const confirmed = isSnapshotConfirmed(snap);
        if (confirmed) recordSuccessfulSync();
        let list: MotoristaRecord[] = [];
        snap.forEach((d) => list.push({ ...d.data(), id: d.id } as MotoristaRecord));
        list = overlayPendingFirestoreUpserts('motoristas', list);
        onCollectionUpdate('Motoristas', list, confirmed);
      },
      (err) => handleSnapshotError('[Firestore Error] snapshot motoristas:', err)
    );
    unsubscribes.push(unsubMotoristas);

    // 7–9. Mão de Obra (lançamentos e cadastros próprios do módulo)
    const unsubMaoDeObraTickets = onSnapshot(
      collection(firestore, 'maoDeObraTickets'),
      { includeMetadataChanges: true },
      (snap) => {
        if (isSyncSuspended || hasPendingFirestoreRestore()) return;
        if (isUnconfirmedEmptySnapshot(snap, 'maoDeObraTickets')) return;
        const confirmed = isSnapshotConfirmed(snap);
        if (confirmed) recordSuccessfulSync();
        let list: MaoDeObraTicketRecord[] = [];
        snap.forEach((d) => list.push({ ...d.data(), id: d.id } as MaoDeObraTicketRecord));
        list = overlayPendingFirestoreUpserts('maoDeObraTickets', list);
        onCollectionUpdate('MaoDeObra_Tickets', sortByDateDescending(list, (t) => t.date, (t) => t.createdAt), confirmed);
      },
      (err) => handleSnapshotError('[Firestore Error] snapshot maoDeObraTickets:', err)
    );
    unsubscribes.push(unsubMaoDeObraTickets);

    // 10. Settings (global doc) — doc único, sem semântica de upsert parcial:
    // enquanto não confirmado, ignora o snapshot por inteiro (mantém o que já
    // está local) em vez de arriscar sobrepor um campo mais novo com um valor
    // velho vindo do cache. Enquanto houver mudança local ainda não confirmada
    // (fila de settings pendente), ignora qualquer snapshot, mesmo confirmado:
    // ele reflete o servidor antes do envio, e aplicá-lo apagaria a mudança local.
    const unsubSettings = onSnapshot(
      collection(firestore, 'settings'),
      { includeMetadataChanges: true },
      (snap) => {
        if (isSyncSuspended || hasPendingFirestoreRestore()) return;
        if (isUnconfirmedEmptySnapshot(snap, 'settings')) return;
        if (!isSnapshotConfirmed(snap)) return;
        if (hasPendingFirestoreSettings()) return;
        recordSuccessfulSync();
        snap.forEach((d) => {
          if (d.id === 'global') {
            const data = d.data();
            onCollectionUpdate('Settings', data, true);
          }
        });
      },
      (err) => handleSnapshotError('[Firestore Error] snapshot settings:', err)
    );
    unsubscribes.push(unsubSettings);
  } catch (err) {
    handleSnapshotError('[Firestore Error] Falha ao registrar listeners do Firestore:', err);
  }

  return () => {
    reportListening(false);
    unsubscribes.forEach((unsub) => {
      try {
        unsub();
      } catch (e) {
        console.error('[Firestore Error] Falha ao cancelar inscrição:', e);
      }
    });
  };
}

/**
 * Authoritatively synchronizes a restored backup into Firestore.
 * 1. Suspends incoming snapshots to prevent race conditions.
 * 2. Compares existing remote documents in all 6 collections against restored data.
 * 3. Deletes any remote document not in the restored data (no resurrection / ghost data).
 * 4. Upserts all restored documents.
 * 5. Syncs global settings.
 * 6. Executes operations in safe chunks using Firestore writeBatch (<= 400 ops per batch).
 * 7. Resumes snapshot listeners.
 */
export async function restoreFirestoreAuthoritatively(
  database: KlabinDatabase | (() => KlabinDatabase),
  requestedScope?: FirestoreRestoreScope
): Promise<{ success: boolean; error?: any; offline?: boolean }> {
  // The restored database is the new explicit source of truth. The restore is
  // marked as pending until the server confirms it: without login or connection,
  // local data and queued operations are kept and the restore is retried on the
  // next login (see useKlabinDatabase) instead of being lost.
  // A scope limits the restore to the collections and settings fields present in the
  // backup: absent collections are never read, deleted or rewritten. A restore still
  // pending from before widens the scope so its collections are not forgotten.
  const scope = widenWithPendingRestoreScope(requestedScope);
  const inScope = (collectionKey: string) => !scope || scope.collections.includes(collectionKey);
  const firestore = getFirestoreDb();
  if (!firestore) {
    // Local-only mode: there is no cloud to reconcile.
    writePendingFirestoreUpserts(readPendingFirestoreUpserts().filter((item) => !inScope(item.collection)));
    for (const item of readPendingFirestoreDeletes()) {
      if (inScope(item.collection)) clearPendingFirestoreDelete(item.collection, item.id);
    }
    if (!scope) clearAllPendingFirestoreDeletes();
    clearPendingFirestoreRestore();
    return { success: true };
  }
  // Marked before any await, so closing the app at any later point keeps the restore
  // pending with its scope. Only this run may clear the mark when the server confirms.
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  markPendingFirestoreRestore(scope, runId);
  // Com a marca gravada, a restauração leva as configurações do banco local: as que esperavam na fila
  // ficam superadas e não podem ir de carona no envio de uma mudança feita depois dela.
  const supersededSettings = readPendingFirestoreSettings();
  if (supersededSettings && hasPendingFirestoreRestore()) {
    acknowledgeFirestoreSettings(supersededSettings, scope ? scope.settingsFields : ['appSettings']);
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { success: false, offline: true };
  }
  // One cloud restore at a time. A run that outlived the caller's time limit keeps its
  // writes queued in the SDK until the connection returns; the next run (a new restore or
  // the retry on login) starts only after it settles, with the local data of that moment.
  const getDatabase = typeof database === 'function' ? database : () => database;
  const run = firestoreRestoreQueue.then(() => runFirestoreRestore(firestore, getDatabase, scope, runId));
  firestoreRestoreQueue = run.catch(() => undefined);
  return run;
}

let firestoreRestoreQueue: Promise<unknown> = Promise.resolve();

/** Retries, on login, a restore that the cloud has not confirmed yet, with its saved scope. */
export async function retryPendingFirestoreRestore(getDatabase: () => KlabinDatabase): Promise<{ success: boolean; error?: any; offline?: boolean }> {
  if (cancelRestoreOfEmptyDatabase(getDatabase())) return { success: true };
  return restoreFirestoreAuthoritatively(getDatabase, readPendingFirestoreRestore().scope);
}

async function runFirestoreRestore(
  firestore: Firestore,
  getDatabase: () => KlabinDatabase,
  scope: FirestoreRestoreScope | undefined,
  runId: string
): Promise<{ success: boolean; error?: any }> {
  const inScope = (collectionKey: string) => !scope || scope.collections.includes(collectionKey);
  setFirestoreSyncSuspended(true);

  try {
    // Orphans are read from the server only: the local cache may be incomplete, and offline this
    // fails at once instead of queueing writes computed from stale data.
    const remoteSnaps = new Map<string, Awaited<ReturnType<typeof getDocsFromServer>>>();
    for (const key of FIRESTORE_COLLECTION_KEYS.filter(inScope)) {
      remoteSnaps.set(key, await getDocsFromServer(collection(firestore, key)));
    }
    // Lido só depois da espera acima: daqui até o primeiro commit nada mais espera, então uma mudança
    // feita durante a leitura entra na restauração em vez de ser sobrescrita por ela.
    const database = getDatabase();
    // Operations already queued are part of `database` and are written by this restore;
    // only those may be dropped on success. Newer ones made meanwhile stay queued, and so
    // do queued operations of collections outside the scope, which this restore never writes.
    const upsertsAtStart = new Set(
      readPendingFirestoreUpserts().filter((item) => inScope(item.collection)).map((item) => JSON.stringify(item))
    );
    const deletesAtStart = readPendingFirestoreDeletes().filter((item) => inScope(item.collection));
    // A restauração grava settingsData (abaixo) como retrato autoritativo dos campos que ela
    // mesma toca. Uma mudança pendente de antes da restauração (ex.: trava de mês feita
    // offline) fica obsoleta só nesses campos: o flush reenviaria o valor velho por cima do
    // que a restauração acabou de gravar. Campo pendente fora do escopo (backup parcial que
    // não o traz) continua na fila. Só é seguro descartar se nada mais novo chegou à fila
    // enquanto a restauração corria — ver `writtenSettingsFields` abaixo.
    const settingsPendingAtStart = readPendingFirestoreSettings();
    let writtenSettingsFields: string[] | undefined;

    const collectionsOf = (db: KlabinDatabase) => ([
      { key: 'cargas', records: db.Cargas || [] },
      { key: 'depositos', records: db.Depositos_Klabin || [] },
      { key: 'clientes', records: db.Clientes || [] },
      { key: 'vendas', records: db.Vendas || [] },
      { key: 'produtos', records: db.Produtos || [] },
      { key: 'motoristas', records: db.Motoristas || [] },
      { key: 'maoDeObraTickets', records: db.MaoDeObra_Tickets || [] },
    ] as { key: FirestoreCollectionKey; records: any[] }[]).filter((col) => inScope(col.key));
    const collectionsToSync = collectionsOf(database);

    const remoteById = new Map<string, any>();
    remoteSnaps.forEach((snap, key) => snap.docs.forEach((d) => remoteById.set(`${key}/${d.id}`, d)));
    /** O que gravar para um registro, com as marcas dos campos que a nuvem tem e ele não. */
    const restoredData = (colKey: string, rec: any): Record<string, any> => {
      const present = Object.fromEntries(Object.entries(rec).filter(([, value]) => value !== undefined));
      return { ...present, ...clearedByRestore(colKey, remoteById.get(`${colKey}/${rec.id}`)?.data?.(), present) };
    };

    interface QueuedOp {
      type: 'set' | 'delete';
      colKey: string;
      docId: string;
      data?: any;
      mergeFields?: string[];
    }

    const operations: QueuedOp[] = [];

    // 1. Process the entity collections in scope.
    for (const col of collectionsToSync) {
      const snap = remoteSnaps.get(col.key)!;
      const targetIdSet = new Set(col.records.map((r) => String(r.id)));

      // Delete orphaned documents (documents in Firestore that are absent in backup)
      for (const remoteDoc of snap.docs) {
        if (!targetIdSet.has(remoteDoc.id)) {
          operations.push({
            type: 'delete',
            colKey: col.key,
            docId: remoteDoc.id,
          });
        }
      }

      // Upsert restored documents
      for (const rec of col.records) {
        if (rec && rec.id) {
          operations.push({
            type: 'set',
            colKey: col.key,
            docId: String(rec.id),
            data: restoredData(col.key, rec),
          });
        }
      }
    }

    // 2. Process Settings (global doc), no primeiro lote: uma mudança feita entre dois lotes sai depois dele.
    const cleanSettings: Record<string, any> = {};
    if (database.appSettings !== undefined) cleanSettings.appSettings = database.appSettings;
    if (database.customLogo !== undefined || scope) cleanSettings.customLogo = database.customLogo || null;
    const settingsData = stripUndefinedDeep(cleanSettings);
    if (!scope) {
      operations.unshift({ type: 'set', colKey: 'settings', docId: 'global', data: settingsData });
      // Sem escopo: autoritativo só para as chaves de topo realmente escritas (appSettings e/ou
      // customLogo, o que estiver definido). Por chave, não pelo objeto inteiro, para uma mudança
      // pendente só de customLogo chegada durante a restauração não travar o ack do appSettings
      // já superado.
      writtenSettingsFields = Object.keys(settingsData);
    } else {
      // mergeFields replaces exactly these paths and leaves every other remote field alone.
      const mergeFields = scope.settingsFields.filter((path) => readFieldPath(settingsData, path) !== undefined);
      if (mergeFields.length > 0) {
        operations.unshift({ type: 'set', colKey: 'settings', docId: 'global', data: settingsData, mergeFields });
      }
      writtenSettingsFields = mergeFields; // com escopo: só esses campos saem da fila pendente
    }

    // 3. Execute queued operations in batches of max 400 (Firestore limit is 500).
    // commit() resolves only when the server confirms; offline it stays pending.
    const BATCH_SIZE = 400;
    for (let i = 0; i < operations.length; i += BATCH_SIZE) {
      const chunk = operations.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(firestore);
      // Do segundo lote em diante houve espera: o registro vai como está agora, para uma edição ou
      // exclusão feita nesse meio tempo não ser desfeita pelo que foi lido no começo.
      const latest = new Map<string, any>();
      if (i > 0) {
        for (const col of collectionsOf(getDatabase())) {
          for (const rec of col.records) if (rec?.id) latest.set(`${col.key}/${rec.id}`, rec);
        }
      }

      for (const queued of chunk) {
        const current = latest.get(`${queued.colKey}/${queued.docId}`);
        const op: QueuedOp =
          i === 0 || queued.colKey === 'settings' ? queued
          : current ? { ...queued, type: 'set', data: restoredData(queued.colKey, current) }
          : { ...queued, type: 'delete' };
        const docRef = doc(firestore, op.colKey, op.docId);
        if (op.type === 'delete') {
          batch.delete(docRef);
        } else {
          batch.set(docRef, op.data, op.mergeFields ? { mergeFields: op.mergeFields } : { merge: true });
        }
      }

      await batch.commit();
    }

    writePendingFirestoreUpserts(readPendingFirestoreUpserts().filter((item) => !upsertsAtStart.has(JSON.stringify(item))));
    for (const item of deletesAtStart) clearPendingFirestoreDelete(item.collection, item.id);
    if (settingsPendingAtStart) acknowledgeFirestoreSettings(settingsPendingAtStart, writtenSettingsFields);
    clearPendingFirestoreRestore(runId);
    reportWriteResult(true);
    return { success: true };
  } catch (error) {
    reportWriteResult(false);
    console.error('[Firestore Error] Falha durante restauração autoritativa:', error);
    return { success: false, error };
  } finally {
    setFirestoreSyncSuspended(false);
  }
}

/** Reads a dotted Firestore field path such as `appSettings.cycles.lockedMonths`. */
function readFieldPath(data: Record<string, any>, path: string): unknown {
  return path.split('.').reduce<any>((value, key) => (value == null ? undefined : value[key]), data);
}
