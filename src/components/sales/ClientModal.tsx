import { createPortal } from 'react-dom';
import type { useSalesController } from './useSalesController';

type Props = {
  model: Pick<ReturnType<typeof useSalesController>,
    'showClientModal'
    | 'editingClient'
    | 'handleSaveClientModal'
    | 'clientName'
    | 'setClientName'
    | 'clientContact'
    | 'setClientContact'
    | 'clientNotes'
    | 'setClientNotes'
    | 'setShowClientModal'
  >;
};

export function ClientModal({ model }: Props) {
  const {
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
  } = model;
  return <>{showClientModal && typeof document !== 'undefined' && createPortal(
        <div className="modal-backdrop">
          <div className="modal max-w-md">
            <h3 className="text-lg font-semibold text-fg mb-5">
              {editingClient ? 'Editar cliente' : 'Cadastrar novo cliente'}
            </h3>
            <form onSubmit={handleSaveClientModal} className="space-y-4">
              <div>
                <label className="field-label">Nome / Razão Social *</label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ex: Madeireira Vale do Sol"
                  className="field"
                />
              </div>

              <div>
                <label className="field-label">Contato / Telefone</label>
                <input
                  type="text"
                  value={clientContact}
                  onChange={(e) => setClientContact(e.target.value)}
                  placeholder="Ex: (42) 99911-2233"
                  className="field"
                />
              </div>

              <div>
                <label className="field-label">Observações</label>
                <textarea
                  rows={2}
                  value={clientNotes}
                  onChange={(e) => setClientNotes(e.target.value)}
                  placeholder="Anotações sobre faturamento ou prazos"
                  className="field"
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowClientModal(false)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                >
                  Salvar Cliente
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}</>;
}
