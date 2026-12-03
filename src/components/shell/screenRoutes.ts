import { TableType } from '../../types';

/** Rotas atendidas pela tela Klabin (abas Cargas e Depósitos). */
export const isKlabinRoute = (table: TableType): boolean =>
  table === 'Klabin' || table === 'Cargas' || table === 'Depositos_Klabin';

/** Rotas atendidas pela tela Clientes & Produtos (abas Vendas, Clientes e Produtos). */
export const isClientesProdutosRoute = (table: TableType): boolean =>
  table === 'Clientes_Produtos' || table === 'Gestao_Clientes' || table === 'Vendas' || table === 'Produtos';

/** Telas já migradas para o padrão de tela: renderizam o próprio ScreenHeader. */
export const hasOwnScreenHeader = (table: TableType): boolean =>
  isKlabinRoute(table) || isClientesProdutosRoute(table) || table === 'Motoristas' || table === 'MaoDeObra';
