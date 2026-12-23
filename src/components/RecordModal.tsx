import React, { useState, useEffect, useRef } from 'react';
import { TableType, CargaRecord, ProdutoRecord, ClientRecord, MotoristaRecord } from '../types';
import { generateId } from '../utils/idGenerator';
import { formatBRL, formatBRLCurrencyInput, formatCurrency, formatDateBR, formatNumber, parseBRLCurrency, todayIsoDate, totalOrStored, typedOrStored } from '../utils/formatters';
import { confirmationMessage, dateWarning, findDuplicate, invoiceKey, quantityWarning } from '../utils/entryChecks';
import { findDriverByPlateOrName, findMatchedDriver, freightCostOrRate } from '../utils/freightUtils';
import { Save, AlertCircle } from 'lucide-react';
import { CargaAttachmentsSection } from './CargaAttachmentsSection';
import { ConfirmModal } from './ConfirmModal';
import { Dialog } from './shell/Dialog';
import type { CargaAttachmentHandlers } from '../hooks/useCargaAttachmentHandlers';
import { roundCents } from '../utils/maoDeObra';

interface RecordModalProps {
  isOpen: boolean;
  tableType: TableType;
  recordToEdit: any | null;
  onClose: () => void;
  onSave: (savedRecord: any) => boolean | void;
  produtos: ProdutoRecord[];
  clientes: ClientRecord[];
  motoristas: MotoristaRecord[];
  /** Cargas já lançadas: avisam nota repetida e trazem a situação atual do frete da carga em edição. */
  cargas?: CargaRecord[];
  freightRatePerTon: number;
  defaultDeductFromBalance?: boolean;
  /** Operações de anexo PDF (armazenamento local). Sem isto, o formulário não mostra a seção "Anexos". */
  attachmentHandlers?: CargaAttachmentHandlers;
  isDateLocked?: (dateStr?: string) => boolean;
}

const isLegacyProCabos = (carga: any) => [true, 'YES', 'SIM'].includes(carga?.proCabos);

const hasNoFreight = (carga: any) =>
  carga.freightPayable === false || carga.freightPayable === 'NO' || isLegacyProCabos(carga);

const isFreightPaid = (carga: any) =>
  carga?.freightStatus === 'PAID' && !hasNoFreight(carga) && Number(carga.freightCost) > 0;

/** Produto do registro no cadastro: pelo id e, nos registros antigos, pelo nome. */
const findRecordProduct = (produtos: ProdutoRecord[], record: any) => {
  const name = (record.product || '').trim().toLowerCase();
  return produtos.find((p) => p.id === record.productId) || produtos.find((p) => p.name.trim().toLowerCase() === name);
};

export const RecordModal: React.FC<RecordModalProps> = ({
  isOpen,
  tableType,
  recordToEdit,
  onClose,
  onSave,
  produtos,
  clientes,
  motoristas,
  cargas,
  freightRatePerTon,
  defaultDeductFromBalance = true,
  attachmentHandlers,
  isDateLocked,
}) => {
  const isDeposito = tableType === 'Depositos_Klabin';

  // Carga nova: o id é reservado ao abrir o formulário (e não só ao salvar) para que os PDFs
  // anexados antes de salvar já fiquem na pasta da carga que vai existir. `attachmentsSavedRef`
  // diz à seção de anexos que a carga foi salva (os PDFs ficam) ou não (a pasta reservada é apagada).
  const [draftCargaId, setDraftCargaId] = useState(() => generateId('crg'));
  const attachmentsSavedRef = useRef(false);
  useEffect(() => {
    if (isOpen) {
      attachmentsSavedRef.current = false;
      setDraftCargaId(generateId('crg'));
    }
  }, [isOpen]);

  // Common date
  const [date, setDate] = useState(() => todayIsoDate());

  // Carga fields
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [product, setProduct] = useState('');
  const [quantityTons, setQuantityTons] = useState('');
  const [valuePerTon, setValuePerTon] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [driverPlate, setDriverPlate] = useState('');
  const [driverChanged, setDriverChanged] = useState(false);
  const [freightCost, setFreightCost] = useState('');
  // O frete só acompanha as toneladas enquanto for o sugerido pela tarifa.
  const [freightIsSuggested, setFreightIsSuggested] = useState(true);
  const [deductFromBalance, setDeductFromBalance] = useState<'YES' | 'NO'>('YES');

  // Depósito fields
  const [value, setValue] = useState('10000');
  const [notes, setNotes] = useState('');

  // Pergunta "salvar mesmo assim?" aberta sobre o formulário.
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);

  const suggestedFreight = (tons: number) => formatBRLCurrencyInput(roundCents(tons * freightRatePerTon));

  // Preenche o formulário ao abrir ou ao trocar de registro. Produtos, motoristas e tarifa ficam
  // fora das dependências de propósito: eles mudam a cada sincronização da nuvem, e refazer o
  // preenchimento nessa hora apagava o que o usuário estava digitando.
  useEffect(() => {
    if (!isOpen) return;
    setConfirmMessage(null);
    setDriverChanged(false);
    setInvoiceNumber(recordToEdit?.invoiceNumber || '');
    if (recordToEdit) {
      if (recordToEdit.date) setDate(recordToEdit.date.split('T')[0]);

      // Historical product & productId resolution
      setProduct(recordToEdit.product || '');
      const matchedProd = findRecordProduct(produtos, recordToEdit);
      setSelectedProductId(matchedProd?.id || recordToEdit.productId || '');

      // Preserve historical price intact on edit
      if (recordToEdit.valuePerTon !== undefined && recordToEdit.valuePerTon !== null) {
        setValuePerTon(formatBRLCurrencyInput(recordToEdit.valuePerTon));
      } else if (matchedProd) {
        setValuePerTon(formatBRLCurrencyInput(matchedProd.referencePrice));
      } else {
        setValuePerTon('');
      }

      if (recordToEdit.quantityTons !== undefined) setQuantityTons(String(recordToEdit.quantityTons));

      // Resolve driver
      const dId = recordToEdit.driverId || recordToEdit.motoristaId || '';
      const matchedDriver = findMatchedDriver(motoristas, recordToEdit);

      setSelectedDriverId(matchedDriver?.id || dId || '');
      setDriverPlate(recordToEdit.driverPlate || (matchedDriver ? `${matchedDriver.name} / ${matchedDriver.licensePlate}` : ''));

      // Carga com motorista e sem frete continua sem frete (0). A que não tem motorista nem frete
      // mostra a tarifa, que é a sugestão para quando um motorista for escolhido.
      const suggested = suggestedFreight(parseFloat(recordToEdit.quantityTons) || 0);
      const hadDriver = Boolean(matchedDriver || dId || recordToEdit.driverPlate?.trim());
      const hadFreight = !hasNoFreight(recordToEdit) && Number(recordToEdit.freightCost ?? NaN) !== 0;
      let initialFreight = suggested;
      if (isLegacyProCabos(recordToEdit) || (hadDriver && !hadFreight)) {
        initialFreight = formatBRLCurrencyInput(0);
      } else if (hadFreight && Number(recordToEdit.freightCost) > 0) {
        initialFreight = formatBRLCurrencyInput(recordToEdit.freightCost);
      }
      setFreightCost(initialFreight);
      setFreightIsSuggested(initialFreight === suggested);
      if (recordToEdit.deductFromBalance !== undefined && recordToEdit.deductFromBalance !== null) {
        const isDeduct = recordToEdit.deductFromBalance === 'YES' || recordToEdit.deductFromBalance === true;
        setDeductFromBalance(isDeduct ? 'YES' : 'NO');
      } else {
        setDeductFromBalance('YES');
      }

      if (recordToEdit.value !== undefined) setValue(formatBRLCurrencyInput(recordToEdit.value));
      setNotes(recordToEdit.notes || '');
    } else {
      setDate(todayIsoDate());

      // Produto e toneladas começam em branco para não lançar o errado por descuido. Só vem
      // escolhido o produto que é o único ativo.
      const activeProds = produtos.filter((p) => p.status === 'ACTIVE' || !p.status);
      const only = activeProds.length === 1 ? activeProds[0] : undefined;
      setSelectedProductId(only?.id || '');
      setProduct(only?.name || '');
      setValuePerTon(only ? formatBRLCurrencyInput(only.referencePrice) : '');

      setQuantityTons('');
      setSelectedDriverId('');
      setDriverPlate('');

      setFreightCost(suggestedFreight(0));
      setFreightIsSuggested(true);
      setDeductFromBalance(defaultDeductFromBalance ? 'YES' : 'NO');
      setValue('');
      setNotes('');
    }
  }, [isOpen, recordToEdit]);

  if (!isOpen) return null;

  // Um pagamento feito com o formulário aberto (outra máquina) também trava motorista e frete.
  const savedCarga: any = recordToEdit && (cargas?.find((c) => c.id === recordToEdit.id) || recordToEdit);
  const freightPaid = !isDeposito && isFreightPaid(savedCarga);
  const legacyProCabos = isLegacyProCabos(savedCarga);
  const hadFreight =
    Boolean(savedCarga) &&
    !hasNoFreight(savedCarga) &&
    freightCostOrRate(savedCarga.freightCost, Number(savedCarga.quantityTons) || 0, freightRatePerTon) > 0;
  const originalProductId = recordToEdit ? findRecordProduct(produtos, recordToEdit)?.id || recordToEdit.productId : undefined;

  const tons = parseFloat(quantityTons) || 0;
  const vPerTon = typedOrStored(valuePerTon, recordToEdit?.valuePerTon) || 0;
  const totalVal = totalOrStored(
    tons,
    vPerTon,
    recordToEdit && (selectedProductId || undefined) === (originalProductId || undefined) && { quantity: recordToEdit.quantityTons, price: recordToEdit.valuePerTon, total: recordToEdit.totalValue }
  );

  // Handle explicit product selection change - auto-populate suggested reference price
  const handleProductSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newProdId = e.target.value;
    setSelectedProductId(newProdId);
    const selectedProd = produtos.find((p) => p.id === newProdId);
    if (newProdId && newProdId === originalProductId && Number(recordToEdit.valuePerTon) > 0) {
      // De volta ao produto do registro: valem o nome e o preço gravados nele.
      setProduct(recordToEdit.product || selectedProd?.name || '');
      setValuePerTon(formatBRLCurrencyInput(recordToEdit.valuePerTon));
    } else if (selectedProd) {
      setProduct(selectedProd.name);
      setValuePerTon(formatBRLCurrencyInput(selectedProd.referencePrice));
    } else {
      setProduct('');
      setValuePerTon('');
    }
  };

  // Handle driver selection change
  const handleDriverSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const driverId = e.target.value;
    setSelectedDriverId(driverId);
    setDriverChanged(true);
    const matched = motoristas.find((m) => m.id === driverId);
    if (matched) {
      setDriverPlate(`${matched.name} / ${matched.licensePlate}`);
    } else {
      setDriverPlate('');
    }
  };

  const handleDriverPlateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDriverPlate(e.target.value);
    setDriverChanged(true);
  };

  // Recalculate freight cost suggestion on quantity change
  const handleQuantityChange = (val: string) => {
    setQuantityTons(val);
    if (freightIsSuggested && !freightPaid) setFreightCost(suggestedFreight(parseFloat(val) || 0));
  };

  // Available products: active ones, plus the inactive product of the record being edited
  const activeProducts = produtos.filter((p) => p.status === 'ACTIVE' || !p.status);
  const displayProducts = [...activeProducts];
  if (recordToEdit) {
    const cur = produtos.find((p) => p.id === originalProductId);
    if (cur && cur.status === 'INACTIVE' && !displayProducts.some((p) => p.id === cur.id)) {
      displayProducts.push(cur);
    }
  }

  // Available drivers: active ones, plus the currently selected inactive driver if editing
  const activeDrivers = motoristas.filter((m) => m.status === 'ACTIVE' || !m.status);
  const displayDrivers = [...activeDrivers];
  if (recordToEdit && selectedDriverId) {
    const cur = motoristas.find((m) => m.id === selectedDriverId);
    if (cur && cur.status === 'INACTIVE' && !displayDrivers.some((m) => m.id === cur.id)) {
      displayDrivers.push(cur);
    }
  }

  // O frete da carga depende de haver motorista (cadastrado ou avulso). A carga que já tinha frete
  // continua mostrando o valor sem motorista, para ele nunca ser apagado sem o usuário ver.
  const hasDriver = Boolean(selectedDriverId || driverPlate.trim());
  const hasFreight = hasDriver || hadFreight;

  // Com `confirmed`, o usuário já respondeu "Salvar mesmo assim" aos avisos; as validações valem de novo.
  const saveRecord = (confirmed: boolean) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      alert('Informe uma data válida.');
      return;
    }
    // Na edição, só o campo que mudou gera aviso.
    const suspiciousDate = date !== recordToEdit?.date?.split('T')[0] ? dateWarning(date) : null;

    if (isDeposito) {
      const depVal = parseBRLCurrency(value);
      if (isNaN(depVal) || depVal <= 0) {
        alert('Informe um valor de depósito válido.');
        return;
      }
      const question = confirmed ? null : confirmationMessage([suspiciousDate]);
      if (question) {
        setConfirmMessage(question);
        return;
      }
      const success = onSave({
        id: recordToEdit?.id || generateId('dep'),
        date,
        value: depVal,
        notes: notes.trim(),
      });
      if (success !== false) {
        onClose();
      }
    } else {
      // Product is strictly mandatory for Cargas
      if (!product.trim() && !selectedProductId) {
        alert('Selecione um produto de madeira cadastrado antes de salvar a carga.');
        return;
      }

      // Salvar sem frete (sem motorista) uma carga cujo frete já foi quitado
      // faria o pagamento sumir do histórico do motorista.
      if (freightPaid && !hasDriver) {
        alert('O frete desta carga já foi pago ao motorista. Reverta o pagamento do frete antes de salvá-la sem motorista.');
        return;
      }
      const typedFreight = typedOrStored(freightCost, recordToEdit?.freightCost);
      const freightChanged = formatBRLCurrencyInput(typedFreight) !== formatBRLCurrencyInput(savedCarga?.freightCost);
      if (freightPaid && (driverChanged || freightChanged)) {
        alert('O frete desta carga já foi pago. Reverta o pagamento antes de mudar o motorista ou o valor do frete.');
        return;
      }

      if (tons <= 0) {
        alert('Informe uma quantidade em toneladas maior que zero.');
        return;
      }
      if (vPerTon <= 0) {
        alert('Informe um valor por tonelada maior que zero.');
        return;
      }
      if (hasFreight && !legacyProCabos && !(typedFreight >= 0)) {
        alert('Informe um valor de frete válido. Para uma carga sem frete, digite 0.');
        return;
      }
      if (!hasDriver && hadFreight && typedFreight > 0) {
        alert('Informe o motorista do frete, cadastrado ou avulso. Para uma carga sem frete, digite 0 no custo do frete.');
        return;
      }
      const fCost = hasFreight && !legacyProCabos ? typedFreight : 0;

      // Extract driver info if selected
      const matchedDriver =
        motoristas.find((m) => m.id === selectedDriverId) ||
        findDriverByPlateOrName(motoristas, { driverPlate });

      const matchedProduct =
        produtos.find((p) => p.id === selectedProductId) ||
        produtos.find((p) => p.name.trim().toLowerCase() === product.trim().toLowerCase());

      const invoice = invoiceNumber.trim();
      const sameInvoice =
        invoice !== (recordToEdit?.invoiceNumber || '').trim()
          ? findDuplicate(cargas, invoice, (c) => c.invoiceNumber, recordToEdit?.id, invoiceKey)
          : undefined;
      const question = confirmed
        ? null
        : confirmationMessage([
            tons !== Number(recordToEdit?.quantityTons) ? quantityWarning(tons, matchedProduct?.unitOfMeasure) : null,
            suspiciousDate,
            sameInvoice &&
              `Já existe uma carga com a nota ${invoice}, de ${formatDateBR(sameInvoice.date)}, com ${formatNumber(sameInvoice.quantityTons, 2)} toneladas.`,
          ]);
      if (question) {
        setConfirmMessage(question);
        return;
      }

      const success = onSave({
        id: recordToEdit?.id || draftCargaId,
        date,
        invoiceNumber: invoice,
        supplier: recordToEdit?.supplier || 'Klabin',
        supplierCnpj: recordToEdit?.supplierCnpj || '',
        product: (product || matchedProduct?.name || '').trim(),
        productId: selectedProductId || matchedProduct?.id || undefined,
        unitOfMeasure: matchedProduct?.unitOfMeasure || 'ton',
        quantityTons: tons,
        valuePerTon: vPerTon,
        totalValue: totalVal,
        driverPlate: (driverPlate || (matchedDriver ? `${matchedDriver.name} / ${matchedDriver.licensePlate}` : '')).trim(),
        licensePlate: matchedDriver?.licensePlate || undefined,
        driverId: matchedDriver?.id || selectedDriverId || undefined,
        motoristaId: matchedDriver?.id || selectedDriverId || undefined,
        freightPayable: fCost > 0 ? 'YES' : 'NO',
        freightCost: fCost,
        // As chaves vazias ficam: é o que apaga na nuvem um pagamento antigo de carga sem frete pago.
        freightStatus: 'PENDING',
        freightPaidAt: undefined,
        transactionKey: undefined,
        // Frete pago: motorista, valor e dados do pagamento seguem exatamente como estão gravados.
        ...(freightPaid && {
          driverPlate: savedCarga.driverPlate,
          licensePlate: savedCarga.licensePlate,
          driverId: savedCarga.driverId,
          motoristaId: savedCarga.motoristaId,
          freightCost: savedCarga.freightCost,
          freightStatus: 'PAID',
          freightPaidAt: savedCarga.freightPaidAt,
          transactionKey: savedCarga.transactionKey,
        }),
        ...(legacyProCabos && { proCabos: savedCarga.proCabos }),
        deductFromBalance,
        notes: notes.trim(),
      });

      if (success !== false) {
        attachmentsSavedRef.current = true;
        onClose();
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveRecord(false);
  };

  return (
    <Dialog
      title={
        isDeposito
          ? recordToEdit
            ? 'Editar depósito Klabin'
            : 'Novo depósito Klabin'
          : recordToEdit
          ? 'Editar carga de madeira'
          : 'Nova carga de madeira'
      }
      onCancel={onClose}
      closeButton
      size="lg"
      onSubmit={handleSubmit}
      bodyClassName="space-y-4"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!isDeposito && displayProducts.length === 0}
            className="btn-primary"
          >
            <Save className="w-4 h-4" />
            <span>{isDeposito ? 'Salvar Depósito' : 'Salvar Carga'}</span>
          </button>
        </>
      }
    >
      <div>
        <label className="field-label">
          {isDeposito ? 'Data do Depósito *' : 'Data do Lançamento *'}
        </label>
        <input
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="field field-date"
        />
      </div>

      {isDeposito ? (
        <>
          <div>
            <label htmlFor="deposit-value" className="field-label">Valor do Depósito (R$) *</label>
            <input
              id="deposit-value"
              type="text"
              inputMode="decimal"
              required
              placeholder="0,00"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="field"
            />
          </div>

          <div>
            <label className="field-label">Observações / Comprovante</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Informações adicionais de adiantamento Klabin"
              className="field"
            />
          </div>
        </>
      ) : (
        <>
          <div>
            <label htmlFor="carga-invoice" className="field-label">Nota fiscal</label>
            <input
              id="carga-invoice"
              type="text"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Opcional"
              className="field"
            />
          </div>

          <div>
            <label className="field-label">Produto de Madeira *</label>
            {displayProducts.length === 0 ? (
              <div className="notice notice-warning">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">Nenhum produto ativo cadastrado.</p>
                  <p className="mt-0.5">
                    Cadastre um produto no Catálogo de Produtos antes de lançar uma carga.
                  </p>
                </div>
              </div>
            ) : (
              <select
                required
                value={selectedProductId}
                onChange={handleProductSelectChange}
                className="field field-select"
              >
                {!selectedProductId && <option value="">Selecione um produto...</option>}
                {displayProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name.trim()}{p.status === 'INACTIVE' ? ' (inativo)' : ''}, {formatBRL(p.referencePrice)}/{p.unitOfMeasure || 'ton'}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="field-label">Quantidade (Toneladas) *</label>
              <input
                type="number"
                step="any"
                required
                value={quantityTons}
                onChange={(e) => handleQuantityChange(e.target.value)}
                className="field"
              />
            </div>

            <div>
              <label className="field-label">Valor por Tonelada (R$) *</label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={valuePerTon}
                onChange={(e) => setValuePerTon(e.target.value)}
                className="field"
              />
            </div>
          </div>

          {/* Total Calculated Preview */}
          <div className="notice justify-between">
            <span>Total da Carga (Qtd × R$/Ton):</span>
            <span className="font-semibold text-fg">
              {formatCurrency(totalVal)}
            </span>
          </div>

          {freightPaid && (
            <div className="notice notice-warning">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Frete já pago. Reverta o pagamento antes de mudar o motorista ou o valor do frete.</span>
            </div>
          )}

          <div>
            <label htmlFor="carga-driver" className="field-label">Motorista do Transporte</label>
            {displayDrivers.length === 0 ? (
              <input
                id="carga-driver"
                type="text"
                value={driverPlate}
                disabled={freightPaid}
                onChange={handleDriverPlateChange}
                placeholder="Ex: João Silva / ABC-1234"
                className="field"
              />
            ) : (
              <div className="space-y-2">
                <select
                  id="carga-driver"
                  value={selectedDriverId}
                  disabled={freightPaid}
                  onChange={handleDriverSelectChange}
                  className="field field-select"
                >
                  <option value="">Selecione um motorista cadastrado...</option>
                  {selectedDriverId && !displayDrivers.some((d) => d.id === selectedDriverId) && (
                    <option value={selectedDriverId}>{driverPlate || 'Motorista'} (sem cadastro)</option>
                  )}
                  {displayDrivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}, placa: {d.licensePlate} {d.status === 'INACTIVE' ? '(inativo)' : ''}
                    </option>
                  ))}
                </select>
                {!selectedDriverId && (
                  <input
                    type="text"
                    value={driverPlate}
                    disabled={freightPaid}
                    onChange={handleDriverPlateChange}
                    placeholder="Ou digite Motorista / Placa avulsa..."
                    className="field"
                  />
                )}
              </div>
            )}
          </div>

          {hasFreight && (
            <div>
              <label htmlFor="carga-freight" className="field-label">Custo Frete (R$)</label>
              <input
                id="carga-freight"
                type="text"
                inputMode="decimal"
                value={freightCost}
                disabled={freightPaid || legacyProCabos}
                onChange={(e) => {
                  setFreightCost(e.target.value);
                  setFreightIsSuggested(false);
                }}
                className="field"
              />
            </div>
          )}

          <div>
            <label className="field-label">Abater do Saldo Klabin?</label>
            <select
              value={deductFromBalance}
              onChange={(e) => setDeductFromBalance(e.target.value as any)}
              className="field field-select"
            >
              <option value="YES">SIM (Diminui o Saldo Klabin)</option>
              <option value="NO">NÃO (Não Altera Saldo)</option>
            </select>
          </div>

          <div>
            <label className="field-label">Observações</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas sobre a carga"
              className="field"
            />
          </div>

          {/* Static Fornecedor Info */}
          <div className="notice justify-between">
            <span>Fornecedor</span>
            <span className="text-fg font-medium">Klabin</span>
          </div>

          {attachmentHandlers && (
            <CargaAttachmentsSection
              key={recordToEdit?.id || draftCargaId}
              cargaId={recordToEdit?.id || draftCargaId}
              isNewCarga={!recordToEdit}
              date={date}
              locked={Boolean(isDateLocked && isDateLocked(date))}
              handlers={attachmentHandlers}
              savedRef={attachmentsSavedRef}
            />
          )}
        </>
      )}

      <ConfirmModal
        isOpen={confirmMessage !== null}
        title="Confira antes de salvar"
        message={confirmMessage || ''}
        confirmLabel="Salvar mesmo assim"
        tone="primary"
        onClose={() => setConfirmMessage(null)}
        onConfirm={() => {
          setConfirmMessage(null);
          saveRecord(true);
        }}
      />
    </Dialog>
  );
};
