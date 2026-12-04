import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';

vi.mock('../utils/firebaseSync', () => ({
  getFirebaseSyncState: () => ({ isConfigured: false, status: 'NOT_CONFIGURED', lastSuccessfulSyncAt: null }),
  testFirebaseConnection: vi.fn().mockResolvedValue({ success: false, message: 'sem conexão' }),
  syncFirestoreSettings: vi.fn(),
}));

// A aba Google Drive fica escondida no app (src/config/hiddenFeatures.ts), mas o fluxo
// "Baixar e conferir" continua no código; aqui ela é mostrada para o teste alcançá-lo.
vi.mock('../config/hiddenFeatures', () => ({ GOOGLE_DRIVE_UI_VISIBLE: true, GOOGLE_DRIVE_PDF_AUTOUPLOAD: false }));

const auth = vi.hoisted(() => ({ listener: null as any }));
const drive = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock('../utils/googleAuth', () => ({
  getCurrentGoogleUser: () => null, initAuth: (listener: any) => { auth.listener = listener; return () => {}; },
  googleSignIn: vi.fn(), googleSignOut: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../utils/googleDrive', async (importOriginal) => ({
  ...(await importOriginal<any>()),
  listDriveFiles: async () => [{ id: 'b1', name: 'copia.json', mimeType: 'application/json', modifiedTime: '2026-08-20T12:00:00Z' }],
  downloadDriveFileText: drive.download,
}));

import { ConfiguracoesAjustes } from '../components/ConfiguracoesAjustes';
import { TopBarProvider, TopBarTarget } from '../components/shell/TopBar';
import { sanitizeDatabase } from '../utils/storage';
import type { KlabinDatabase } from '../types';

const ticket = { id: 't1', date: '2026-08-23', quantityTons: 2, pricePerTon: 50, status: 'PENDING', createdAt: '2026-08-23T12:00:00Z' };
const onRestoreBackup = vi.fn();

function currentDatabase(): KlabinDatabase {
  const db = regressionDatabase();
  db.MaoDeObra_Tickets = [ticket as any];
  return sanitizeDatabase(db);
}

function renderSettings(database: KlabinDatabase) {
  // As abas de Configurações vão para a faixa superior (TopBarSlot), que precisa do destino montado.
  render(
    <TopBarProvider>
      <TopBarTarget side="start" />
      <TopBarTarget side="end" />
      <ConfiguracoesAjustes
        database={database}
        appSettings={database.appSettings}
        klabinBalance={0}
        onUpdateAppSettings={vi.fn()}
        onUpdateCustomLogo={vi.fn()}
        onRestoreBackup={onRestoreBackup}
      />
    </TopBarProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Dados & backup' }));
}

function selectFile(content: string, name = 'backup.json') {
  const input = document.querySelector('input[type="file"][accept*="json"]') as HTMLInputElement;
  const file = new File([content], name, { type: 'application/json' });
  fireEvent.change(input, { target: { files: [file] } });
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  onRestoreBackup.mockResolvedValue({ status: 'success', message: 'Backup restaurado com sucesso.' });
});
afterEach(cleanup);

it('1. arquivo alheio é recusado com mensagem clara, sem botão de restaurar e sem alteração', async () => {
  const database = currentDatabase();
  const before = JSON.stringify(database);
  renderSettings(database);
  selectFile('{"teste":"rodada 3"}');
  expect(await screen.findByText(/nenhuma coleção/i)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Restaurar backup' })).toBeNull();
  expect(onRestoreBackup).not.toHaveBeenCalled();
  expect(JSON.stringify(database)).toBe(before);
  expect(localStorage.length).toBe(0);
});

it('2. arquivo malformado e arquivo acima do limite são recusados antes do diálogo', async () => {
  renderSettings(currentDatabase());
  selectFile('{"Cargas": [');
  expect(await screen.findByText(/JSON válido/)).toBeTruthy();

  const input = document.querySelector('input[type="file"][accept*="json"]') as HTMLInputElement;
  const big = new File(['{}'], 'grande.json', { type: 'application/json' });
  Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
  fireEvent.change(input, { target: { files: [big] } });
  expect(await screen.findByText(/limite de 10 MB/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Restaurar backup' })).toBeNull();
});

it('9. diálogo mostra contagem atual e do backup, destaca redução, data de exportação e aviso de PDFs', async () => {
  renderSettings(currentDatabase());
  selectFile(JSON.stringify({
    backupFormat: 'madeireira-sol-nascente/backup',
    backupFormatVersion: 1,
    exportedAt: '2026-11-30T15:45:00.000Z',
    Cargas: [],
    Depositos_Klabin: [{ id: 'd1', date: '2026-08-21', value: 1000 }, { id: 'd2', date: '2026-08-25', value: 500 }],
    MaoDeObra_Tickets: [],
    extra: true,
  }));
  await screen.findByRole('button', { name: 'Restaurar backup' });

  const row = (label: string) => screen.getByText(label).closest('[data-restore-row]') as HTMLElement;
  expect(row('Cargas Klabin').textContent).toContain('1 → 0');
  expect(row('Cargas Klabin').getAttribute('data-trend')).toBe('zero');
  expect(row('Depósitos Klabin').textContent).toContain('1 → 2');
  expect(row('Depósitos Klabin').getAttribute('data-trend')).toBe('increase');
  expect(row('Mão de Obra').textContent).toContain('1 → 0');
  for (const label of ['Clientes', 'Vendas', 'Produtos', 'Motoristas']) {
    expect(row(label).textContent).toContain('Não está no backup, mantido (1)');
    expect(row(label).getAttribute('data-trend')).toBe('kept');
  }
  expect(screen.getByText(/Exportado em 30\/11\/2026/)).toBeTruthy();
  expect(screen.getByText(/anexos PDF das cargas não fazem parte do backup/i)).toBeTruthy();
  expect(screen.getByText(/"extra"/)).toBeTruthy();
  expect((document.querySelector("[data-restore-modal]") as HTMLElement).textContent).not.toMatch(/[—–]/);

  fireEvent.click(screen.getByRole('button', { name: 'Restaurar backup' }));
  await waitFor(() => expect(onRestoreBackup).toHaveBeenCalledTimes(1));
  expect(onRestoreBackup.mock.calls[0][0].presentCollections).toEqual(['Cargas', 'Depositos_Klabin', 'MaoDeObra_Tickets']);
  expect(await screen.findByText('Backup restaurado com sucesso.')).toBeTruthy();
});

it('falha na restauração aparece como erro, nunca como sucesso', async () => {
  onRestoreBackup.mockResolvedValueOnce({ status: 'failed', message: 'Restauração cancelada: teste. Nada foi alterado.' });
  renderSettings(currentDatabase());
  selectFile(JSON.stringify({ Cargas: [] }));
  fireEvent.click(await screen.findByRole('button', { name: 'Restaurar backup' }));
  expect(await screen.findByText(/Nada foi alterado/)).toBeTruthy();
  expect(screen.queryByText('Backup restaurado com sucesso.')).toBeNull();
});

it('Google Drive: "Baixar e conferir" abre o mesmo diálogo com as contagens, e arquivo alheio é recusado', async () => {
  drive.download.mockResolvedValueOnce('{"teste":"rodada 3"}');
  drive.download.mockResolvedValueOnce(JSON.stringify({ version: '1.0.0', database: { Cargas: [] } }));
  renderSettings(currentDatabase());
  fireEvent.click(screen.getByRole('button', { name: 'Google Drive' }));
  await act(async () => auth.listener({ displayName: 'Pessoa Teste', email: 'teste@example.invalid' }, 'fake-token'));
  await screen.findAllByText('copia.json');

  fireEvent.click(screen.getAllByRole('button', { name: 'Restaurar' })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Baixar e conferir' }));
  expect(await screen.findByText(/nenhuma coleção/i)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Restaurar backup' })).toBeNull();

  fireEvent.click(screen.getAllByRole('button', { name: 'Restaurar' })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Baixar e conferir' }));
  await screen.findByRole('button', { name: 'Restaurar backup' });
  const row = (label: string) => screen.getByText(label).closest('[data-restore-row]') as HTMLElement;
  expect(row('Cargas Klabin').textContent).toContain('1 → 0');
  expect(row('Mão de Obra').textContent).toContain('Não está no backup, mantido (1)');
  expect(onRestoreBackup).not.toHaveBeenCalled();
});
