import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';

vi.mock('../utils/googleAuth', () => ({ getCurrentGoogleUser: () => null, onFirebaseUser: () => vi.fn(), initAuth: () => () => {}, googleSignIn: vi.fn(), googleSignOut: vi.fn(), getAccessToken: async () => null }));
import App from '../App';
import { useKlabinDatabase } from '../hooks/useKlabinDatabase';
import { hasPendingFirestoreRestore, markPendingFirestoreRestore } from '../utils/firestorePendingOps';
import { checkLogoFile } from '../utils/logoFile';
import { createAutoBackup, getDatabaseLoadIssue, loadDatabase } from '../utils/storage';

const KEY = 'klabin_base_app_database_v1';
const COPY = 'klabin_base_app_database_corrupted_v1';
const ILEGIVEL = '{"Cargas":[{"id":"real"';
beforeEach(() => { localStorage.clear(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('banco ilegível volta para o backup automático mais recente e guarda o conteúdo original', () => {
  createAutoBackup(regressionDatabase(), { force: true });
  localStorage.setItem(KEY, ILEGIVEL);
  expect(loadDatabase().Cargas.map((c) => c.id)).toEqual(['c1']);
  expect(localStorage.getItem(COPY)).toBe(ILEGIVEL);
  expect(getDatabaseLoadIssue()).toMatch(/recuperado o backup automático/);
});

it.each([ILEGIVEL, '[]', '"texto"'])('banco ilegível sem backup abre vazio, nunca com dados de demonstração: %s', (raw) => {
  localStorage.setItem(KEY, raw);
  const db = loadDatabase();
  expect([db.Cargas, db.Vendas, db.Clientes, db.Motoristas]).toEqual([[], [], [], []]);
  expect(localStorage.getItem(COPY)).toBe(raw);
  expect(getDatabaseLoadIssue()).toMatch(/ilegíveis/);
});

it('banco ilegível cancela a restauração pendente, que apagaria a nuvem com o estado vazio', () => {
  markPendingFirestoreRestore();
  localStorage.setItem(KEY, ILEGIVEL);
  loadDatabase();
  expect(hasPendingFirestoreRestore()).toBe(false);
});

it('banco sumido com cópia automática guardada volta da cópia, com o mesmo aviso', () => {
  createAutoBackup(regressionDatabase(), { force: true });
  markPendingFirestoreRestore();
  expect(loadDatabase().Cargas.map((c) => c.id)).toEqual(['c1']);
  expect(getDatabaseLoadIssue()).toMatch(/recuperado o backup automático/);
  expect(localStorage.getItem(COPY)).toBeNull();
  expect(hasPendingFirestoreRestore()).toBe(false);
});

it('banco vazio só mantém a restauração pendente quando ela é apenas de configurações', () => {
  localStorage.setItem(KEY, '{}');
  markPendingFirestoreRestore({ collections: [], settingsFields: ['customLogo'] });
  loadDatabase();
  expect(hasPendingFirestoreRestore()).toBe(true);
  markPendingFirestoreRestore({ collections: ['cargas'], settingsFields: [] });
  loadDatabase();
  expect(hasPendingFirestoreRestore()).toBe(false);
});

it('abertura normal não mostra aviso', () => {
  localStorage.setItem(KEY, JSON.stringify(regressionDatabase()));
  loadDatabase();
  expect(getDatabaseLoadIssue()).toBeNull();
});

it('falha ao salvar no computador avisa o usuário, e o aviso some quando volta a salvar', () => {
  localStorage.setItem(KEY, JSON.stringify(regressionDatabase()));
  const { result } = renderHook(useKlabinDatabase);
  expect(result.current.storageIssue).toBeNull();
  const original = Storage.prototype.setItem;
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key === KEY) throw new DOMException('cheio', 'QuotaExceededError');
    original.call(this, key, value);
  });
  act(() => { result.current.mutateDatabase((prev) => ({ ...prev, Cargas: [] })); });
  expect(result.current.storageIssue).toMatch(/Não foi possível salvar/);
  expect(result.current.canDismissStorageIssue).toBe(false);
  full.mockRestore();
  act(() => { result.current.mutateDatabase((prev) => ({ ...prev, Vendas: [] })); });
  expect(result.current.storageIssue).toBeNull();
});

it('o aviso aparece na tela principal', () => {
  localStorage.setItem(KEY, ILEGIVEL);
  render(<App />);
  expect(screen.getByRole('alert').textContent).toMatch(/ilegíveis/);
  act(() => screen.getByRole('button', { name: 'Entendi' }).click());
  expect(screen.queryByRole('alert')).toBeNull();
});

it('logo: aceita imagem pequena e recusa a que não caberia na sincronização', () => {
  expect(checkLogoFile({ type: 'image/png', size: 200 * 1024 })).toBeNull();
  expect(checkLogoFile({ type: 'image/png', size: 251 * 1024 })).toMatch(/250 KB/);
  expect(checkLogoFile({ type: 'image/gif', size: 1000 })).toMatch(/Formato inválido/);
});
