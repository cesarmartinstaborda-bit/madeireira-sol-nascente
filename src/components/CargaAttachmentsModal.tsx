import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { CargaRecord } from '../types';
import type { CargaAttachmentHandlers } from '../hooks/useCargaAttachmentHandlers';
import { formatDateBR, formatNumber } from '../utils/formatters';
import { CargaAttachmentsSection } from './CargaAttachmentsSection';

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

  const node = (
    <div className="modal-backdrop">
      <div
        role="dialog"
        aria-label="Anexos da carga"
        className="modal max-w-lg"
      >
        <div className="flex items-start justify-between mb-5">
          <div>
            <h3 className="text-lg font-semibold text-fg">Anexos da carga</h3>
            <p className="text-small text-fg-secondary mt-0.5">
              {formatDateBR(carga.date)} · {carga.product || '-'} · {formatNumber(carga.quantityTons, 2)} t
            </p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="row-action">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <CargaAttachmentsSection
            cargaId={carga.id}
            isNewCarga={false}
            date={carga.date}
            locked={locked}
            handlers={handlers}
            savedRef={savedRef}
          />
        </div>

        <div className="pt-4 mt-4 flex justify-end">
          <button type="button" onClick={onClose} className="btn-secondary">Fechar</button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
};
