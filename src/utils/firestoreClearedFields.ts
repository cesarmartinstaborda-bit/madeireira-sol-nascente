import { deleteField } from 'firebase/firestore';
import type { AppSettings } from '../types';

/**
 * Campos opcionais que o usuário pode esvaziar. O Firestore grava com merge: um campo ausente
 * mantém o valor antigo na nuvem. Sem isso, reverter um frete deixava `freightPaidAt` e
 * `transactionKey` antigos na nuvem, e o próximo snapshot os trazia de volta.
 *
 * Na fila local (JSON) o campo esvaziado fica como `null`; ao gravar, vira `deleteField()`, e o
 * documento na nuvem fica sem o campo, como se ele nunca tivesse existido.
 */
const DRIVER_AND_FREIGHT = ['driverId', 'motoristaId', 'driverPlate', 'licensePlate', 'freightPaidAt', 'transactionKey', 'notes'];

const CLEARABLE_FIELDS: Record<string, string[]> = {
  cargas: ['invoiceNumber', 'productId', ...DRIVER_AND_FREIGHT],
  depositos: ['notes'],
  vendas: ['productId', 'paidAt', ...DRIVER_AND_FREIGHT],
  motoristas: ['trailerPlate', 'phone', 'pixKey'],
};

/** Registro para a fila de envio: campo esvaziado vira `null`, os demais `undefined` saem. */
export function toQueuedRecord(collectionKey: string, record: Record<string, any>): Record<string, any> {
  const clearable = CLEARABLE_FIELDS[collectionKey] ?? [];
  return Object.fromEntries(
    Object.entries(record)
      .map(([key, value]) => [key, value === undefined && clearable.includes(key) ? null : value])
      .filter(([, value]) => value !== undefined)
  );
}

/** Troca as marcas `null` da fila por `deleteField()`; chamado só na hora de gravar. */
export function toFirestoreWrite(collectionKey: string, queued: Record<string, any>): Record<string, any> {
  return replaceNulls(queued, CLEARABLE_FIELDS[collectionKey] ?? []);
}

function replaceNulls(data: Record<string, any>, keys: string[]): Record<string, any> {
  if (!keys.some((key) => data[key] === null)) return data;
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, value === null && keys.includes(key) ? deleteField() : value])
  );
}

/** Tira as marcas `null` da fila na leitura, para o resto do app nunca vê-las. */
export function withoutClearedFields<T extends object>(collectionKey: string, record: T): T {
  const clearable = CLEARABLE_FIELDS[collectionKey] ?? [];
  if (!clearable.some((key) => (record as Record<string, unknown>)[key] === null)) return record;
  return Object.fromEntries(
    Object.entries(record).filter(([key, value]) => !(value === null && clearable.includes(key)))
  ) as T;
}

/**
 * Restauração: o que o backup não tem e o documento remoto ainda tem precisa ser apagado, senão
 * uma carga pendente no backup continuaria com a data de pagamento da nuvem.
 */
export function clearedByRestore(
  collectionKey: string,
  remote: Record<string, any> | undefined,
  restored: Record<string, any>
): Record<string, any> {
  if (!remote) return {};
  return Object.fromEntries(
    (CLEARABLE_FIELDS[collectionKey] ?? [])
      .filter((key) => remote[key] != null && restored[key] == null)
      .map((key) => [key, deleteField()])
  );
}

export const COMPANY_FIELDS = ['cnpj', 'city', 'state'];

/** Mesmo caso nos dados da empresa: marca CNPJ, cidade ou UF que existiam e foram apagados. */
export function withClearedCompanyFields(updated: AppSettings, previous: AppSettings | undefined): AppSettings {
  const before = previous?.company as unknown as Record<string, unknown> | undefined;
  const after = updated.company as unknown as Record<string, unknown> | undefined;
  const cleared = COMPANY_FIELDS.filter((key) => before?.[key] && !after?.[key]);
  if (!after || cleared.length === 0) return updated;
  return { ...updated, company: { ...after, ...Object.fromEntries(cleared.map((key) => [key, null])) } as any };
}

/** Como `toFirestoreWrite`, para as configurações pendentes. */
export function toFirestoreSettingsWrite(settings: Record<string, any>): Record<string, any> {
  const company = settings.appSettings?.company;
  if (!company) return settings;
  return {
    ...settings,
    appSettings: { ...settings.appSettings, company: replaceNulls(company, COMPANY_FIELDS) },
  };
}
