import { describe, expect, it } from 'vitest';
import { confirmationMessage, dateWarning, findDuplicate, quantityWarning } from '../utils/entryChecks';
import { dateSearchFields, matchesSearch } from '../utils/searchText';

describe('avisos de digitação', () => {
  it('avisa quando a tonelagem parece estar em quilos', () => {
    expect(quantityWarning(40000)).toContain('quilos');
    expect(quantityWarning(42.5, 'ton')).toBeNull();
    expect(quantityWarning(500, 'm³')).toBeNull();
  });

  it('avisa quando o ano parece errado', () => {
    expect(dateWarning('2062-12-10', '2026-12-23')).toContain('10/12/2062');
    expect(dateWarning('0026-12-10', '2026-12-23')).not.toBeNull();
    expect(dateWarning('2026-12-31', '2026-12-23')).toBeNull();
    expect(dateWarning('2026-01-02', '2026-12-23')).toBeNull();
  });

  it('só pergunta quando há aviso', () => {
    expect(confirmationMessage([null, undefined])).toBeNull();
    expect(confirmationMessage(['Aviso.', null])).toBe('Aviso. Deseja salvar mesmo assim?');
  });
});

describe('cadastro repetido', () => {
  const list = [{ id: '1', name: 'José Carlos', plate: 'ABC-1234' }];
  it('ignora acento, maiúscula, espaço e pontuação', () => {
    expect(findDuplicate(list, ' jose  carlos ', (i) => i.name)?.id).toBe('1');
    expect(findDuplicate(list, 'abc1234', (i) => i.plate)?.id).toBe('1');
  });
  it('não confunde nome parecido, vazio nem o próprio registro', () => {
    expect(findDuplicate(list, 'José', (i) => i.name)).toBeUndefined();
    expect(findDuplicate(list, '', (i) => i.name)).toBeUndefined();
    expect(findDuplicate(list, 'José Carlos', (i) => i.name, '1')).toBeUndefined();
  });
});

describe('busca', () => {
  it('acha por data brasileira, data ISO e nome sem acento', () => {
    expect(matchesSearch('10/12', dateSearchFields('2026-12-10'))).toBe(true);
    expect(matchesSearch('2026-12', dateSearchFields('2026-12-10'))).toBe(true);
    expect(matchesSearch('jose', ['José'])).toBe(true);
    expect(matchesSearch('pedro', ['José', undefined])).toBe(false);
  });
});
