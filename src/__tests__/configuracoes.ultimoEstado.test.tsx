import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';

const cloud = vi.hoisted(() => ({ settings: vi.fn() }));
vi.mock('../utils/firebaseSync', () => ({
  subscribeToFirestore: () => () => {},
  checkAndSeedFirestoreIfEmpty: vi.fn().mockResolvedValue(false),
  flushPendingFirestoreUpserts: vi.fn().mockResolvedValue(undefined),
  upsertFirestoreRecord: vi.fn(), deleteFirestoreRecord: vi.fn(),
  syncFirestoreSettings: cloud.settings, restoreFirestoreAuthoritatively: vi.fn().mockResolvedValue({ success: true }),
  isFirebaseConfigured: () => true,
  getFirebaseSyncState: () => ({ isConfigured: false, status: 'NOT_CONFIGURED', lastSuccessfulSyncAt: null }),
  testFirebaseConnection: vi.fn().mockResolvedValue({ success: false, message: 'Sem conexão de teste' }),
}));
vi.mock('../utils/googleAuth', () => ({ getCurrentGoogleUser: () => null, onFirebaseUser: () => () => {}, initAuth: () => () => {}, googleSignIn: vi.fn(), googleSignOut: vi.fn(), getAccessToken: async () => null }));
vi.mock('@/assets/icon.png', () => ({ default: '/test-icon.png' }));
// Guarda as funções recebidas do App para chamá-las duas vezes dentro da mesma renderização.
const received = vi.hoisted(() => ({ props: null as any }));
vi.mock('../components/ConfiguracoesAjustes', async (importOriginal) => {
  const original = await importOriginal<typeof import('../components/ConfiguracoesAjustes')>();
  return { ...original, ConfiguracoesAjustes: (props: any) => { received.props = props; return <original.ConfiguracoesAjustes {...props} />; } };
});
import App from '../App';
import { useSettingsController } from '../components/settings/useSettingsController';

const stored = () => JSON.parse(localStorage.getItem('klabin_base_app_database_v1')!).appSettings;
const openSettings = () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /Configurações e Ajustes/ }));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-09-06T12:00:00Z'));
  localStorage.clear();
  localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(regressionDatabase()));
  vi.clearAllMocks();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('App: configurações partem sempre do estado mais recente', () => {
  it('dois meses trancados em seguida chegam juntos ao banco e à nuvem', () => {
    openSettings();
    const { onToggleLockMonth } = received.props;
    act(() => { onToggleLockMonth('2026-07'); onToggleLockMonth('2026-08'); });
    expect(stored().cycles.lockedMonths).toEqual(['2026-08', '2026-07']);
    expect(cloud.settings.mock.lastCall![0].appSettings.cycles.lockedMonths).toEqual(['2026-08', '2026-07']);
  });

  it('salvar outra configuração não manda a lista de meses, nem perde campo apagado', () => {
    openSettings();
    const { onToggleLockMonth, onUpdateAppSettings } = received.props;
    act(() => {
      onToggleLockMonth('2026-08');
      onUpdateAppSettings({ company: { name: 'Empresa', city: undefined, state: 'PR' } });
    });
    const sent = cloud.settings.mock.lastCall![0].appSettings;
    // Outro computador pode ter trancado um mês que ainda não chegou aqui.
    expect(Object.keys(sent).sort()).toEqual(['company', 'companyName']);
    expect(sent.company).toMatchObject({ name: 'Empresa', city: null, state: 'PR' });
    expect(stored().cycles.lockedMonths).toEqual(['2026-08']);
  });
});

describe('Configurações > Fretes: tarifa inválida', () => {
  it.each(['0', 'abc', '-3', ' '])('"%s" mostra erro e não salva R$ 15', (value) => {
    localStorage.setItem('klabin_base_app_database_v1', JSON.stringify({ ...regressionDatabase(), appSettings: { ...regressionDatabase().appSettings, freightRatePerTon: 22 } }));
    openSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Fretes' }));
    const field = screen.getByPlaceholderText('15,00') as HTMLInputElement;
    fireEvent.change(field, { target: { value } });
    fireEvent.submit(field.closest('form')!);
    expect(screen.getByRole('alert').textContent).toMatch(/maior que zero/);
    expect(screen.queryByText('Preferências de fretes salvas.')).toBeNull();
    expect(cloud.settings).not.toHaveBeenCalled();
    expect(stored().freightRatePerTon).toBe(22);
    // A tarifa atual continua sendo a que está gravada.
    expect(document.querySelector('.setting-value')!.textContent).toContain('22,00');

    fireEvent.change(field, { target: { value: '18,50' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.submit(field.closest('form')!);
    expect(stored().freightRatePerTon).toBe(18.5);
  });
});

describe('Configurações > Ciclos: anos disponíveis', () => {
  const years = (patch: object, lockedMonths: string[] = []) =>
    renderHook(() => useSettingsController({
      klabinBalance: 0,
      database: { ...regressionDatabase(), ...patch } as any,
      appSettings: { ...regressionDatabase().appSettings!, cycles: { lockedMonths } },
      onUpdateAppSettings: vi.fn(),
      onUpdateCustomLogo: vi.fn(),
    })).result.current.availableYears;

  it('vai do primeiro ano com registro até o ano seguinte ao atual', () => {
    expect(years({})).toEqual(['2026', '2027']);
    expect(years({ Vendas: [{ ...regressionDatabase().Vendas![0], date: '2023-05-10' }] })).toEqual(['2023', '2024', '2025', '2026', '2027']);
    expect(years({ MaoDeObra_Tickets: [{ id: 't1', date: '2025-01-10' }] })).toEqual(['2025', '2026', '2027']);
  });

  it('inclui anos já trancados e ignora ano digitado errado', () => {
    expect(years({}, ['2022-03', '2031-01'])).toEqual(['2022', '2026', '2027', '2031']);
    expect(years({ Depositos_Klabin: [{ id: 'd1', date: '0026-08-21', value: 1 }] })).toEqual(['2026', '2027']);
  });
});

it('lançamento com a data fixa de 2000 não enche a lista de anos dos ciclos', () => {
  const db: any = regressionDatabase();
  delete db.Depositos_Klabin[0].date;
  localStorage.setItem('klabin_base_app_database_v1', JSON.stringify(db));
  openSettings();
  const { result } = renderHook(() => useSettingsController(received.props));
  expect(result.current.availableYears).toEqual(['2026', '2027']);
});
