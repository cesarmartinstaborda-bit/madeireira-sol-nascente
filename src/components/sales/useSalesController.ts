import React, { useMemo, useState } from 'react';
import { AppSettings, ClientRecord, MotoristaRecord, ProdutoRecord, VendaRecord } from '../../types';
import { formatBRLCurrencyInput, isMonthLocked, parseBRLCurrency, todayIsoDate, totalOrStored, typedOrStored } from '../../utils/formatters';
import { groupClientSales } from '../../utils/sales/groupClientSales';
import { findDriverByPlateOrName } from '../../utils/freightUtils';
import { roundCents } from '../../utils/maoDeObra';
import { confirmationMessage, dateWarning, nameKey, quantityWarning } from '../../utils/entryChecks';
import { duplicateClientMessage } from '../../utils/sales/clientDisplayName';
import { hasPaidFreight, isFreightPayable, resolveSaleDriver, storedFreightCost, suggestedFreight } from '../../utils/sales/saleFreight';

export interface GestaoClientesDashboardProps {
  clientes: ClientRecord[];
  vendas: VendaRecord[];
  produtos: ProdutoRecord[];
  motoristas?: MotoristaRecord[];
  freightRatePerTon?: number;
  defaultSaleFreightPayable?: boolean;
  /** Devolver `false` (cadastro recusado) mantém o formulário aberto. */
  onAddClient: (clientData: Partial<ClientRecord>) => boolean | void;
  onUpdateClient: (client: ClientRecord) => boolean | void;
  onDeleteClient: (clientId: string) => void;
  onAddVenda: (vendaData: Partial<VendaRecord>) => void;
  onUpdateVenda: (venda: VendaRecord) => void;
  onDeleteVenda: (vendaId: string) => void;
  onToggleVendaStatus: (vendaId: string) => void;
  lockedMonths?: string[];
  appSettings?: AppSettings;
  customLogo?: string;
  /** Aba controlada pelo ClientesProdutosDashboard (abas na faixa). Sem ela, a aba é interna. */
  activeSubTab?: 'CLIENTS' | 'SALES';
  onActiveSubTabChange?: (tab: 'CLIENTS' | 'SALES') => void;
}


/** Produto da venda no cadastro: pelo id e, nas vendas antigas, pelo nome. */
const findSaleProduct = (produtos: ProdutoRecord[], venda: VendaRecord) => {
  const name = (venda.product || '').trim().toLowerCase();
  return produtos.find((p) => p.id === venda.productId) || produtos.find((p) => p.name.trim().toLowerCase() === name);
};

/** Keeps state and effects mounted for the same lifetime as GestaoClientesDashboard. */
export function useSalesController({
  clientes,
  vendas,
  produtos,
  motoristas = [],
  freightRatePerTon = 15,
  defaultSaleFreightPayable = false,
  onAddClient,
  onUpdateClient,
  onDeleteClient,
  onAddVenda,
  onUpdateVenda,
  onDeleteVenda,
  onToggleVendaStatus,
  lockedMonths = [],
  appSettings,
  customLogo,
  activeSubTab: controlledSubTab,
  onActiveSubTabChange,
}: GestaoClientesDashboardProps) {
  const [internalSubTab, setInternalSubTab] = useState<'CLIENTS' | 'SALES'>('SALES');
  const activeSubTab = controlledSubTab ?? internalSubTab;
  const setActiveSubTab = onActiveSubTabChange ?? setInternalSubTab;
  const [vendaStatusFilter, setVendaStatusFilter] = useState<'PENDING' | 'PAID'>('PENDING');
  const [pdfNotification, setPdfNotification] = useState<string | null>(null);
  const [vendaSearchTerm, setVendaSearchTerm] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Confirmation modal state for reverting paid sale back to pending
  const [vendaToRevert, setVendaToRevert] = useState<VendaRecord | null>(null);

  // Modal states for Client
  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientContact, setClientContact] = useState('');
  const [clientNotes, setClientNotes] = useState('');

  // Modal states for Venda
  const [showVendaModal, setShowVendaModal] = useState(false);
  const [editingVenda, setEditingVenda] = useState<VendaRecord | null>(null);
  const [vendaDate, setVendaDate] = useState(() => todayIsoDate());
  const [vendaClientId, setVendaClientId] = useState('');
  const [vendaProductId, setVendaProductId] = useState('');
  const [vendaProduct, setVendaProduct] = useState('');
  const [vendaQuantity, setVendaQuantity] = useState('1');
  const [vendaUnitPrice, setVendaUnitPrice] = useState('');
  const [vendaNotes, setVendaNotes] = useState('');

  // Frete fields for Venda
  const [vendaFreightPayable, setVendaFreightPayable] = useState<'YES' | 'NO'>('NO');
  const [vendaDriverId, setVendaDriverId] = useState('');
  const [vendaDriverPlate, setVendaDriverPlate] = useState('');
  const [vendaFreightCost, setFreightCostText] = useState('');
  // O frete acompanha a quantidade só enquanto for o valor sugerido (quantidade x tarifa).
  const [freightFollowsRate, setFreightFollowsRate] = useState(true);
  // Aviso "salvar mesmo assim?" aberto sobre o formulário.
  const [vendaSaveWarning, setVendaSaveWarning] = useState<string | null>(null);

  // Versão mais recente da venda em edição: o frete pode ter sido pago em outro computador com o formulário aberto.
  const currentVenda = editingVenda ? vendas.find((v) => v.id === editingVenda.id) || editingVenda : null;
  const vendaFreightPaid = Boolean(currentVenda && hasPaidFreight(currentVenda, freightRatePerTon));
  const paidDriver = currentVenda && vendaFreightPaid ? resolveSaleDriver(currentVenda, motoristas) : null;
  // Frete pago sem motorista gravado ainda pode ser identificado.
  const vendaDriverLocked = Boolean(paidDriver?.plate);

  const originalProductId = editingVenda ? findSaleProduct(produtos, editingVenda)?.id || editingVenda.productId : undefined;

  const qty = parseFloat(vendaQuantity) || 0;
  const price = typedOrStored(vendaUnitPrice, editingVenda?.unitPrice) || 0;
  const vendaTotal = totalOrStored(
    qty,
    price,
    editingVenda && (vendaProductId || undefined) === (originalProductId || undefined) && { quantity: editingVenda.quantity, price: editingVenda.unitPrice, total: editingVenda.totalValue }
  );

  const isLocked = (dateStr?: string) => {
    return isMonthLocked(dateStr, lockedMonths);
  };

  const toggleGroupCollapse = (groupKey: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const openClientModal = (client?: ClientRecord) => {
    if (client) {
      setEditingClient(client);
      setClientName(client.name);
      setClientContact(client.contact);
      setClientNotes(client.notes);
    } else {
      setEditingClient(null);
      setClientName('');
      setClientContact('');
      setClientNotes('');
    }
    setShowClientModal(true);
  };

  const handleSaveClientModal = (e: React.FormEvent) => {
    e.preventDefault();
    const name = clientName.trim();
    const error = name ? duplicateClientMessage(clientes, name, editingClient?.id) : 'Informe o nome do cliente.';
    if (error) {
      alert(error);
      return;
    }

    const clientData = { name, contact: clientContact.trim(), notes: clientNotes.trim() };
    const accepted = editingClient ? onUpdateClient({ ...editingClient, ...clientData }) : onAddClient(clientData);
    if (accepted !== false) setShowClientModal(false);
  };

  const suggestFreight = (quantity: string) => {
    setFreightCostText(formatBRLCurrencyInput(suggestedFreight(parseFloat(quantity) || 0, freightRatePerTon)));
    setFreightFollowsRate(true);
  };

  const setVendaFreightCost = (val: string) => {
    setFreightCostText(val);
    setFreightFollowsRate(false);
  };

  const openVendaModal = (venda?: VendaRecord) => {
    setVendaSaveWarning(null);
    if (venda) {
      setEditingVenda(venda);
      setVendaDate(venda.date);
      setVendaClientId(venda.clientId || '');
      setVendaProduct(venda.product || '');
      setVendaProductId(findSaleProduct(produtos, venda)?.id || venda.productId || '');
      const q = String(venda.quantity);
      setVendaQuantity(q);
      // Preservar preço histórico da venda
      setVendaUnitPrice(formatBRLCurrencyInput(venda.unitPrice));
      setVendaNotes(venda.notes);

      // Frete resolution
      const hasFreight = isFreightPayable(venda);
      setVendaFreightPayable(hasFreight ? 'YES' : 'NO');

      const driver = resolveSaleDriver(venda, motoristas);
      setVendaDriverId(driver.id);
      setVendaDriverPlate(driver.plate);

      const freightCost = storedFreightCost(venda, freightRatePerTon);
      setFreightCostText(formatBRLCurrencyInput(freightCost));
      // Frete combinado (diferente da tarifa) não acompanha a quantidade.
      setFreightFollowsRate(!hasFreight || roundCents(freightCost) === suggestedFreight(Number(venda.quantity) || 0, freightRatePerTon));
    } else {
      setEditingVenda(null);
      setVendaDate(todayIsoDate());
      // Cliente e produto começam em branco para não lançar no nome errado por descuido.
      setVendaClientId('');
      setVendaProductId('');
      setVendaProduct('');
      setVendaUnitPrice('');

      setVendaQuantity('1');
      setVendaNotes('');
      setVendaFreightPayable(defaultSaleFreightPayable ? 'YES' : 'NO');
      setVendaDriverId('');
      setVendaDriverPlate('');
      suggestFreight('1');
    }
    setShowVendaModal(true);
  };

  const handleVendaProductSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newProdId = e.target.value;
    setVendaProductId(newProdId);
    const selectedProd = produtos.find((p) => p.id === newProdId);
    if (editingVenda && newProdId && newProdId === originalProductId) {
      // De volta ao produto da venda: valem o nome e o preço gravados nela.
      setVendaProduct(editingVenda.product || selectedProd?.name || '');
      setVendaUnitPrice(formatBRLCurrencyInput(editingVenda.unitPrice));
    } else if (selectedProd) {
      setVendaProduct(selectedProd.name);
      setVendaUnitPrice(formatBRLCurrencyInput(selectedProd.referencePrice));
    } else {
      setVendaProduct('');
      setVendaUnitPrice('');
    }
  };

  const handleVendaDriverSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const driverId = e.target.value;
    setVendaDriverId(driverId);
    const matched = motoristas.find((m) => m.id === driverId);
    if (matched) {
      setVendaDriverPlate(`${matched.name} / ${matched.licensePlate}`);
    } else {
      setVendaDriverPlate('');
    }
  };

  const handleVendaQuantityChange = (val: string) => {
    setVendaQuantity(val);
    if (freightFollowsRate && !vendaFreightPaid) suggestFreight(val);
  };

  const changeFreightPayable = (val: 'YES' | 'NO') => {
    setVendaFreightPayable(val);
    // Frete pago ou combinado volta com o mesmo valor; só o sugerido é recalculado.
    const keepsCost = vendaFreightPaid || (!freightFollowsRate && parseBRLCurrency(vendaFreightCost) > 0);
    if (val === 'YES' && !keepsCost) suggestFreight(vendaQuantity);
  };

  const handleSaveVendaModal = (e: React.FormEvent) => {
    e.preventDefault();
    saveVenda(false);
  };

  // As validações rodam de novo ao confirmar: os dados podem ter mudado com o aviso aberto.
  const handleConfirmVendaWarning = () => {
    setVendaSaveWarning(null);
    saveVenda(true);
  };

  const saveVenda = (warningsAccepted: boolean) => {
    if (isLocked(vendaDate) || isLocked(currentVenda?.date)) {
      alert('O ciclo mensal deste período está fechado. Reabra o ciclo em Configurações para realizar lançamentos nessa data.');
      return;
    }
    if (!vendaDate) {
      alert('Informe a data da venda.');
      return;
    }
    // O cliente pode ter sido excluído depois da venda: nesse caso o nome gravado nela é mantido.
    const selectedClient = clientes.find((c) => c.id === vendaClientId);
    if (!selectedClient && !editingVenda && clientes.length > 0) {
      alert('Selecione um cliente.');
      return;
    }
    if (!vendaProduct.trim() && !vendaProductId) {
      alert('Selecione um produto cadastrado.');
      return;
    }

    if (qty <= 0) {
      alert('Informe uma quantidade maior que zero.');
      return;
    }
    if (price <= 0) {
      alert('Informe um preço unitário maior que zero.');
      return;
    }

    // Salvar sem frete uma venda cujo frete já foi quitado faria o pagamento sumir do histórico.
    if (vendaFreightPaid && vendaFreightPayable === 'NO') {
      alert('O frete desta venda já foi pago ao motorista. Reverta o pagamento do frete antes de salvá-la sem frete.');
      return;
    }

    const savedCost = editingVenda ? storedFreightCost(editingVenda, freightRatePerTon) : undefined;
    const typedCost = typedOrStored(vendaFreightCost, savedCost);
    const newCost = typedCost === savedCost ? savedCost : roundCents(typedCost);
    const fCost = vendaFreightPayable === 'YES' ? newCost : 0;
    if (vendaFreightPayable === 'YES') {
      const paidCost = currentVenda && vendaFreightPaid ? storedFreightCost(currentVenda, freightRatePerTon) : fCost;
      const driverChanged =
        paidDriver &&
        vendaDriverLocked &&
        (paidDriver.id || vendaDriverId ? paidDriver.id !== vendaDriverId : nameKey(paidDriver.plate) !== nameKey(vendaDriverPlate));
      if (roundCents(paidCost) !== roundCents(fCost) || driverChanged) {
        alert('O frete desta venda já foi pago. Reverta o pagamento do frete antes de trocar o motorista ou o valor.');
        return;
      }
      if (!(fCost > 0)) {
        alert('Informe um valor de frete maior que zero ou escolha "Não (sem frete)".');
        return;
      }
      if (!vendaDriverPlate.trim()) {
        alert('Informe o motorista do frete, cadastrado ou avulso, ou escolha "Não (sem frete)".');
        return;
      }
    }

    const cName = selectedClient?.name || editingVenda?.clientName || 'Cliente Direto';

    const matchedProduct =
      produtos.find((p) => p.id === vendaProductId) ||
      produtos.find((p) => p.name.trim().toLowerCase() === vendaProduct.trim().toLowerCase());

    const matchedDriver =
      motoristas.find((m) => m.id === vendaDriverId) ||
      findDriverByPlateOrName(motoristas, { driverPlate: vendaDriverPlate });

    const unitOfMeasure = matchedProduct?.unitOfMeasure || editingVenda?.unitOfMeasure || 'ton';
    // Na edição, só avisa sobre o que foi alterado.
    const warning = confirmationMessage([
      qty !== Number(editingVenda?.quantity) ? quantityWarning(qty, unitOfMeasure) : null,
      vendaDate !== editingVenda?.date ? dateWarning(vendaDate) : null,
    ]);
    if (warning && !warningsAccepted) {
      setVendaSaveWarning(warning);
      return;
    }

    const driverId = matchedDriver?.id || vendaDriverId || undefined;
    let driverFields: Partial<VendaRecord> = { driverId: undefined, motoristaId: undefined, driverPlate: undefined, licensePlate: undefined };
    if (currentVenda && vendaDriverLocked) {
      const { driverId, motoristaId, driverPlate, licensePlate } = currentVenda;
      driverFields = { driverId, motoristaId, driverPlate, licensePlate };
    } else if (vendaFreightPayable === 'YES') {
      driverFields = { driverId, motoristaId: driverId, driverPlate: vendaDriverPlate.trim(), licensePlate: matchedDriver?.licensePlate || undefined };
    }

    const vendaPayload: Partial<VendaRecord> = {
      date: vendaDate,
      clientId: vendaClientId,
      clientName: cName,
      product: (vendaProduct || matchedProduct?.name || '').trim(),
      productId: vendaProductId || matchedProduct?.id || undefined,
      unitOfMeasure,
      quantity: qty,
      unitPrice: price,
      totalValue: vendaTotal,
      notes: vendaNotes,
      freightPayable: vendaFreightPayable,
      freightCost: currentVenda && vendaFreightPaid ? storedFreightCost(currentVenda, freightRatePerTon) : fCost,
      freightStatus: vendaFreightPaid ? 'PAID' : 'PENDING',
      freightPaidAt: vendaFreightPaid ? currentVenda?.freightPaidAt : undefined,
      transactionKey: currentVenda?.transactionKey,
      ...driverFields,
    };

    if (currentVenda) {
      onUpdateVenda({
        ...currentVenda,
        ...vendaPayload,
      } as VendaRecord);
    } else {
      onAddVenda(vendaPayload);
    }
    setShowVendaModal(false);
  };

  // Quitar venda (Pending -> Paid)
  const handleMarkAsPaid = (venda: VendaRecord) => {
    if (isLocked(venda.date)) {
      alert('Operação bloqueada: o registro pertence a um mês trancado no Fechamento de Ciclo.');
      return;
    }
    onToggleVendaStatus(venda.id);
  };

  // Reverter venda (Paid -> Pending)
  const handleConfirmRevert = () => {
    if (!vendaToRevert) return;
    if (isLocked(vendaToRevert.date)) {
      alert('Operação bloqueada: o registro pertence a um mês trancado no Fechamento de Ciclo.');
      setVendaToRevert(null);
      return;
    }
    onToggleVendaStatus(vendaToRevert.id);
    setVendaToRevert(null);
  };

  // Metrics: Consider all sales regardless of active subtab
  // Venda cancelada não é receita nem valor a receber.
  const totalVendaSum = vendas
    .filter((v) => v.status !== 'CANCELLED')
    .reduce((acc, v) => acc + (Number(v.totalValue) || 0), 0);
  const totalPaidVendas = vendas
    .filter((v) => v.status === 'PAID')
    .reduce((acc, v) => acc + (Number(v.totalValue) || 0), 0);
  const totalPendingVendas = vendas
    .filter((v) => v.status === 'PENDING')
    .reduce((acc, v) => acc + (Number(v.totalValue) || 0), 0);

  // Filtered sales lists by status
  const pendingVendasAll = useMemo(() => {
    return vendas.filter((v) => v.status === 'PENDING');
  }, [vendas]);

  const paidVendasAll = useMemo(() => {
    return vendas.filter((v) => v.status === 'PAID');
  }, [vendas]);

  const openPaidVendasCount = useMemo(() => {
    return paidVendasAll.filter((v) => !isMonthLocked(v.date, lockedMonths)).length;
  }, [paidVendasAll, lockedMonths]);

  // Group sales by Client for the active subtab
  const groupedClientVendas = useMemo(() => {
    return groupClientSales(vendaStatusFilter === 'PENDING' ? pendingVendasAll : paidVendasAll, vendaSearchTerm, clientes);
  }, [vendaStatusFilter, pendingVendasAll, paidVendasAll, vendaSearchTerm, clientes]);


  return {
    appSettings,
    customLogo,
    totalVendaSum,
    totalPaidVendas,
    totalPendingVendas,
    setActiveSubTab,
    activeSubTab,
    vendas,
    freightRatePerTon,
    clientes,
    setVendaStatusFilter,
    vendaStatusFilter,
    pendingVendasAll,
    paidVendasAll,
    openPaidVendasCount,
    vendaSearchTerm,
    setVendaSearchTerm,
    openVendaModal,
    groupedClientVendas,
    collapsedGroups,
    setCollapsedGroups,
    pdfNotification,
    setPdfNotification,
    toggleGroupCollapse,
    isLocked,
    handleMarkAsPaid,
    setVendaToRevert,
    onDeleteVenda,
    openClientModal,
    onDeleteClient,
    vendaToRevert,
    handleConfirmRevert,
    showClientModal,
    editingClient,
    handleSaveClientModal,
    clientName,
    setClientName,
    clientContact,
    setClientContact,
    clientNotes,
    setClientNotes,
    setShowClientModal,
    showVendaModal,
    editingVenda,
    handleSaveVendaModal,
    vendaDate,
    setVendaDate,
    vendaClientId,
    setVendaClientId,
    produtos,
    vendaProductId,
    handleVendaProductSelectChange,
    originalProductId,
    vendaTotal,
    vendaQuantity,
    handleVendaQuantityChange,
    vendaUnitPrice,
    setVendaUnitPrice,
    vendaFreightPayable,
    setVendaFreightPayable: changeFreightPayable,
    setVendaFreightCost,
    vendaFreightPaid,
    vendaDriverLocked,
    vendaSaveWarning,
    setVendaSaveWarning,
    handleConfirmVendaWarning,
    motoristas,
    vendaDriverId,
    vendaDriverPlate,
    setVendaDriverPlate,
    handleVendaDriverSelectChange,
    vendaFreightCost,
    vendaNotes,
    setVendaNotes,
    setShowVendaModal,
  };
}
