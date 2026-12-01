import autoTable from 'jspdf-autotable';
import { AppSettings, MaoDeObraTicketRecord } from '../../types';
import { formatBRL, formatDate } from '../formatters';
import { buildOpenTicketsReport } from '../maoDeObra';
import { PDF_BRAND, getBrandTableStyles } from '../pdfVisualStyle';
import { createBasePdfDocument, extractCompanyInfo, finalizePdfAndDownload, renderStandardHeader } from './base';

/** PDF só dos lançamentos de mão de obra em aberto. Devolve `false` quando não há nenhum. */
export function generateMaoDeObraOpenPdf(tickets: MaoDeObraTicketRecord[], appSettings?: AppSettings): boolean {
  const report = buildOpenTicketsReport(tickets);
  if (report.rows.length === 0) return false;

  const companyInfo = extractCompanyInfo(appSettings);
  const doc = createBasePdfDocument();
  const startY = renderStandardHeader(doc, 'MÃO DE OBRA — LANÇAMENTOS EM ABERTO', companyInfo, []);

  autoTable(doc, {
    startY,
    head: [['Data', 'Ticket', 'Toneladas', 'Valor']],
    body: report.rows.map((r) => [formatDate(r.date), r.ticket || '—', r.tonsText, formatBRL(r.totalValue)]),
    foot: [['TOTAL A RECEBER', '', report.tonsText, formatBRL(report.total)]],
    ...getBrandTableStyles(doc, 9.5),
    columnStyles: {
      0: { halign: 'left', cellWidth: 28 },
      1: { halign: 'left' },
      2: { halign: 'right', cellWidth: 30 },
      3: { halign: 'right', cellWidth: 38 },
    },
    didParseCell: (data) => {
      if (data.section === 'foot') {
        data.cell.styles.fontStyle = 'bold';
        if (data.column.index === 3) data.cell.styles.textColor = PDF_BRAND.orangeDark;
      }
    },
  });

  finalizePdfAndDownload(doc, `Mao_de_Obra_em_aberto_${new Date().toISOString().slice(0, 10)}.pdf`, companyInfo.name);
  return true;
}
