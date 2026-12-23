import { describe, expect, it } from 'vitest';
import { confirmationMessage, dateWarning, findDuplicate, invoiceKey, plateKey, quantityWarning } from '../utils/entryChecks';
import { dateSearchFields, invoiceSearchFields, matchesSearch, plateSearchFields } from '../utils/searchText';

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
  it('nome ignora acento, maiúscula e espaço; placa ignora também a pontuação', () => {
    expect(findDuplicate(list, ' jose  carlos ', (i) => i.name)?.id).toBe('1');
    expect(findDuplicate(list, 'abc1234', (i) => i.plate, undefined, plateKey)?.id).toBe('1');
  });
  it('no nome a pontuação conta: "Pinus 1.5" e "Pinus 15" são produtos diferentes', () => {
    expect(findDuplicate([{ id: '1', name: 'Pinus 1.5' }], 'Pinus 15', (i) => i.name)).toBeUndefined();
    expect(findDuplicate([{ id: '1', name: 'Pinus 1.5' }], 'PÍNUS  1.5', (i) => i.name)?.id).toBe('1');
  });
  it.each(['SEM PLACA', 'S/N', 'não tem', '-', 'XXX-0000', ''])('"%s" não é placa e nunca é repetida', (plate) => {
    expect(findDuplicate([{ id: '1', plate }], plate, (i) => i.plate, undefined, plateKey)).toBeUndefined();
  });
  it('nota fiscal ignora pontuação e zeros à esquerda', () => {
    const notas = [{ id: '1', nf: '000.123' }, { id: '2', nf: '000' }];
    const achar = (nf: string) => findDuplicate(notas, nf, (i) => i.nf, undefined, invoiceKey)?.id;
    expect(['123', '00123', '1230', '0'].map(achar)).toEqual(['1', '1', undefined, undefined]);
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

  it.each(['124', 'NF 124', 'nf 124'])('a nota "124" aparece para "%s"', (term) => {
    expect(matchesSearch(term, invoiceSearchFields('124'))).toBe(true);
  });

  it('nota com hífen e placa também são achadas com espaço', () => {
    for (const term of ['NF 900022', 'nf-900022']) expect(matchesSearch(term, invoiceSearchFields('NF-900022'))).toBe(true);
    for (const term of ['abc 1234', 'abc-1234', 'abc1234']) {
      expect(matchesSearch(term, plateSearchFields('ABC1234'))).toBe(true);
      expect(matchesSearch(term, plateSearchFields('José / ABC-1234'))).toBe(true);
    }
    expect(invoiceSearchFields(undefined)).toEqual([]);
  });
});
