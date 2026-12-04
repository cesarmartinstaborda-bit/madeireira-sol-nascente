/**
 * Decide se um snapshot do Firestore pode substituir o estado local por inteiro,
 * ou se só pode ser usado para somar/atualizar registros, nunca remover.
 *
 * Um snapshot vindo do cache local (fromCache) ou com escrita local ainda não
 * confirmada pelo servidor (hasPendingWrites) pode refletir um retrato parcial
 * (ex.: o cache, recém-aberto offline, só tem o registro que acabou de ser
 * escrito). Tratar esse retrato parcial como completo apaga da tela e do
 * localStorage qualquer registro que não esteja nele.
 */
export function isSnapshotConfirmed(snap: {
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}): boolean {
  return !snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
}

/**
 * Mescla um retrato não confirmado do Firestore com a coleção local atual:
 * soma registros novos e atualiza os que já existem, mas nunca remove um
 * registro local ausente do retrato (pode estar ausente só porque o retrato
 * é parcial, não porque foi excluído).
 */
export function mergeUnconfirmedCollection<T extends { id: string }>(
  previous: T[],
  incoming: T[]
): T[] {
  const merged = new Map<string, T>();
  for (const record of previous) merged.set(record.id, record);
  for (const record of incoming) merged.set(record.id, record);
  return Array.from(merged.values());
}
