import React from 'react';
import { KlabinDatabase } from '../types';
import { downloadConsolidatedReportPdf } from '../utils/consolidatedReportPdf';

/** Cápsula do Painel que baixa o relatório consolidado em PDF. */
export const ReportPdfButton: React.FC<{ database: KlabinDatabase }> = ({ database }) => {
  const handleClick = () => {
    try {
      downloadConsolidatedReportPdf(database);
    } catch (err) {
      console.error('[Relatório PDF] Erro ao gerar:', err);
      alert('Não foi possível gerar o relatório em PDF. Tente novamente.');
    }
  };

  return (
    <button type="button" onClick={handleClick} className="capsule floating-surface" title="Baixar o relatório consolidado em PDF">
      Relatório PDF
    </button>
  );
};
