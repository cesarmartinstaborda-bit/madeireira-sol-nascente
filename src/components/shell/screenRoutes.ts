import { TableType } from '../../types';

/** Rotas atendidas pela tela Klabin (abas Cargas e Depósitos). */
export const isKlabinRoute = (table: TableType): boolean =>
  table === 'Klabin' || table === 'Cargas' || table === 'Depositos_Klabin';

/** Telas que mostram o saldo livre como número de destaque: a cápsula da faixa some para ele não se repetir. */
export const showsBalanceStat = (table: TableType): boolean => isKlabinRoute(table) || table === 'Dashboard';
