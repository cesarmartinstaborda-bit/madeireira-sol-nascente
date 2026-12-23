/**
 * Saúde real da sincronização, para a tela não dizer "Conectada" só porque há internet.
 * Erro de leitura vale até os listeners serem refeitos (o Firestore encerra o listener que
 * falha); erro de escrita vale até uma escrita dar certo.
 */
const SYNC_STATE_EVENT = 'firestore-sync-state';

let listening = false;
let readError = false;
let writeError = false;

function notify(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SYNC_STATE_EVENT));
}

export function reportListening(active: boolean): void {
  listening = active;
  readError = false;
  notify();
}

export function reportReadError(): void {
  readError = true;
  notify();
}

export function reportWriteResult(success: boolean): void {
  writeError = !success;
  notify();
}

export function reportSnapshot(): void {
  notify();
}

export function getSyncHealth() {
  return { listening, readError, writeError };
}

export function onSyncStateChange(listener: () => void): () => void {
  window.addEventListener(SYNC_STATE_EVENT, listener);
  return () => window.removeEventListener(SYNC_STATE_EVENT, listener);
}
