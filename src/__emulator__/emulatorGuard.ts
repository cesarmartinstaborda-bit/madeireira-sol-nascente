/**
 * Trava de segurança dos testes do emulador: sem `FIRESTORE_EMULATOR_HOST` local e sem um
 * projeto "demo-", nada roda. Projetos "demo-" só existem no emulador e não alcançam o
 * Firebase real; nenhuma credencial é usada.
 */
const host = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = process.env.FIRESTORE_EMULATOR_PROJECT_ID;

if (!host) {
  throw new Error('FIRESTORE_EMULATOR_HOST não está definido. Os testes do emulador só rodam por "npm run test:emulator".');
}
if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(host)) {
  throw new Error(`FIRESTORE_EMULATOR_HOST precisa apontar para esta máquina (recebido: ${host}).`);
}
if (!projectId || !projectId.startsWith('demo-')) {
  throw new Error(`FIRESTORE_EMULATOR_PROJECT_ID precisa começar com "demo-" (recebido: ${projectId ?? 'vazio'}).`);
}

export const EMULATOR_HOST = host;
export const EMULATOR_PROJECT_ID = projectId;

/** localStorage em memória: o app guarda nele o banco local e as marcas pendentes. */
class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  get length() { return this.items.size; }
  clear() { this.items.clear(); }
  getItem(key: string) { return this.items.has(key) ? this.items.get(key)! : null; }
  key(index: number) { return [...this.items.keys()][index] ?? null; }
  removeItem(key: string) { this.items.delete(key); }
  setItem(key: string, value: string) { this.items.set(key, String(value)); }
}

if (typeof globalThis.localStorage === 'undefined') {
  Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true });
}
