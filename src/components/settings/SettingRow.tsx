import React from 'react';

interface SettingRowProps {
  label: React.ReactNode;
  description?: React.ReactNode;
  /** Liga o rótulo ao controle (vira <label htmlFor>). */
  htmlFor?: string;
  /** Campo largo: o controle fica abaixo do rótulo. */
  stack?: boolean;
  children?: React.ReactNode;
}

/** Linha de configuração: rótulo e descrição à esquerda, controle à direita (ou abaixo). */
export const SettingRow: React.FC<SettingRowProps> = ({ label, description, htmlFor, stack, children }) => (
  <div className={`setting-row${stack ? ' setting-row-stack' : ''}`}>
    <div className="setting-text">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="setting-label cursor-pointer">{label}</label>
      ) : (
        <span className="setting-label">{label}</span>
      )}
      {description && <span className="setting-desc">{description}</span>}
    </div>
    {children}
  </div>
);

/** Alternador base (role="switch"). */
export const Switch: React.FC<{ id: string; checked: boolean; onChange: (next: boolean) => void }> = ({
  id,
  checked,
  onChange,
}) => (
  <button type="button" id={id} role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="switch">
    <span className="switch-thumb" />
  </button>
);

/** Mensagem de retorno de um painel: sucesso em texto secundário, erro no token de erro. */
export const SettingFeedback: React.FC<{ message?: string | null; error?: boolean }> = ({ message, error }) =>
  message ? (
    <p role={error ? 'alert' : 'status'} className={`text-small ${error ? 'font-medium text-danger' : 'text-fg-secondary'}`}>
      {message}
    </p>
  ) : null;
