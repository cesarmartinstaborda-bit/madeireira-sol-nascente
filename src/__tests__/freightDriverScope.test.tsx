import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { TableMotoristas } from '../components/TableMotoristas';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';
import { useFreightHandlers } from '../hooks/useFreightHandlers';
import { findMatchedDriver, getFreightGroupsByDriver } from '../utils/freightUtils';
import { sanitizeDatabase } from '../utils/storage';

const firebase = vi.hoisted(() => ({ upsert: vi.fn() }));
vi.mock('../utils/firebaseSync', () => ({ upsertFirestoreRecord: firebase.upsert }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const jose = { id: 'm1', name: 'José', licensePlate: 'AAA-1111', status: 'ACTIVE' };
const joseCarlos = { id: 'm2', name: 'José Carlos', licensePlate: 'BBB-2222', status: 'ACTIVE' };
const joseHomonimo = { id: 'm3', name: 'José', licensePlate: 'CCC-3333', status: 'ACTIVE' };

const carga = (id: string, extra: Record<string, unknown> = {}) => ({
  id, date: '2026-08-10', product: 'Pinus', quantityTons: 10, valuePerTon: 100, totalValue: 1000,
  freightPayable: true, freightCost: 100, freightStatus: 'PENDING', ...extra,
});
const venda = (id: string, extra: Record<string, unknown> = {}) => ({
  id, date: '2026-08-11', clientId: 'c1', clientName: 'Cliente', product: 'Pinus', quantity: 5, status: 'PENDING',
  freightPayable: 'YES', freightCost: 50, freightStatus: 'PENDING', ...extra,
});
const pago = { freightStatus: 'PAID', freightPaidAt: '2026-08-20T12:00:00.000Z', transactionKey: 'pix-1' };

const banco = (parts: Record<string, unknown>) => ({
  Motoristas: [jose, joseCarlos], Cargas: [], Vendas: [], Depositos_Klabin: [], Produtos: [], Clientes: [], Frete: [], ...parts,
} as any);

function handlers(initial: any, isDateLocked: (date?: string) => boolean = () => false) {
  const state = { db: initial };
  const showToast = vi.fn();
  const { result } = renderHook(() => useFreightHandlers({
    database: initial,
    mutateDatabase: (updater) => (state.db = updater(state.db)),
    showToast,
    isDateLocked,
  }));
  const comStatus = (status: string) => [...state.db.Cargas, ...state.db.Vendas]
    .filter((r: any) => r.freightStatus === status).map((r: any) => r.id);
  return { result, state, showToast, comStatus };
}

describe('quitar e reverter por motorista atingem só o grupo da tela', () => {
  it('José não quita os fretes de José Carlos, com ou sem id no registro', () => {
    const h = handlers(banco({
      Cargas: [carga('c1', { driverId: 'm1' }), carga('c2', { driverId: 'm2', driverPlate: 'José Carlos / BBB-2222' })],
      Vendas: [venda('v1', { driverPlate: 'José Carlos / BBB-2222' })],
    }));
    act(() => h.result.current.handlePayFreightForDriver('m1'));
    expect(h.comStatus('PAID')).toEqual(['c1']);
    expect(firebase.upsert).toHaveBeenCalledTimes(1);
  });

  it('José não reverte os fretes de José Carlos', () => {
    const h = handlers(banco({
      Cargas: [carga('c1', { driverId: 'm1', ...pago }), carga('c2', { driverId: 'm2', driverPlate: 'José Carlos / BBB-2222', ...pago })],
    }));
    act(() => h.result.current.handleRevertFreightForDriver('m1'));
    expect(h.comStatus('PAID')).toEqual(['c2']);
  });

  it('quita a venda com apelido no texto e a placa do José', () => {
    const h = handlers(banco({ Vendas: [venda('v1', { driverPlate: 'Zé da carreta', licensePlate: 'AAA-1111' })] }));
    act(() => h.result.current.handlePayFreightForDriver('m1'));
    expect(h.comStatus('PAID')).toEqual(['v1']);
  });

  it('homônimos com placas diferentes não se misturam', () => {
    const h = handlers(banco({
      Motoristas: [jose, joseHomonimo],
      Cargas: [carga('c1', { driverPlate: 'José / AAA-1111' }), carga('c2', { driverPlate: 'José / CCC-3333' }), carga('c3', { driverPlate: 'José' })],
    }));
    act(() => h.result.current.handlePayFreightForDriver('m3'));
    expect(h.comStatus('PAID')).toEqual(['c2']);
  });

  it.each(['m-apagado', 'QRS-3344'])('motorista excluído: o identificador %s quita todas as linhas do bloco', (identificador) => {
    const h = handlers(banco({
      Cargas: [
        carga('c1', { driverId: 'm-apagado', driverPlate: 'QRS-3344' }),
        carga('c2', { driverId: 'm-apagado', driverPlate: 'Zeca' }),
        carga('c3', { driverPlate: 'QRS-33445' }),
      ],
      Vendas: [venda('v1', { driverPlate: 'QRS-3344' })],
    }));
    act(() => h.result.current.handlePayFreightForDriver(identificador));
    expect(h.comStatus('PAID')).toEqual(['c1', 'c2', 'v1']);
  });

  it('todo grupo da tela é quitado por inteiro e sozinho', () => {
    const db = banco({
      Motoristas: [jose, joseCarlos, joseHomonimo],
      Cargas: [
        carga('c1', { driverId: 'm1' }), carga('c2', { driverPlate: 'José Carlos / BBB-2222' }), carga('c3', { driverPlate: 'José' }),
        carga('c4', { driverId: 'x', driverPlate: 'José' }), carga('c5'), carga('c6', { driverPlate: 'José - CCC-3333' }),
      ],
      Vendas: [venda('v1', { driverPlate: 'aaa-1111' }), venda('v2', { driverPlate: 'Fulano' }), venda('v3', { driverId: 'm2', status: 'CANCELLED' })],
    });
    for (const group of getFreightGroupsByDriver(db, undefined, 'PENDING')) {
      const h = handlers(db);
      act(() => h.result.current.handlePayFreightForDriver(group.motoristaObj?.id || group.driverKey));
      expect(h.comStatus('PAID').sort()).toEqual(group.records.map((r) => r.id).sort());
    }
  });

  it('venda sem freightPayable não vira frete pago', () => {
    const h = handlers(banco({ Vendas: [venda('v1', { driverId: 'm1' }), venda('v2', { driverId: 'm1', freightPayable: undefined })] }));
    act(() => h.result.current.handlePayFreightForDriver('m1'));
    expect(h.comStatus('PAID')).toEqual(['v1']);
  });

  it('reverter por motorista limpa a chave da transação e respeita o mês trancado', () => {
    const h = handlers(banco({
      Cargas: [carga('c1', { driverId: 'm1', ...pago }), carga('c2', { driverId: 'm1', date: '2026-07-01', ...pago })],
      Vendas: [venda('v1', { driverId: 'm1', ...pago })],
    }), (date) => date?.startsWith('2026-07') === true);
    act(() => h.result.current.handleRevertFreightForDriver('m1'));
    const limpo = { freightStatus: 'PENDING', freightPaidAt: undefined, transactionKey: undefined };
    expect(h.state.db.Cargas[0]).toMatchObject(limpo);
    expect(h.state.db.Vendas[0]).toMatchObject(limpo);
    expect(h.state.db.Cargas[1]).toMatchObject(pago);
  });
});

describe('vínculo do motorista por placa e nome', () => {
  const vincular = (record: Record<string, unknown>, motoristas: unknown[] = [jose, joseCarlos]) =>
    sanitizeDatabase({ Motoristas: motoristas, Cargas: [carga('c1', record)] }).Cargas[0].driverId;

  it.each([
    ['placa igual', { licensePlate: 'aaa-1111' }, 'm1'],
    ['só a placa no texto', { driverPlate: 'BBB-2222' }, 'm2'],
    ['Nome / Placa', { driverPlate: 'José Carlos / BBB-2222' }, 'm2'],
    ['Nome - Placa antigo', { driverPlate: 'josé carlos - bbb-2222' }, 'm2'],
    ['nome completo único', { driverPlate: 'José Carlos' }, 'm2'],
    ['id já gravado', { driverId: 'm2', driverPlate: 'José / AAA-1111' }, 'm2'],
    ['placa de outro motorista', { driverPlate: 'José / BBB-2222' }, undefined],
    ['placa de ninguém', { driverPlate: 'José / ZZZ-9999' }, undefined],
    ['nome contido', { driverPlate: 'José Carlos Souza' }, undefined],
    ['sem motorista', {}, undefined],
  ])('sanitizeDatabase: %s', (_caso, record, esperado) => {
    expect(vincular(record)).toBe(esperado);
  });

  it('José Carlos sem cadastro não recebe o id do José', () => {
    expect(vincular({ driverPlate: 'José Carlos / BBB-2222' }, [jose])).toBeUndefined();
  });

  it('nome de homônimos não vincula a nenhum deles', () => {
    expect(vincular({ driverPlate: 'José' }, [jose, joseHomonimo])).toBeUndefined();
    expect(vincular({ driverPlate: 'José / AAA-1111' }, [jose, joseHomonimo])).toBe('m1');
    expect(findMatchedDriver([jose, joseHomonimo] as any, { driverPlate: 'José' })).toBeUndefined();
  });

  it('caminhão de dois motoristas: decide o nome escrito, e sem nome não vincula', () => {
    const socio = { id: 'm4', name: 'Pedro', licensePlate: 'AAA-1111' };
    expect(vincular({ driverPlate: 'Pedro / AAA-1111' }, [jose, socio])).toBe('m4');
    expect(vincular({ licensePlate: 'AAA-1111', driverPlate: 'Pedro' }, [jose, socio])).toBe('m4');
    expect(vincular({ licensePlate: 'AAA-1111' }, [jose, socio])).toBeUndefined();
    expect(vincular({ driverPlate: 'AAA-1111' }, [jose, socio])).toBeUndefined();
  });

  it('placa vazia nunca casa', () => {
    const semPlaca = { id: 'm9', name: 'Ana', licensePlate: '' };
    expect(vincular({ driverPlate: 'Bia / DDD-4444' }, [semPlaca])).toBeUndefined();
    expect(findMatchedDriver([semPlaca] as any, { driverPlate: 'Bia / DDD-4444', licensePlate: ' ' })).toBeUndefined();
    expect(vincular({ driverPlate: 'Ana /' }, [semPlaca])).toBe('m9');
  });

  it('"SEM PLACA" não liga o frete de um avulso ao motorista cadastrado sem placa', () => {
    const semPlaca = { id: 'm9', name: 'Ana', licensePlate: 'SEM PLACA' };
    expect(vincular({ driverPlate: 'Bia / SEM PLACA', licensePlate: 'SEM PLACA' }, [semPlaca])).toBeUndefined();
    expect(vincular({ driverPlate: 'Ana / SEM PLACA', licensePlate: 'SEM PLACA' }, [semPlaca])).toBe('m9');
  });

  it('placa contida em outra não casa; placa inteira no meio do texto casa', () => {
    const curta = { id: 'm8', name: 'Rui', licensePlate: 'BB-2222' };
    expect(findMatchedDriver([curta] as any, { driverPlate: 'Outro / BBB-2222' })).toBeUndefined();
    expect(findMatchedDriver([curta, joseCarlos] as any, { driverPlate: 'Zeca (BBB-2222)' })?.id).toBe('m2');
    expect(findMatchedDriver([jose, joseCarlos] as any, { driverPlate: 'José / BBB-2222' })).toBeUndefined();
    expect(findMatchedDriver([jose, joseCarlos] as any, { driverPlate: 'José Carlos da Silva / BBB-2222' })?.id).toBe('m2');
  });
});

describe('Gestão de Motoristas: confirmação e busca', () => {
  const tela = (props: Record<string, unknown>) => {
    const chamadas = { onPayFreight: vi.fn(), onRevertFreight: vi.fn(), onToggleSingleFreight: vi.fn() };
    const noop = vi.fn();
    render(
      <TopBarProvider>
        <TopBarTarget side="start" />
        <TopBarTarget side="end" />
        <TableMotoristas
          {...({ cargas: [], vendas: [], motoristas: [jose, joseCarlos], freightRatePerTon: 15, searchTerm: '', lockedMonths: ['2026-07'], ...props } as any)}
          {...chamadas}
          onAddMotorista={noop} onUpdateMotorista={noop} onDeleteMotorista={noop}
        />
      </TopBarProvider>,
    );
    return chamadas;
  };
  const clicar = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const cargasDoJose = (extra = {}) => [
    carga('c1', { driverId: 'm1', ...extra }),
    carga('c2', { driverId: 'm1', freightCost: 30, ...extra }),
    carga('c3', { driverId: 'm1', date: '2026-07-01', freightCost: 700, ...extra }),
  ];

  it('quitar pede confirmação com nome, quantidade, valor e os trancados de fora', () => {
    const on = tela({ cargas: cargasDoJose() });
    clicar('Quitar Fretes Pendentes');
    expect(on.onPayFreight).not.toHaveBeenCalled();
    const texto = screen.getByRole('dialog').textContent!.replace(/\s/g, ' ');
    expect(texto).toContain('José / AAA-1111');
    expect(texto).toContain('2 fretes');
    expect(texto).toContain('R$ 130,00');
    expect(texto).toContain('1 frete de mês trancado fica de fora');
    clicar('Cancelar');
    expect(on.onPayFreight).not.toHaveBeenCalled();
    clicar('Quitar Fretes Pendentes');
    clicar('Quitar fretes');
    expect(on.onPayFreight).toHaveBeenCalledExactlyOnceWith('m1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reverter pede confirmação e avisa que as datas de pagamento se perdem', () => {
    const on = tela({ cargas: cargasDoJose(pago) });
    clicar(/^Quitados/);
    clicar('Reverter Quitação');
    expect(on.onRevertFreight).not.toHaveBeenCalled();
    const texto = screen.getByRole('dialog').textContent!.replace(/\s/g, ' ');
    expect(texto).toContain('2 fretes');
    expect(texto).toContain('R$ 130,00');
    expect(texto).toMatch(/datas de pagamento serão perdidas/);
    clicar('Reverter quitação');
    expect(on.onRevertFreight).toHaveBeenCalledExactlyOnceWith('m1');
  });

  it('com tudo em mês trancado não abre confirmação: a ação só avisa', () => {
    const on = tela({ cargas: [carga('c3', { driverId: 'm1', date: '2026-07-01' })] });
    clicar('Quitar Fretes Pendentes');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(on.onPayFreight).toHaveBeenCalledWith('m1');
  });

  it('marcar um frete como pago é direto; reverter um pago confirma', () => {
    const on = tela({ cargas: [carga('c1', { driverId: 'm1' })], vendas: [venda('v1', { driverId: 'm1', ...pago })] });
    clicar('Marcar como pago');
    expect(on.onToggleSingleFreight).toHaveBeenCalledExactlyOnceWith('CARGA', 'c1');
    clicar(/^Quitados/);
    clicar('Reverter para pendente');
    expect(on.onToggleSingleFreight).toHaveBeenCalledTimes(1);
    const dialogo = within(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog').textContent).toMatch(/data de pagamento será perdida/);
    fireEvent.click(dialogo.getByRole('button', { name: 'Reverter frete' }));
    expect(on.onToggleSingleFreight).toHaveBeenLastCalledWith('VENDA', 'v1');
  });

  it('busca motorista sem acento', () => {
    const db = banco({ Cargas: [carga('c1', { driverId: 'm1' }), carga('c2', { driverPlate: 'Mário' })] });
    expect(getFreightGroupsByDriver(db, 'jose')).toHaveLength(1);
    expect(getFreightGroupsByDriver(db, 'MARIO ')).toHaveLength(1);
    expect(getFreightGroupsByDriver(db, 'aaa-1')).toHaveLength(1);
  });
});
