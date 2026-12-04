import { expect, it } from 'vitest';
import { isSnapshotConfirmed, mergeUnconfirmedCollection } from '../utils/firebaseSyncReconcile';

it('confirmado só quando o snapshot não vem do cache e não tem escrita local pendente', () => {
  expect(isSnapshotConfirmed({ metadata: { fromCache: false, hasPendingWrites: false } })).toBe(true);
  expect(isSnapshotConfirmed({ metadata: { fromCache: true, hasPendingWrites: false } })).toBe(false);
  expect(isSnapshotConfirmed({ metadata: { fromCache: false, hasPendingWrites: true } })).toBe(false);
  expect(isSnapshotConfirmed({ metadata: { fromCache: true, hasPendingWrites: true } })).toBe(false);
});

it('mescla um retrato não confirmado: soma o novo e mantém tudo que já existia localmente', () => {
  const previous = [{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }];
  // Caso real do defeito: o cache, recém-aberto offline, só tem o registro que acabou de ser escrito.
  const incoming = [{ id: 'v-nova' }];
  const merged = mergeUnconfirmedCollection(previous, incoming);
  expect(merged.map((r) => r.id).sort()).toEqual(['v-nova', 'v1', 'v2', 'v3']);
});

it('atualiza um registro já existente em vez de duplicá-lo', () => {
  const previous = [{ id: 'v1', valor: 10 }, { id: 'v2', valor: 20 }];
  const incoming = [{ id: 'v1', valor: 99 }];
  const merged = mergeUnconfirmedCollection(previous, incoming);
  expect(merged).toHaveLength(2);
  expect(merged.find((r) => r.id === 'v1')).toEqual({ id: 'v1', valor: 99 });
  expect(merged.find((r) => r.id === 'v2')).toEqual({ id: 'v2', valor: 20 });
});

it('nunca remove um registro local ausente do retrato parcial', () => {
  const previous = [{ id: 'v1' }, { id: 'v2' }];
  const merged = mergeUnconfirmedCollection(previous, []);
  expect(merged.map((r) => r.id).sort()).toEqual(['v1', 'v2']);
});
