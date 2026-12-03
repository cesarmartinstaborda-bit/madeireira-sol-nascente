import { Dialog } from '../shell/Dialog';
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
  if (!showClientModal) return null;
  return (
    <Dialog
      title={editingClient ? 'Editar cliente' : 'Cadastrar novo cliente'}
      onCancel={() => setShowClientModal(false)}
      onSubmit={handleSaveClientModal}
      bodyClassName="space-y-4"
      footer={
        <>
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
        </>
      }
    >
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
    </Dialog>
  );
}
