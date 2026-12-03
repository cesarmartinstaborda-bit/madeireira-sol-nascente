import { TableType } from '../../types';

/** Rotas atendidas pela tela Klabin (abas Cargas e Depósitos). */
export const isKlabinRoute = (table: TableType): boolean =>
  table === 'Klabin' || table === 'Cargas' || table === 'Depositos_Klabin';
