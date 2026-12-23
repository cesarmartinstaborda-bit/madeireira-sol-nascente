import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** Diálogos abertos, do mais antigo ao mais recente: só o último responde a Tab, Escape e foco. */
const openDialogs: HTMLElement[] = [];

const isTabbable = (el: HTMLElement) => {
  if (el.tabIndex < 0 || el.closest('[inert]')) return false;
  // checkVisibility existe no Chromium (o jsdom não calcula layout e não tem o método).
  const check = (el as HTMLElement & { checkVisibility?: () => boolean }).checkVisibility;
  return typeof check !== 'function' || check.call(el);
};

const tabbablesIn = (root: Element | null) =>
  root ? Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isTabbable) : [];

/** Foco inicial: primeiro controle do corpo; sem controle no corpo, o primeiro do rodapé (Cancelar). */
const focusInitial = (dialog: HTMLElement) => {
  const target =
    tabbablesIn(dialog.querySelector('.modal-body'))[0] ??
    tabbablesIn(dialog.querySelector('.modal-footer'))[0] ??
    dialog;
  target.focus();
};

export interface DialogProps {
  title: React.ReactNode;
  /** Texto de apoio abaixo do título; vira a descrição acessível do diálogo. */
  description?: React.ReactNode;
  /** Ícone à esquerda do título. */
  icon?: React.ReactNode;
  /** Mesmo efeito do botão Cancelar: chamado pelo Escape e pelo X do canto. */
  onCancel: () => void;
  /** Cancelar desabilitado (por exemplo, durante uma restauração): Escape e X também ficam sem efeito. */
  cancelDisabled?: boolean;
  /** Mostra o X no canto do cabeçalho. */
  closeButton?: boolean;
  /** Largura máxima: max-w-sm, max-w-md ou max-w-lg. */
  size?: 'sm' | 'md' | 'lg';
  /** Com onSubmit, corpo e rodapé ficam dentro de um formulário. */
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void;
  bodyClassName?: string;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}

const SIZE_CLASS = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg' } as const;

/**
 * Base de todos os diálogos do app: fundo escurecido, cabeçalho e rodapé fixos e
 * só o corpo rolando. Prende o foco (Tab e Shift+Tab ficam dentro), fecha com
 * Escape fazendo o mesmo que Cancelar e devolve o foco a quem abriu ao fechar.
 */
export const Dialog: React.FC<DialogProps> = ({
  title,
  description,
  icon,
  onCancel,
  cancelDisabled = false,
  closeButton = false,
  size = 'md',
  onSubmit,
  bodyClassName,
  footer,
  children,
}) => {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  // Lido na renderização, antes de qualquer foco mudar para dentro do diálogo.
  const [opener] = useState(() => (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null));
  const cancelRef = useRef({ onCancel, cancelDisabled });
  cancelRef.current = { onCancel, cancelDisabled };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    openDialogs.push(dialog);
    if (!dialog.contains(document.activeElement)) focusInitial(dialog);

    const isTop = () => openDialogs[openDialogs.length - 1] === dialog;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTop() || event.defaultPrevented) return;
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        if (!cancelRef.current.cancelDisabled) cancelRef.current.onCancel();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = tabbablesIn(dialog);
      const active = document.activeElement;
      const inside = active instanceof Node && dialog.contains(active) && active !== dialog;
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
      } else if (event.shiftKey && (!inside || active === items[0])) {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (!event.shiftKey && (!inside || active === items[items.length - 1])) {
        event.preventDefault();
        items[0].focus();
      }
    };

    // Foco que escapa por outro caminho (clique, código) volta para o diálogo.
    const onFocusIn = (event: FocusEvent) => {
      if (isTop() && event.target instanceof Node && !dialog.contains(event.target)) focusInitial(dialog);
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      const index = openDialogs.indexOf(dialog);
      if (index >= 0) openDialogs.splice(index, 1);
      if (opener && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  const body = <div className={bodyClassName ? `modal-body ${bodyClassName}` : 'modal-body'}>{children}</div>;
  const footerNode = footer ? <div className="modal-footer">{footer}</div> : null;

  const node = (
    <div className="modal-backdrop">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`modal ${SIZE_CLASS[size]}`}
      >
        <div className="modal-header">
          {icon}
          <div className="modal-heading">
            <h3 id={titleId} className="text-lg font-semibold text-fg">{title}</h3>
            {description && <p id={descriptionId} className="text-fg-secondary">{description}</p>}
          </div>
          {closeButton && (
            <button type="button" onClick={onCancel} disabled={cancelDisabled} aria-label="Fechar" className="row-action">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        {onSubmit ? (
          <form onSubmit={onSubmit} className="modal-form">
            {body}
            {footerNode}
          </form>
        ) : (
          <>
            {body}
            {footerNode}
          </>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
};
