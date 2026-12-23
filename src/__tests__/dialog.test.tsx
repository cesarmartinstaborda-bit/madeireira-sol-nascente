import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from '../components/shell/Dialog';
import { ConfirmModal } from '../components/ConfirmModal';

afterEach(cleanup);

const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab', shiftKey });
const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

/** Tela mínima: um botão atrás do diálogo abre um formulário com dois campos, Cancelar e Salvar. */
function Tela({ onCancel = () => {}, cancelDisabled = false }: { onCancel?: () => void; cancelDisabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const close = () => {
    onCancel();
    setOpen(false);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Abrir</button>
      <button type="button">Atrás do diálogo</button>
      {open && (
        <Dialog
          title="Nova carga"
          onCancel={close}
          cancelDisabled={cancelDisabled}
          closeButton
          onSubmit={(e) => { e.preventDefault(); setOpen(false); }}
          footer={
            <>
              <button type="button" onClick={close} disabled={cancelDisabled}>Cancelar</button>
              <button type="submit">Salvar</button>
            </>
          }
        >
          <input aria-label="Data" />
          <input aria-label="Quantidade" />
        </Dialog>
      )}
    </>
  );
}

const abrir = () => {
  const opener = screen.getByRole('button', { name: 'Abrir' });
  opener.focus();
  fireEvent.click(opener);
  return opener;
};

describe('Dialog', () => {
  it('tem role dialog, aria-modal e o título como nome acessível', () => {
    render(<Tela />);
    abrir();
    const dialog = screen.getByRole('dialog', { name: 'Nova carga' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
  });

  it('põe o foco inicial no primeiro campo do corpo, não no X do cabeçalho', () => {
    render(<Tela />);
    abrir();
    expect(document.activeElement).toBe(screen.getByLabelText('Data'));
  });

  it('prende Tab e Shift+Tab dentro do diálogo', () => {
    render(<Tela />);
    abrir();
    const fechar = screen.getByRole('button', { name: 'Fechar' });
    const salvar = screen.getByRole('button', { name: 'Salvar' });

    salvar.focus();
    tab();
    expect(document.activeElement).toBe(fechar);

    tab(true);
    expect(document.activeElement).toBe(salvar);

    // Foco que fugiu para trás do diálogo volta para dentro.
    screen.getByRole('button', { name: 'Atrás do diálogo' }).focus();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  });

  it('Escape faz o mesmo que Cancelar e devolve o foco a quem abriu', () => {
    const onCancel = vi.fn();
    render(<Tela onCancel={onCancel} />);
    const opener = abrir();
    escape();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('devolve o foco a quem abriu também ao salvar', () => {
    render(<Tela />);
    const opener = abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('com Cancelar desabilitado, Escape não fecha', () => {
    const onCancel = vi.fn();
    render(<Tela onCancel={onCancel} cancelDisabled />);
    abrir();
    escape();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('põe cabeçalho, corpo que rola e rodapé de ações em partes separadas', () => {
    render(<Tela />);
    abrir();
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('.modal-header h3')?.textContent).toBe('Nova carga');
    expect(dialog.querySelector('.modal-form > .modal-body input')).not.toBeNull();
    expect(dialog.querySelector('.modal-form > .modal-footer button[type="submit"]')?.textContent).toBe('Salvar');
  });
});

describe('ConfirmModal', () => {
  it('começa em Cancelar e fecha com Escape sem confirmar', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmModal isOpen title="Excluir carga?" message="Não dá para desfazer." onClose={onClose} onConfirm={onConfirm} />);
    expect(screen.getByRole('dialog', { name: 'Excluir carga?' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' }));
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
