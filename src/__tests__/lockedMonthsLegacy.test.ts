import { beforeEach, describe, expect, it } from 'vitest';
import { regressionDatabase } from './fixtures/regressionDatabase';
import { sanitizeDatabase } from '../utils/storage';

const LEGACY_KEY = 'klabin_locked_months';

/** `undefined` simula um perfil que nunca teve o campo novo (`appSettings.cycles` ausente). */
function withLockedMonths(months: string[] | undefined): any {
  const raw: any = regressionDatabase();
  if (months === undefined) {
    delete raw.appSettings.cycles;
  } else {
    raw.appSettings.cycles = { lockedMonths: months };
  }
  return raw;
}

beforeEach(() => localStorage.clear());

describe('migração da chave antiga de meses trancados (klabin_locked_months)', () => {
  it('perfil antigo sem o campo novo continua migrando a trava da chave antiga normalmente', () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(['2026-01', '2026-02']));
    const result = sanitizeDatabase(withLockedMonths(undefined));
    expect(result.appSettings?.cycles?.lockedMonths).toEqual(['2026-01', '2026-02']);
  });

  it('migração bem-sucedida remove a chave antiga, para nenhum outro caminho repor a trava depois', () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(['2026-01']));
    sanitizeDatabase(withLockedMonths(undefined));
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('usuário destranca o último mês: lista vazia continua vazia, mesmo com a chave antiga ainda presente', () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(['2026-01']));
    // Campo novo já existe e está vazio: o usuário destrancou tudo depois de já ter migrado uma vez.
    const result = sanitizeDatabase(withLockedMonths([]));
    expect(result.appSettings?.cycles?.lockedMonths).toEqual([]);
  });

  it('recarregar e sanitizar de novo depois de destrancar continua com a lista vazia', () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(['2026-01']));
    const first = sanitizeDatabase(withLockedMonths([]));
    expect(first.appSettings?.cycles?.lockedMonths).toEqual([]);
    // "Recarrega": sanitiza de novo a partir do que ficou persistido (campo novo vazio, sem a chave antiga).
    const reloaded = sanitizeDatabase(first);
    expect(reloaded.appSettings?.cycles?.lockedMonths).toEqual([]);
  });
});
