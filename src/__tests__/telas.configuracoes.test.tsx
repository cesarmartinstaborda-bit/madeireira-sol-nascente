import { cleanup, fireEvent, render, renderHook, screen, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cloud = vi.hoisted(() => ({ upsert: vi.fn() }));
vi.mock('../utils/firebaseSync', () => ({
  upsertFirestoreRecord: cloud.upsert,
  deleteFirestoreRecord: vi.fn(),
  syncFirestoreSettings: vi.fn(),
  isFirebaseConfigured: () => false,
  getFirebaseSyncState: () => ({ isConfigured: false, status: 'NOT_CONFIGURED', lastSuccessfulSyncAt: null }),
}));
vi.mock('../utils/googleAuth', () => ({ getCurrentGoogleUser: () => null, onFirebaseUser: () => () => {}, initAuth: () => () => {} }));
vi.mock('@/assets/icon.png', () => ({ default: '/test-icon.png' }));

import { ConfiguracoesAjustes } from '../components/ConfiguracoesAjustes';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';
import { useMotoristaHandlers } from '../hooks/useMotoristaHandlers';
import { useProdutoHandlers } from '../hooks/useProdutoHandlers';
import { isValidCNPJ } from '../utils/formatters';
import { computeTicketPricing } from '../utils/maoDeObra';
import { regressionDatabase } from './fixtures/regressionDatabase';

const alertMock = vi.fn();
beforeEach(() => { vi.stubGlobal('alert', alertMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const save = vi.fn();
const show = (cnpj?: string) => render(
  <TopBarProvider>
    <header><TopBarTarget side="start" /><TopBarTarget side="end" /></header>
    <ConfiguracoesAjustes
      appSettings={{ freightRatePerTon: 15, company: { name: 'Sol Nascente', cnpj, city: 'Telêmaco Borba', state: 'PR' } }}
      klabinBalance={0} onUpdateAppSettings={save} onUpdateCustomLogo={vi.fn()}
    />
  </TopBarProvider>
);
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.submit(document.querySelector('form')!);

describe('CNPJ da empresa', () => {
  it('confere tamanho e dígitos verificadores', () => {
    expect(isValidCNPJ('11.222.333/0001-81')).toBe(true);
    expect(isValidCNPJ('11444777000161')).toBe(true);
    for (const cnpj of ['', '11.222.333/0001', '11.222.333/0001-82', '11.222.333/0001-91', '00.000.000/0000-00', '11.111.111/1111-11']) {
      expect(isValidCNPJ(cnpj)).toBe(false);
    }
  });

  it.each([['11.222.333/0001', /14 números/], ['11.222.333/0001-82', /dígitos/]])('recusa %s sem salvar nada e diz o motivo', (cnpj, reason) => {
    show('11.222.333/0001-81');
    type(/^CNPJ/, cnpj);
    submit();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(reason);
    type(/^CNPJ/, '11.444.777/0001-61');
    expect(screen.queryByRole('alert')).toBeNull();
    submit();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ company: expect.objectContaining({ cnpj: '11.444.777/0001-61' }) }));
  });

  it('aceita vazio', () => {
    show('11.222.333/0001-81');
    type(/^CNPJ/, '');
    submit();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ company: expect.objectContaining({ cnpj: undefined }) }));
  });

  it('CNPJ antigo inválido e não alterado não impede salvar os outros campos', () => {
    show('12345');
    type(/^Cidade/, 'Curitiba');
    submit();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ company: expect.objectContaining({ city: 'Curitiba' }) }));
  });
});

describe('Tarifa de frete', () => {
  it('com três casas decimais diz o motivo certo', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Fretes' }));
    type(/Valor padrão do frete/, '15,555');
    submit();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/duas casas/);
    type(/Valor padrão do frete/, '0');
    submit();
    expect(screen.getByRole('alert').textContent).toMatch(/maior que zero/);
  });

  it('com ponto no lugar da vírgula não salva quinze mil reais por tonelada', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Fretes' }));
    type(/Valor padrão do frete/, '15.555');
    submit();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/15\.555,00 por tonelada/);
  });
});

describe('Cadastro repetido e Tora', () => {
  it('produto e placa repetidos são recusados por alerta, como cliente repetido', () => {
    const showToast = vi.fn();
    const params = { database: regressionDatabase(), mutateDatabase: vi.fn(), showToast };
    const { result } = renderHook(() => ({ ...useProdutoHandlers(params), ...useMotoristaHandlers(params) }));
    act(() => { expect(result.current.handleAddProduto({ name: 'pinus teste', referencePrice: 10 })).toBe(false); });
    expect(alertMock).toHaveBeenLastCalledWith(expect.stringContaining('já está cadastrado'));
    act(() => { expect(result.current.handleAddMotorista({ id: 'novo', name: 'Outro', licensePlate: 'abc1234' })).toBe(false); });
    expect(alertMock).toHaveBeenLastCalledWith(expect.stringContaining('já está cadastrada'));
    expect(showToast).not.toHaveBeenCalled();
    expect(cloud.upsert).not.toHaveBeenCalled();
  });

  it('sem produto Tora, a mensagem aponta o cadastro da Mão de Obra', () => {
    expect(computeTicketPricing({ date: '2026-12-01', isTora: true }).error).toMatch(/Mão de Obra → Cadastro/);
  });
});
