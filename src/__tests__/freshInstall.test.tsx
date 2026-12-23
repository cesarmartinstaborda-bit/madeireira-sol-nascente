import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ getDocs: vi.fn(), setDoc: vi.fn(), deleteDoc: vi.fn(), writeBatch: vi.fn() }));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [], getApp: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}), collection: (_db: any, name: string) => name, doc: (_db: any, col: string, id: string) => `${col}/${id}`,
  getDoc: vi.fn(), getDocs: sdk.getDocs, getDocsFromServer: sdk.getDocs, setDoc: sdk.setDoc, deleteDoc: sdk.deleteDoc,
  onSnapshot: () => () => {}, writeBatch: sdk.writeBatch,
}));
vi.mock('../utils/googleAuth', () => ({ getCurrentGoogleUser: () => null, onFirebaseUser: () => () => {}, initAuth: () => () => {} }));
vi.mock('@/assets/icon.png', () => ({ default: '/test-icon.png' }));

import App from '../App';
import { initialKlabinData } from '../data/initialData';
import { hasPendingFirestoreRestore, markPendingFirestoreRestore } from '../utils/firestorePendingOps';
import { checkAndSeedFirestoreIfEmpty, isDemoDatabase } from '../utils/firebaseSync';
import { getDatabaseLoadIssue, loadDatabase, sanitizeDatabase } from '../utils/storage';

const KEY = 'klabin_base_app_database_v1';
// Busca direta no DOM: getByRole calcula a acessibilidade da página inteira a cada clique e aqui são dezenas.
const press = (scope: ParentNode, name: RegExp | string) => {
  const button = [...scope.querySelectorAll('button')].find((b) => {
    const label = (b.textContent || '').trim();
    return typeof name === 'string' ? label === name : name.test(label);
  });
  expect(button, String(name)).toBeTruthy();
  fireEvent.click(button!);
};
const click = (name: RegExp | string) => press(document, name);
const navigate = (name: RegExp) => press(document.querySelector('aside')!, name);
/** A tela mostra o texto esperado e nada quebrado nem dado de exemplo. */
const check = (expected: RegExp) => {
  const text = document.body.textContent || '';
  expect(text).toMatch(expected);
  expect(text).not.toMatch(/NaN|undefined|null|Infinity|Invalid|Movelaria|Compensados|João Silva|Torora/);
  for (const el of document.querySelectorAll('input')) expect(el.value).not.toMatch(/NaN|undefined/);
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  sdk.getDocs.mockResolvedValue({ empty: true, docs: [] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('instalação nova abre sem nenhum lançamento ou cadastro, com as configurações padrão', () => {
  const db = loadDatabase();
  for (const key of ['Cargas', 'Depositos_Klabin', 'Clientes', 'Vendas', 'Produtos', 'Motoristas', 'MaoDeObra_Tickets'] as const) {
    expect(db[key], key).toEqual([]);
  }
  expect(db.appSettings).toMatchObject({
    freightRatePerTon: 15,
    company: { name: 'Madeireira Sol Nascente' },
    klabin: { defaultDeductFromBalance: true },
    cycles: { lockedMonths: [] },
  });
  expect(getDatabaseLoadIssue()).toBeNull();
  expect(JSON.parse(localStorage.getItem(KEY)!).Cargas).toEqual([]);
});

it('instalação antiga que só tem os dados de exemplo abre igual e continua reconhecida como demonstração', async () => {
  const antiga = sanitizeDatabase(initialKlabinData);
  localStorage.setItem(KEY, JSON.stringify(antiga));
  const db = loadDatabase();
  expect(db.Cargas.map((c) => c.id)).toEqual(['crg-101', 'crg-102']);
  expect(isDemoDatabase(db)).toBe(true);
  expect(await checkAndSeedFirestoreIfEmpty(db)).toBe(false);
  expect(sdk.setDoc).not.toHaveBeenCalled();
});

it('banco local vazio nunca grava nem apaga na nuvem, vazia ou com dados', async () => {
  const db = loadDatabase();
  expect(isDemoDatabase(db)).toBe(true);
  expect(await checkAndSeedFirestoreIfEmpty(db)).toBe(false);
  sdk.getDocs.mockResolvedValue({ empty: false, docs: [{ id: 'real' }] });
  expect(await checkAndSeedFirestoreIfEmpty(db)).toBe(false);
  expect(sdk.setDoc).not.toHaveBeenCalled();
  expect(sdk.deleteDoc).not.toHaveBeenCalled();
  expect(sdk.writeBatch).not.toHaveBeenCalled();
});

it('sem banco local, uma restauração pendente esquecida não pode levar o banco vazio para a nuvem', () => {
  markPendingFirestoreRestore();
  loadDatabase();
  expect(hasPendingFirestoreRestore()).toBe(false);
});

it('Painel, Klabin e Histórico vazios abrem sem erro, NaN ou dado de exemplo', () => {
  const errors = vi.spyOn(console, 'error');
  render(<App />);
  check(/Nenhuma movimentação cadastrada/);
  click('Demonstrativo de caixa'); check(/Demonstrativo consolidado/);
  click('Volumes por madeira'); check(/Nenhuma carga cadastrada/);
  navigate(/^Klabin/); check(/Nenhuma carga encontrada\./);
  click('Adicionar Carga'); check(/Cadastre um produto no Catálogo de Produtos/); click('Cancelar');
  click(/^Depósitos \(0\)/); check(/Nenhum depósito cadastrado/);
  navigate(/^Histórico/); check(/Nenhuma competência encerrada/);
  expect(errors).not.toHaveBeenCalled();
});

it('Mão de Obra, Vendas, Motoristas e Configurações vazios abrem sem erro, NaN ou dado de exemplo', () => {
  const errors = vi.spyOn(console, 'error');
  render(<App />);
  navigate(/^Mão de Obra/); check(/A receber/);
  click('Novo lançamento'); check(/Novo lançamento/); click('Cancelar');
  click(/^Quitados \(0\)/); check(/Nenhum lançamento quitado/);
  click('Cadastro'); check(/Produto Tora/);
  navigate(/^Clientes & Produtos/); check(/Nenhuma venda pendente/);
  click('Nova Venda'); check(/Nova Venda/i); click('Cancelar');
  click(/^Quitadas \(0\)/); check(/Nenhuma venda quitada/);
  click(/^Clientes \(0\)/); check(/Nenhum cliente cadastrado/);
  click(/^Produtos \(0\)/); check(/Nenhum produto cadastrado/);
  navigate(/^Gestão de Motoristas/); check(/Total de fretes/);
  click(/^Quitados \(0\)/); check(/Nenhum frete quitado/);
  click(/^Motoristas \(0\)/); check(/Nenhum motorista cadastrado/);
  navigate(/^Configurações e Ajustes/); check(/Identidade visual da empresa/);
  expect(errors).not.toHaveBeenCalled();
});
