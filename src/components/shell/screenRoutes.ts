import { TableType } from '../../types';

/** Rotas atendidas pela tela Klabin (abas Cargas e Depósitos). */
export const isKlabinRoute = (table: TableType): boolean =>
  table === 'Klabin' || table === 'Cargas' || table === 'Depositos_Klabin';

/** Rotas atendidas pela tela Clientes & Produtos (abas Vendas, Clientes e Produtos). */
export const isClientesProdutosRoute = (table: TableType): boolean =>
  table === 'Clientes_Produtos' || table === 'Gestao_Clientes' || table === 'Vendas' || table === 'Produtos';

/** Telas já migradas para o padrão de tela: renderizam o próprio ScreenHeader. */
export const hasOwnScreenHeader = (table: TableType): boolean =>
  isKlabinRoute(table) ||
  isClientesProdutosRoute(table) ||
  table === 'Motoristas' ||
  table === 'MaoDeObra' ||
  table === 'Dashboard' ||
  table === 'Historico' ||
  table === 'Configuracoes';

/** Telas que mostram o saldo livre como número de destaque: a cápsula da faixa some para ele não se repetir. */
export const showsBalanceStat = (table: TableType): boolean => isKlabinRoute(table) || table === 'Dashboard';
