export type TableType =
  | 'Dashboard'
  | 'Klabin'
  | 'MaoDeObra'
  | 'Clientes_Produtos'
  | 'Motoristas'
  | 'Historico'
  | 'Configuracoes'
  | 'Cargas'
  | 'Depositos_Klabin'
  | 'Gestao_Clientes'
  | 'Vendas'
  | 'Produtos'
  | 'Resumo'
  | 'Caixa'
  | 'Frete';

/**
 * PDF anexado a uma carga. Vive somente neste computador (pasta de dados do aplicativo) e NÃO
 * faz parte de `CargaRecord`: não entra no banco local, no Firestore nem nos backups JSON.
 */
export interface CargaAttachment {
  id: string;
  fileName: string;
  sizeBytes: number;
  addedAt: string;
}

export interface CargaRecord {
  id: string;
  date: string;
  invoiceNumber?: string;
  supplier?: string;
  supplierCnpj?: string;
  product?: string;
  productId?: string;
  unitOfMeasure?: string;
  quantityTons: number;
  valuePerTon?: number;
  totalValue: number;
  driverPlate?: string;
  licensePlate?: string;
  driverId?: string;
  motoristaId?: string;
  freightPayable?: 'YES' | 'NO' | boolean;
  freightCost?: number;
  freightStatus?: 'PENDING' | 'PAID';
  freightPaidAt?: string;
  transactionKey?: string;
  deductFromBalance?: 'YES' | 'NO' | boolean;
  notes?: string;
}

export interface DepositoKlabinRecord {
  id: string;
  date: string;
  value: number;
  notes?: string;
}

export interface FreteRecord {
  id: string;
  referenceDateLine?: string;
  quantityTons?: number;
  value?: number;
  notes?: string;
}

export interface ResumoRecord {
  id: string;
  metricName: string;
  metricValue: number;
}

export interface CaixaRecord {
  id: string;
  balanceControlKlabin: string;
  value: number;
}

export interface ClientRecord {
  id: string;
  name: string;
  contact: string;
  notes: string;
  createdAt: string;
}

export interface VendaRecord {
  id: string;
  date: string;
  clientId: string;
  clientName: string;
  product: string;
  productId?: string;
  unitOfMeasure?: string;
  quantity: number;
  unitPrice: number;
  totalValue: number;
  status: 'PENDING' | 'PAID' | 'CANCELLED';
  paidAt?: string;
  notes: string;
  createdAt: string;
  freightPayable?: 'YES' | 'NO' | boolean;
  freightCost?: number;
  freightStatus?: 'PENDING' | 'PAID';
  freightPaidAt?: string;
  transactionKey?: string;
  driverId?: string;
  driverPlate?: string;
  licensePlate?: string;
  motoristaId?: string;
}

export interface ProdutoRecord {
  id: string;
  name: string;
  unitOfMeasure: string;
  referencePrice: number;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export interface MotoristaRecord {
  id: string;
  name: string;
  licensePlate: string;
  trailerPlate?: string;
  phone?: string;
  pixKey?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  createdAt?: string;
}

/**
 * Lançamento do módulo Mão de Obra: tonelagem de um ticket de pesagem cobrada por tonelada.
 * Coleção própria (`maoDeObraTickets`), sem ligação com cargas, saldo Klabin, estoque, frete ou caixa.
 * Campos opcionais ausentes ficam como `null` (nunca `undefined`): o Firestore grava com merge,
 * então só um `null` explícito apaga um valor antigo na nuvem.
 */
export interface MaoDeObraTicketRecord {
  id: string;
  date: string;
  /** Número do ticket de pesagem; opcional, mas único quando informado. */
  ticket: string | null;
  /** Peso líquido digitado em kg; `null` quando a quantidade foi digitada em toneladas. */
  weightKg: number | null;
  quantityTons: number;
  isTora: boolean;
  status: 'PENDING' | 'PAID';
  paidAt: string | null;
  /** Cliente fixo (Configurações) copiado no momento do lançamento. */
  clientName: string | null;
  /** R$/t total usado no cálculo; gravado, não acompanha mudanças futuras de preço. */
  pricePerTon: number;
  laborPerTon: number;
  toraPerTon: number;
  /** O R$/t foi ajustado à mão neste lançamento. */
  priceManual: boolean;
  totalValue: number;
  /** Observações livres (opcional). */
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface MaoDeObraLaborRate {
  /** Início da vigência (AAAA-MM-DD, inclusive). */
  from: string;
  ratePerTon: number;
}
export interface MaoDeObraSettings {
  clientName?: string;
  /** Produto do catálogo cujo preço de venda é o preço da tora. */
  toraProductId?: string | null;
  laborRates?: MaoDeObraLaborRate[];
}
export interface CompanySettings {
  name: string;
  cnpj?: string;
  city?: string;
  state?: string;
}

export interface KlabinSettings {
  defaultDeductFromBalance: boolean;
}

export interface FreightSettings {
  /** Legado: não é mais lido pelo app; mantido só para não descartar o valor já gravado. */
  defaultCargoFreightPayable?: boolean;
  defaultSaleFreightPayable?: boolean;
}

export interface CyclesSettings {
  lockedMonths?: string[];
}

export interface AppSettings {
  freightRatePerTon?: number;
  company?: CompanySettings;
  klabin?: KlabinSettings;
  freight?: FreightSettings;
  cycles?: CyclesSettings;
  maoDeObra?: MaoDeObraSettings;
  companyName?: string;
}

export interface KlabinDatabase {
  Cargas: CargaRecord[];
  Depositos_Klabin: DepositoKlabinRecord[];
  Frete: FreteRecord[];
  Motoristas?: MotoristaRecord[];
  Clientes?: ClientRecord[];
  Vendas?: VendaRecord[];
  Produtos?: ProdutoRecord[];
  MaoDeObra_Tickets?: MaoDeObraTicketRecord[];
  appSettings?: AppSettings;
  customLogo?: string;
}
