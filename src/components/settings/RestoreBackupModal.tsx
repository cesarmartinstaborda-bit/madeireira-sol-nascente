import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Dialog } from '../shell/Dialog';
import type { RestoreSummaryRow } from '../../utils/backup/backupRestore';
import { formatDateTimeBR } from '../../utils/formatters';
import type { useSettingsController } from './useSettingsController';

type Props = {
  model: Pick<ReturnType<typeof useSettingsController>,
    'restoreModal'
    | 'setRestoreModal'
    | 'isRestoring'
    | 'handleConfirmRestore'
  >;
};

export function RestoreBackupModal({ model }: Props) {
  const { restoreModal, setRestoreModal, isRestoring, handleConfirmRestore } = model;
  if (!restoreModal?.isOpen) return null;
  return (
    <Dialog
      title={restoreModal.title}
      description={restoreModal.sourceDescription}
      onCancel={() => setRestoreModal(null)}
      cancelDisabled={isRestoring}
      closeButton
      size="lg"
      footer={
        <>
          <button type="button" onClick={() => setRestoreModal(null)} disabled={isRestoring} className="btn-secondary">
            Cancelar
          </button>
          <button type="button" onClick={handleConfirmRestore} disabled={isRestoring} className="btn-danger">
            {isRestoring ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Restaurando...</span>
              </>
            ) : (
              <span>Restaurar backup</span>
            )}
          </button>
        </>
      }
    >
      <div data-restore-modal className="space-y-5">
        <div className="notice notice-warning">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p>As coleções presentes no backup substituem os dados atuais. O que não estiver no backup continua como está.</p>
            {restoreModal.exportedAt && <p>Exportado em {formatDateTimeBR(restoreModal.exportedAt)}.</p>}
            <p>Os anexos PDF das cargas não fazem parte do backup e não são alterados.</p>
          </div>
        </div>

        {restoreModal.warnings && restoreModal.warnings.length > 0 && (
          <div className="space-y-1">
            <span className="field-label">Observações</span>
            <ul className="list-disc pl-5 space-y-0.5 text-small text-fg-secondary">
              {restoreModal.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <span className="field-label">Registros atuais e do backup</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            {restoreModal.rows.map((row) => (
              <RestoreRow key={row.key} row={row} />
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

const TREND_CLASS: Record<RestoreSummaryRow['trend'], string> = {
  zero: 'text-danger font-semibold',
  decrease: 'text-warning font-semibold',
  increase: 'text-fg',
  same: 'text-fg',
  kept: 'text-fg-secondary',
};

const formatCount = (value: number) => value.toLocaleString('pt-BR');

function RestoreRow({ row }: { row: RestoreSummaryRow }) {
  return (
    <div
      data-restore-row
      data-trend={row.trend}
      className="flex items-center justify-between gap-3 py-2 border-b border-divider"
    >
      <span className="text-fg-secondary">{row.label}</span>
      {row.backup === null ? (
        <span className={`text-small text-right ${TREND_CLASS.kept}`}>
          Não está no backup, mantido ({formatCount(row.current)})
        </span>
      ) : (
        <span className={`tabular-nums ${TREND_CLASS[row.trend]}`}>
          {formatCount(row.current)} → {formatCount(row.backup)}
        </span>
      )}
    </div>
  );
}
