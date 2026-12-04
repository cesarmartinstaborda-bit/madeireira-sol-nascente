import { Edit2, Trash2 } from 'lucide-react';
import type { useSalesController } from './useSalesController';

type Props = {
  model: Pick<ReturnType<typeof useSalesController>,
    'activeSubTab'
    | 'openClientModal'
    | 'clientes'
    | 'onDeleteClient'
  >;
};

export function ClientsPanel({ model }: Props) {
  const { activeSubTab, openClientModal, clientes, onDeleteClient } = model;
  if (activeSubTab !== 'CLIENTS') return null;
  return (
    <div className="sheet overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr className="table-head">
            <th>Nome / razão social</th>
            <th>Contato / telefone</th>
            <th>Observações</th>
            <th className="center cell-actions">Ações</th>
          </tr>
        </thead>
        <tbody>
          {clientes.length === 0 ? (
            <tr>
              <td colSpan={4} className="cell-empty">
                Nenhum cliente cadastrado.
              </td>
            </tr>
          ) : (
            clientes.map((c) => (
              <tr key={c.id} className="table-row">
                <td><span className="cell-clamp-2 cell-clamp-wide" title={c.name}>{c.name}</span></td>
                <td className={c.contact ? undefined : 'cell-secondary'}>{c.contact || '-'}</td>
                <td className="cell-fill cell-secondary"><span className="cell-clamp-2" title={c.notes || undefined}>{c.notes || '-'}</span></td>
                <td className="center cell-actions">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => openClientModal(c)} className="row-action" title="Editar cliente">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => onDeleteClient(c.id)} className="row-action" title="Excluir cliente">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
