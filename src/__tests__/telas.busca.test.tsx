import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TableCargas } from '../components/TableCargas';
import { getFreightGroupsByDriver } from '../utils/freightUtils';

afterEach(cleanup);

const motoristas = [
  { id: 'm1', name: 'José', licensePlate: 'ABC-1234', status: 'ACTIVE' },
  { id: 'm2', name: 'Ana', licensePlate: 'XYZ9K88', status: 'ACTIVE' },
] as any[];
const base = { product: 'Pinus', quantityTons: 10, valuePerTon: 100, freightPayable: 'YES', freightCost: 150, freightStatus: 'PENDING' };
const cargas = [
  { ...base, id: 'a', date: '2026-12-10', totalValue: 28400, driverId: 'm1', invoiceNumber: 'NF-900022' },
  { ...base, id: 'b', date: '2026-11-05', totalValue: 1300, driverId: 'm2', licensePlate: 'OLD-5D55', invoiceNumber: '4471' },
] as any[];

describe('Busca de cargas por placa e valor', () => {
  const found = (searchTerm: string) => {
    cleanup();
    render(<TableCargas records={cargas} motoristas={motoristas} searchTerm={searchTerm} onDelete={vi.fn()} onAdd={vi.fn()} onUpdateRecord={vi.fn()} />);
    return [...document.querySelectorAll('tbody tr')].map((tr) => tr.textContent!.slice(0, 10));
  };

  it.each([
    ['abc1234', '10/12/2026'],
    ['abc-1234', '10/12/2026'],
    ['xyz-9k88', '05/11/2026'],
    ['xyz9k88', '05/11/2026'],
    ['old5d55', '05/11/2026'],
    ['28.400,00', '10/12/2026'],
    ['28400', '10/12/2026'],
    ['R$ 1.300', '05/11/2026'],
  ])('"%s" encontra só a carga de %s', (term, date) => {
    expect(found(term)).toEqual([date]);
  });

  it('mostra a nota fiscal sob o produto só quando houver', () => {
    render(<TableCargas records={[...cargas, { ...cargas[0], id: 'c', invoiceNumber: undefined }]} searchTerm="" onDelete={vi.fn()} onAdd={vi.fn()} onUpdateRecord={vi.fn()} />);
    const product = [...document.querySelectorAll('tbody tr')].map((tr) => tr.children[2].textContent);
    expect(product).toEqual(['PinusNF-900022', 'Pinus', 'PinusNF 4471']);
  });
});

describe('Busca em Gestão de Motoristas', () => {
  const found = (term: string) => getFreightGroupsByDriver({ Cargas: cargas, Motoristas: motoristas }, term, 'PENDING').map((g) => g.motoristaObj?.name);

  it.each([
    ['10/12', 'José'],
    ['2026-11-05', 'Ana'],
    ['900022', 'José'],
    ['4471', 'Ana'],
    ['abc1234', 'José'],
    ['XYZ-9K88', 'Ana'],
  ])('"%s" acha só a conta de %s', (term, name) => {
    expect(found(term)).toEqual([name]);
  });

  it('a conta achada vem inteira, com todos os fretes e o total', () => {
    const [group] = getFreightGroupsByDriver({ Cargas: [cargas[0], { ...cargas[0], id: 'c', date: '2026-10-01' }], Motoristas: motoristas }, '10/12', 'PENDING');
    expect(group.records).toHaveLength(2);
    expect(group.pendingFreightCost).toBe(300);
  });
});
