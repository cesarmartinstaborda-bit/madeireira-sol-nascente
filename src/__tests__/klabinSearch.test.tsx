import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';

vi.mock('../utils/firebaseSync', () => ({
  upsertFirestoreRecord: vi.fn(),
  deleteFirestoreRecord: vi.fn(),
  syncFirestoreSettings: vi.fn(),
  isFirebaseConfigured: () => false,
  getFirebaseSyncState: () => ({ isConfigured: false, status: 'NOT_CONFIGURED', lastSuccessfulSyncAt: null }),
}));
vi.mock('../utils/googleAuth', () => ({ getCurrentGoogleUser: () => null, onFirebaseUser: () => () => {}, initAuth: () => () => {} }));
vi.mock('@/assets/icon.png', () => ({ default: '/test-icon.png' }));

import App from '../App';
import { TableCargas } from '../components/TableCargas';
import { TableDepositos } from '../components/TableDepositos';

afterEach(cleanup);

const rows = () => [...document.querySelectorAll('tbody tr')].map((tr) => tr.textContent || '');

describe('Busca de cargas', () => {
  const cargas = [
    { id: 'a', date: '2026-12-10', product: 'Pinus', quantityTons: 1, valuePerTon: 10, totalValue: 10, driverId: 'm1', driverPlate: 'Zé antigo', notes: 'Pátio' },
    { id: 'b', date: '2026-11-05', product: 'Eucalipto', quantityTons: 2, valuePerTon: 10, totalValue: 20, motoristaId: 'm2', licensePlate: 'QWE-9Z99', supplier: 'Outro' },
  ] as any[];
  const motoristas = [
    { id: 'm1', name: 'José Araújo', licensePlate: 'ABC-1D23', status: 'ACTIVE', createdAt: '' },
    { id: 'm2', name: 'Carlos', licensePlate: 'XYZ-0000', status: 'ACTIVE', createdAt: '' },
  ] as any[];
  const show = (searchTerm: string, records = cargas) => {
    cleanup();
    render(<TableCargas records={records} motoristas={motoristas} searchTerm={searchTerm} onDelete={vi.fn()} onAdd={vi.fn()} onUpdateRecord={vi.fn()} />);
  };

  it.each([
    ['10/12', 'Pinus'],
    ['2026-12-10', 'Pinus'],
    ['jose', 'Pinus'],
    ['araujo', 'Pinus'],
    ['abc-1d23', 'Pinus'],
    ['patio', 'Pinus'],
    ['klabin', 'Pinus'],
    ['qwe-9z99', 'Eucalipto'],
    ['carlos', 'Eucalipto'],
  ])('"%s" encontra só a carga de %s', (term, product) => {
    show(term);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain(product);
  });

  it('diferencia busca sem resultado de lista vazia', () => {
    show('inexistente');
    expect(rows()).toEqual(['Nenhuma carga encontrada para esta pesquisa.']);
    show('', []);
    expect(rows()).toEqual(['Nenhuma carga encontrada.']);
    show('   ');
    expect(rows()).toHaveLength(2);
  });
});

describe('Busca de depósitos', () => {
  const depositos = [
    { id: 'a', date: '2026-12-10', value: 25000.5, notes: 'Adiantamento José' },
    { id: 'b', date: '2026-11-05', value: 1300, notes: '' },
  ] as any[];
  const show = (searchTerm: string, records = depositos) => {
    cleanup();
    render(<TableDepositos records={records} searchTerm={searchTerm} onEdit={vi.fn()} onDelete={vi.fn()} onAdd={vi.fn()} />);
  };

  it.each([
    ['10/12', '10/12/2026'],
    ['jose', '10/12/2026'],
    ['25.000,50', '10/12/2026'],
    ['25000', '10/12/2026'],
    ['R$ 25.000', '10/12/2026'],
    ['1.300', '05/11/2026'],
  ])('"%s" encontra só o depósito de %s', (term, date) => {
    show(term);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain(date);
  });

  it('diferencia busca sem resultado de lista vazia', () => {
    show('inexistente');
    expect(rows()).toEqual(['Nenhum depósito encontrado para esta pesquisa.']);
    show('', []);
    expect(rows()).toEqual(['Nenhum depósito cadastrado.']);
  });
});

describe('Busca ao trocar de aba ou lançar', () => {
  const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
  const navigate = (name: RegExp) => fireEvent.click(within(document.querySelector('aside')!).getByRole('button', { name }));
  const field = () => screen.getByRole('searchbox') as HTMLInputElement;
  const search = (value: string) => fireEvent.change(field(), { target: { value } });

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(regressionDatabase()));
  });

  it('entre telas e entre Cargas e Depósitos a busca recomeça vazia', () => {
    render(<App />);
    navigate(/^Klabin/); search('inexistente');
    click(/^Cargas \(/); // aba já ativa: não apaga o que foi digitado
    expect(field().value).toBe('inexistente');
    click(/^Depósitos \(/);
    expect(field().value).toBe('');
    expect(rows()[0]).toContain('Depósito de teste');
    search('inexistente');
    navigate(/Gestão de Motoristas/);
    expect(field().value).toBe('');
  });

  it('a busca de Produtos não fica guardada enquanto o usuário está em Vendas', () => {
    render(<App />);
    navigate(/Clientes & Produtos/); click(/^Produtos \(/); search('inexistente');
    click(/^Vendas \(/);
    expect(field().value).toBe('');
    click(/^Produtos \(/);
    expect(field().value).toBe('');
    expect(rows()[0]).toContain('Pinus Teste');
  });

  it('a busca de fretes não volta filtrando depois do cadastro de motoristas, que não tem campo de busca', () => {
    render(<App />);
    navigate(/Gestão de Motoristas/); search('inexistente');
    click(/^Motoristas \(/);
    click('Pendentes');
    expect(field().value).toBe('');
  });

  it('carga nova aparece na lista mesmo com busca preenchida', () => {
    render(<App />);
    navigate(/^Klabin/); search('inexistente');
    click('Adicionar Carga');
    fireEvent.change(document.querySelector('input[type=number]')!, { target: { value: '40' } });
    fireEvent.submit(document.querySelector('form')!);
    expect(JSON.parse(localStorage.getItem('klabin_base_app_database_v1')!).Cargas).toHaveLength(2);
    expect(field().value).toBe('');
    expect(rows()).toHaveLength(2);
  });
});
