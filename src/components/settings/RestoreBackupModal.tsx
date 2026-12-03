import { AlertTriangle, RefreshCw, X } from 'lucide-react';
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

  return <>{restoreModal?.isOpen && (
        <div className="modal-backdrop">
          <div role="dialog" aria-label={restoreModal.title} className="modal max-w-lg space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-fg">{restoreModal.title}</h3>
                <p className="text-fg-secondary">{restoreModal.sourceDescription}</p>
              </div>
              <button
                type="button"
                onClick={() => setRestoreModal(null)}
                disabled={isRestoring}
                aria-label="Fechar"
                className="row-action"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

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

            <div className="flex items-center justify-end gap-2">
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
            </div>
          </div>
        </div>
      )}</>;
}
