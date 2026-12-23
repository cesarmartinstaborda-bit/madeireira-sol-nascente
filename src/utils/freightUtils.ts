import { CargaRecord, VendaRecord, MotoristaRecord, AppSettings, KlabinDatabase } from '../types';
import { compareDateValuesDescending, sortByDateDescending } from './dateSorting';
import { nameKey, plateKey } from './entryChecks';
import { roundCents } from './formatters';
import { dateSearchFields, invoiceSearchFields, matchesSearch, plateSearchFields } from './searchText';

export interface UnifiedFreightRecord {
  id: string;
  type: 'CARGA' | 'VENDA';
  date: string;
  driverId?: string;
  motoristaId?: string;
  driverName?: string;
  driverPlate?: string;
  licensePlate?: string;
  driverKey: string;
  matchedDriver?: MotoristaRecord;
  product: string;
  tons: number;
  freightCost: number;
  freightStatus: 'PENDING' | 'PAID';
  freightPaidAt?: string;
  transactionKey?: string;
  originalRecord: CargaRecord | VendaRecord;
}

export interface DriverFreightGroup {
  /** Stable identity of the account; unique across groups, safe as a React key. */
  groupKey: string;
  driverId?: string;
  driverKey: string;
  motoristaObj?: MotoristaRecord;
  totalTons: number;
  totalFreightCost: number;
  pendingFreightCost: number;
  paidFreightCost: number;
  records: UnifiedFreightRecord[];
}

/**
 * Returns the global configured freight rate per ton from AppSettings, with a standard fallback of 15.
 */
export function getFreightRate(databaseOrSettings?: { appSettings?: AppSettings } | number): number {
  if (typeof databaseOrSettings === 'number') {
    return isNaN(databaseOrSettings) || databaseOrSettings <= 0 ? 15 : databaseOrSettings;
  }
  const rate = databaseOrSettings?.appSettings?.freightRatePerTon;
  return typeof rate === 'number' && !isNaN(rate) && rate > 0 ? rate : 15;
}

/** Valor do frete: o gravado ou, quando falta no registro, toneladas x tarifa, já em centavos. */
export function freightCostOrRate(stored: unknown, tons: number, ratePerTon: number): number {
  const cost = stored !== undefined && stored !== null ? Number(stored) : roundCents(tons * ratePerTon);
  return isNaN(cost) ? 0 : cost;
}

interface DriverReference {
  driverId?: string;
  motoristaId?: string;
  licensePlate?: string;
  driverPlate?: string;
}

/** Texto exato "Nome / Placa" (ou o antigo "Nome - Placa") deste motorista. */
const isNameAndPlateText = (text: string, driver: MotoristaRecord) => {
  const name = nameKey(driver.name);
  if (!name || !text.startsWith(name)) return false;
  const rest = text.slice(name.length).match(/^ ?[/-](.*)$/);
  return Boolean(rest) && plateKey(rest![1]) === plateKey(driver.licensePlate);
};

/** Mesmo nome e mesma placa é a mesma pessoa cadastrada duas vezes. Sem placa não dá para saber. */
const isSamePerson = (a: MotoristaRecord, b: MotoristaRecord) =>
  a.id === b.id || (Boolean(plateKey(a.licensePlate)) && plateKey(a.licensePlate) === plateKey(b.licensePlate) && nameKey(a.name) === nameKey(b.name));

/** Entre cadastros repetidos da mesma pessoa, o que responde pela conta: o ativo, de preferência com Pix. */
const mainRecord = (driver: MotoristaRecord, motoristas: MotoristaRecord[]): MotoristaRecord => {
  const same = motoristas.filter((m) => isSamePerson(m, driver));
  const active = same.filter((m) => m.status !== 'INACTIVE');
  return active.find((m) => m.pixKey) || active[0] || same[0] || driver;
};

/** O único candidato. Texto que serve a mais de uma pessoa não aponta ninguém. */
const onlyDriver = (drivers: MotoristaRecord[]): MotoristaRecord | undefined =>
  drivers.length > 0 && drivers.every((m) => isSamePerson(m, drivers[0])) ? mainRecord(drivers[0], drivers) : undefined;

/**
 * Vínculo seguro pelo que está escrito no registro: placa igual, "Nome / Placa" exato ou
 * nome completo de um único motorista, sem contar acento, maiúscula e espaço repetido. Na dúvida não vincula, para o frete de um não cair
 * na conta de outro. Placa vazia nunca casa.
 */
export function findDriverByPlateOrName(
  motoristas: MotoristaRecord[],
  record: DriverReference
): MotoristaRecord | undefined {
  const text = nameKey(record.driverPlate);
  const ownersOf = (plate?: string) =>
    plateKey(plate) ? motoristas.filter((m) => plateKey(m.licensePlate) === plateKey(plate)) : [];

  const plateOwners = ownersOf(record.licensePlate);
  if (plateOwners.length > 0) {
    // Caminhão de mais de um motorista: quem decide é o nome escrito.
    return onlyDriver(plateOwners)
      || onlyDriver(plateOwners.filter((m) => nameKey(m.name) === text || isNameAndPlateText(text, m)));
  }
  if (!text) return undefined;

  const textOwners = ownersOf(text);
  if (textOwners.length > 0) return onlyDriver(textOwners);

  return onlyDriver(motoristas.filter((m) => isNameAndPlateText(text, m)))
    || onlyDriver(motoristas.filter((m) => nameKey(m.name) === text));
}

/**
 * Match a record to a registered Motorista prioritizing driverId / motoristaId,
 * then plate / exact text, then a whole plate written inside the driverPlate text.
 */
export function findMatchedDriver(
  motoristas: MotoristaRecord[] = [],
  record: DriverReference
): MotoristaRecord | undefined {
  if (!motoristas || motoristas.length === 0) return undefined;

  const targetId = record.driverId || record.motoristaId;
  if (targetId) {
    const foundById = motoristas.find((m) => m.id === targetId);
    if (foundById) return foundById;
  }

  const found = findDriverByPlateOrName(motoristas, record);
  if (found) return found;

  // Placa inteira no meio de um texto livre, nunca um pedaço de outra placa. Se o texto
  // também traz o nome de outro motorista cadastrado, não dá para saber de quem é.
  const text = nameKey(record.driverPlate);
  const segments = text.split(/ - |\//);
  const plates = new Set([...segments, ...text.split(/[ /(),;]+/)].map(plateKey).filter(Boolean));
  const owners = motoristas.filter((m) => plates.has(plateKey(m.licensePlate)));
  const names = new Set(segments.map(nameKey).filter(Boolean));
  const named = motoristas.filter((m) => names.has(nameKey(m.name)));
  return onlyDriver(named.length > 0 ? owners.filter((m) => named.includes(m)) : owners);
}

/**
 * Extracts and unifies all payable freight items from both Cargas and Vendas.
 */
export function getFreightRecords(database: {
  Cargas: CargaRecord[];
  Vendas?: VendaRecord[];
  Motoristas?: MotoristaRecord[];
  appSettings?: AppSettings;
}): UnifiedFreightRecord[] {
  const freightRate = getFreightRate(database);
  const motoristas = database.Motoristas || [];
  const list: UnifiedFreightRecord[] = [];

  // 1. Process Cargas
  (database.Cargas || []).forEach((c) => {
    const hasFreight = c.freightPayable !== 'NO' && (c.freightPayable as any) !== false;
    if (!hasFreight) return;

    const matched = findMatchedDriver(motoristas, c);
    const tons = Number(c.quantityTons) || 0;
    const freightCost = freightCostOrRate(c.freightCost, tons, freightRate);

    const driverKey = matched
      ? `${matched.name} / ${matched.licensePlate}`
      : (c.driverPlate || c.licensePlate || 'Motorista Não Identificado').trim();

    list.push({
      id: c.id,
      type: 'CARGA',
      date: c.date,
      driverId: matched?.id || c.driverId || c.motoristaId,
      motoristaId: matched?.id || c.motoristaId || c.driverId,
      driverName: matched?.name,
      driverPlate: c.driverPlate,
      licensePlate: matched?.licensePlate || c.licensePlate,
      driverKey,
      matchedDriver: matched,
      product: c.product || 'Madeira Carga',
      tons,
      freightCost,
      freightStatus: c.freightStatus === 'PAID' ? 'PAID' : 'PENDING',
      freightPaidAt: c.freightPaidAt,
      transactionKey: c.transactionKey,
      originalRecord: c,
    });
  });

  // 2. Process Vendas
  (database.Vendas || []).forEach((v) => {
    if (v.status === 'CANCELLED') return;
    const hasFreight = v.freightPayable === 'YES' || (v.freightPayable as any) === true;
    if (!hasFreight) return;

    const matched = findMatchedDriver(motoristas, v);
    const tons = Number(v.quantity) || 0;
    const freightCost = freightCostOrRate(v.freightCost, tons, freightRate);

    const driverKey = matched
      ? `${matched.name} / ${matched.licensePlate}`
      : (v.driverPlate || v.licensePlate || 'Motorista Não Identificado').trim();

    list.push({
      id: v.id,
      type: 'VENDA',
      date: v.date,
      driverId: matched?.id || v.driverId || v.motoristaId,
      motoristaId: matched?.id || v.motoristaId || v.driverId,
      driverName: matched?.name,
      driverPlate: v.driverPlate,
      licensePlate: matched?.licensePlate || v.licensePlate,
      driverKey,
      matchedDriver: matched,
      product: v.product || 'Madeira Venda',
      tons,
      freightCost,
      freightStatus: v.freightStatus === 'PAID' ? 'PAID' : 'PENDING',
      freightPaidAt: v.freightPaidAt,
      transactionKey: v.transactionKey,
      originalRecord: v,
    });
  });

  return list;
}

/**
 * Returns total pending freight value across both Cargas and Vendas.
 */
export function getPendingFreightTotal(database: {
  Cargas: CargaRecord[];
  Vendas?: VendaRecord[];
  Motoristas?: MotoristaRecord[];
  appSettings?: AppSettings;
}): number {
  return getFreightRecords(database)
    .filter((r) => r.freightStatus === 'PENDING')
    .reduce((acc, r) => acc + (Number(r.freightCost) || 0), 0);
}

/**
 * Returns total paid freight value across both Cargas and Vendas.
 */
export function getPaidFreightTotal(database: {
  Cargas: CargaRecord[];
  Vendas?: VendaRecord[];
  Motoristas?: MotoristaRecord[];
  appSettings?: AppSettings;
}): number {
  return getFreightRecords(database)
    .filter((r) => r.freightStatus === 'PAID')
    .reduce((acc, r) => acc + (Number(r.freightCost) || 0), 0);
}

/**
 * Returns total freight value (pending + paid).
 */
export function getTotalFreight(database: {
  Cargas: CargaRecord[];
  Vendas?: VendaRecord[];
  Motoristas?: MotoristaRecord[];
  appSettings?: AppSettings;
}): number {
  return getFreightRecords(database).reduce((acc, r) => acc + (Number(r.freightCost) || 0), 0);
}

/**
 * Groups unified freights by unique driver (primary key: driverId if known, else driverKey).
 */
export function getFreightGroupsByDriver(
  database: {
    Cargas: CargaRecord[];
    Vendas?: VendaRecord[];
    Motoristas?: MotoristaRecord[];
    appSettings?: AppSettings;
  },
  searchTerm?: string,
  statusFilter?: 'PENDING' | 'PAID'
): DriverFreightGroup[] {
  const allRecords = getFreightRecords(database);
  const records = statusFilter
    ? allRecords.filter((r) => r.freightStatus === statusFilter)
    : allRecords;

  // Motorista cadastrado agrupa sempre pelo id (o principal, se foi cadastrado duas vezes): dois
  // homônimos são duas contas.
  // Sem cadastro, records that display under the same label must land in the same
  // account, even when only some of them still carry a usable driverId. A Carga left
  // pointing at a deleted Motorista keeps that orphan id while a Venda for the
  // same plate has none, and grouping on the raw `driverId || driverKey` split
  // one driver into two blocks that rendered under the same name — reading, on
  // screen, as a single block whose dates jump back up in the middle.
  const orphanIdByText = new Map<string, string>();
  records.forEach((rec) => {
    const text = nameKey(rec.driverKey);
    if (!rec.matchedDriver && rec.driverId && !orphanIdByText.has(text)) orphanIdByText.set(text, rec.driverId);
  });

  const groupMap = new Map<string, DriverFreightGroup>();

  records.forEach((rec) => {
    const text = nameKey(rec.driverKey);
    const driver = rec.matchedDriver && mainRecord(rec.matchedDriver, database.Motoristas || []);
    const groupKey = driver?.id || orphanIdByText.get(text) || text;

    if (!groupMap.has(groupKey)) {
      groupMap.set(groupKey, {
        groupKey,
        driverId: rec.driverId,
        driverKey: rec.driverKey,
        motoristaObj: driver,
        totalTons: 0,
        totalFreightCost: 0,
        pendingFreightCost: 0,
        paidFreightCost: 0,
        records: [],
      });
    }

    const group = groupMap.get(groupKey)!;
    group.totalTons += rec.tons;
    group.totalFreightCost += rec.freightCost;

    if (rec.freightStatus === 'PAID') {
      group.paidFreightCost += rec.freightCost;
    } else {
      group.pendingFreightCost += rec.freightCost;
    }

    group.records.push(rec);
  });

  const groups = Array.from(groupMap.values());

  // Newest freight first. No secondary key on purpose: `createdAt` exists on
  // Vendas but is synthesised at midnight for Cargas (see sanitizeDatabase), so
  // using it pushed every Venda above every Carga on a shared date for a reason
  // that means nothing to the reader. Without it sortByDateDescending falls back
  // to its stable original order, like TableCargas and TableDepositos do.
  groups.forEach((group) => {
    group.records = sortByDateDescending(group.records, (record) => record.date);
  });

  // Accounts follow their own most recent freight, so scrolling the page reads
  // newest-first instead of following the order rows happened to sit in.
  groups.sort((a, b) => {
    const primary = compareDateValuesDescending(a.records[0]?.date, b.records[0]?.date);
    return primary !== 0 ? primary : a.driverKey.localeCompare(b.driverKey, 'pt-BR');
  });

  if (!searchTerm) return groups;

  return groups.filter((g) =>
    matchesSearch(searchTerm, [
      g.driverKey,
      g.motoristaObj?.name,
      g.motoristaObj?.phone,
      g.motoristaObj?.pixKey,
      // Data, nota fiscal ou placa de um frete acham a conta inteira do motorista.
      ...g.records.flatMap((r) => [
        ...dateSearchFields(r.date),
        ...plateSearchFields(r.licensePlate),
        ...plateSearchFields(r.driverPlate),
        ...invoiceSearchFields((r.originalRecord as CargaRecord).invoiceNumber),
      ]),
    ])
  );
}

/**
 * Acha, entre os grupos da tela, o que o identificador aponta: groupKey, texto do grupo
 * (driverKey), id do motorista ou placa. É a mesma fonte para mostrar, confirmar e gravar.
 * Texto ou placa de mais de um grupo não aponta nenhum.
 */
export function findFreightGroup(groups: DriverFreightGroup[], driverKeyOrId: string): DriverFreightGroup | undefined {
  const text = nameKey(driverKeyOrId);
  const only = (found: DriverFreightGroup[]) => (found.length === 1 ? found[0] : undefined);
  return groups.find((g) => g.groupKey === driverKeyOrId)
    || only(groups.filter((g) => g.records.some((r) => nameKey(r.driverKey) === text)))
    || groups.find((g) => g.records.some((r) => r.driverId === driverKeyOrId))
    || only(groups.filter((g) => plateKey(driverKeyOrId) && plateKey(g.motoristaObj?.licensePlate) === plateKey(driverKeyOrId)));
}
