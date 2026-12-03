import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Dialog } from '../shell/Dialog';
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
  const summaryRows: [string, number][] = restoreModal
    ? [
        ['Cargas Klabin', restoreModal.summary.cargas],
        ['Depósitos Klabin', restoreModal.summary.depositos],
        ['Clientes', restoreModal.summary.clientes],
        ['Vendas', restoreModal.summary.vendas],
        ['Produtos', restoreModal.summary.produtos],
        ['Motoristas', restoreModal.summary.motoristas],
      ]
    : [];

  if (!restoreModal?.isOpen) return null;
  return (
    <Dialog
      title={restoreModal.title}
      description={restoreModal.sourceDescription}
      onCancel={() => setRestoreModal(null)}
      cancelDisabled={isRestoring}
      closeButton
      size="lg"
      bodyClassName="space-y-5"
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
      <div className="notice notice-warning">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>Restaurar este arquivo substituirá os dados atuais pelo conteúdo do backup selecionado.</span>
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
        <span className="field-label">Resumo dos dados contidos</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
          {summaryRows.map(([label, count]) => (
            <div key={label} className="flex items-center justify-between py-2 border-b border-divider">
              <span className="text-fg-secondary">{label}</span>
              <span className="tabular-nums">{count}</span>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
