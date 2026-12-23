import autoTable from 'jspdf-autotable';
import { AppSettings, CargaRecord, MotoristaRecord, VendaRecord } from '../../types';
import { formatBRL, formatDate, formatLicensePlate, formatNumber, todayIsoDate } from '../formatters';
import { findFreightGroup, getFreightGroupsByDriver } from '../freightUtils';
import { PDF_BRAND, alignToColumn, getBrandTableStyles } from '../pdfVisualStyle';

import { createBasePdfDocument, extractCompanyInfo, finalizePdfAndDownload, renderStandardHeader, sanitizePdfFilename } from './base';
// ============================================================================
// 3. PDF DE FRETES PENDENTES POR MOTORISTA
// ============================================================================
export interface GenerateDriverPendingPdfParams {
  driver: {
    id?: string;
    name?: string;
    licensePlate?: string;
    driverKey?: string;
  };
  cargas: CargaRecord[];
  vendas?: VendaRecord[];
  motoristas?: MotoristaRecord[];
  appSettings?: AppSettings;
  customLogo?: string;
}

export function generateDriverPendingPdf({
  driver,
  cargas,
  vendas = [],
  motoristas = [],
  appSettings,
  customLogo,
}: GenerateDriverPendingPdfParams): boolean {
  const driverName = (driver.name || driver.driverKey || 'Motorista').trim();
  const driverPlate = (driver.licensePlate || '').trim();

  // As mesmas linhas, na mesma ordem, do bloco de fretes pendentes da tela.
  const groups = getFreightGroupsByDriver({ Cargas: cargas, Vendas: vendas, Motoristas: motoristas, appSettings }, undefined, 'PENDING');
  // O id vem primeiro: homônimos sem placa têm o mesmo texto.
  const pendingFreights = findFreightGroup(groups, driver.id || driver.driverKey || driverPlate || driverName)?.records || [];

  if (pendingFreights.length === 0) {
    return false; // Indicating no pending freights
  }

  const companyInfo = extractCompanyInfo(appSettings, customLogo);
  const doc = createBasePdfDocument();

  // Identification (Name and Plate)
  const detailsBox: { label: string; value: string }[] = [
    { label: 'Motorista', value: driverName },
  ];
  if (driverPlate) {
    detailsBox.push({ label: 'Placa', value: formatLicensePlate(driverPlate) });
  }

  const startY = renderStandardHeader(
    doc,
    'DEMONSTRATIVO DE FRETES PENDENTES',
    companyInfo,
    detailsBox
  );

  const totalDevido = pendingFreights.reduce(
    (acc, f) => acc + (Number(f.freightCost) || 0),
    0
  );

  // Table columns: Data | Referência | Quantidade | Valor do Frete
  const tableHead = [
    ['Data', 'Referência', 'Quantidade', 'Valor do Frete'],
  ];

  const tableBody = pendingFreights.map((f) => {
    const ref = f.type === 'CARGA' ? 'Carga' : 'Venda';
    const qtdFormatted = `${formatNumber(f.tons, 2)} ton`;
    return [
      formatDate(f.date),
      ref,
      qtdFormatted,
      formatBRL(f.freightCost),
    ];
  });

  const tableFoot = [
    ['TOTAL DEVIDO', '', '', formatBRL(totalDevido)],
  ];

  autoTable(doc, {
    startY,
    head: tableHead,
    body: tableBody,
    foot: tableFoot,
    ...getBrandTableStyles(doc, 9.5),
    columnStyles: {
      0: { halign: 'center', cellWidth: 28 }, // Data
      1: { halign: 'center', cellWidth: 32 }, // Referência
      2: { halign: 'right' },                 // Quantidade
      3: { halign: 'right', cellWidth: 42 },  // Valor do Frete
    },
    didParseCell: (data) => {
      alignToColumn(data);
      if (data.section === 'foot') {
        if (data.column.index === 0) {
          data.cell.colSpan = 3;
          data.cell.styles.halign = 'right';
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 3) {
          data.cell.styles.halign = 'right';
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = PDF_BRAND.orangeDark;
        }
      }
    },
  });

  const todayIso = todayIsoDate();
  const sanitizedDriver = sanitizePdfFilename(driverName);
  const filename = `Fretes_${sanitizedDriver}_${todayIso}.pdf`;

  finalizePdfAndDownload(doc, filename, companyInfo.name);
  return true;
}
