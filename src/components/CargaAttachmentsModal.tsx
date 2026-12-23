import React, { useRef } from 'react';
import { CargaRecord } from '../types';
import type { CargaAttachmentHandlers } from '../hooks/useCargaAttachmentHandlers';
import { formatDateBR, formatNumber } from '../utils/formatters';
import { CargaAttachmentsSection } from './CargaAttachmentsSection';
import { Dialog } from './shell/Dialog';

interface CargaAttachmentsModalProps {
  carga: CargaRecord;
  /** Competência da carga trancada: listar, abrir e exportar seguem liberados; adicionar e excluir não. */
  locked: boolean;
  handlers: CargaAttachmentHandlers;
  onClose: () => void;
}

/**
 * Janela "Anexos da carga", aberta pelo clipe da tabela. Reaproveita a seção do formulário de
 * carga e é o único caminho para ver os PDFs de uma carga de mês trancado, cujo formulário de
 * edição não abre.
 */
export const CargaAttachmentsModal: React.FC<CargaAttachmentsModalProps> = ({ carga, locked, handlers, onClose }) => {
  const savedRef = useRef(true); // carga já existe: nada a descartar ao fechar

  return (
    <Dialog
      title="Anexos da carga"
      description={
        <span className="text-small">
          {formatDateBR(carga.date)} · {carga.product || '-'} · {formatNumber(carga.quantityTons, 2)} t
        </span>
      }
      onCancel={onClose}
      closeButton
      size="lg"
      footer={<button type="button" onClick={onClose} className="btn-secondary">Fechar</button>}
    >
      <CargaAttachmentsSection
        cargaId={carga.id}
        isNewCarga={false}
        date={carga.date}
        locked={locked}
        handlers={handlers}
        savedRef={savedRef}
      />
    </Dialog>
  );
};
