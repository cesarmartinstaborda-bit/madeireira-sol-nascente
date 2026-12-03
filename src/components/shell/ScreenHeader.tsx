import React from 'react';

export interface StatItem {
  label: string;
  /** Valor já formatado (por exemplo, formatCurrency). O prefixo "R$" é separado só na exibição. */
  value: string;
  size: 'lg' | 'md';
  testId?: string;
}

// Separa sinal, "R$" e o restante sem alterar o texto: sign + "R$" + rest === value.
const CURRENCY = /^(-?)(R\$)([\s\S]*)$/;

const StatValue: React.FC<{ value: string; size: StatItem['size']; testId?: string }> = ({ value, size, testId }) => {
  const match = CURRENCY.exec(value);
  return (
    <div className={size === 'lg' ? 'stat-value' : 'stat-value-sm'} data-testid={testId}>
      {match ? (
        <>
          {match[1]}
          <span className="stat-prefix">{match[2]}</span>
          {match[3]}
        </>
      ) : (
        value
      )}
    </div>
  );
};

/** Números de destaque da tela: rótulo acima, sem cartão e sem ícone. */
export const StatGroup: React.FC<{ items: StatItem[] }> = ({ items }) => (
  <div className="stat-group">
    {items.map((item) => (
      <div key={item.label} className="stat">
        <span className="stat-label">{item.label}</span>
        <StatValue value={item.value} size={item.size} testId={item.testId} />
      </div>
    ))}
  </div>
);

/**
 * Cabeçalho de tela: título, subtítulo opcional, números de destaque opcionais e
 * uma linha secundária opcional (números que não cabem nos três do destaque).
 */
export const ScreenHeader: React.FC<{ title: string; subtitle?: string; stats?: StatItem[]; footnote?: React.ReactNode }> = ({
  title,
  subtitle,
  stats,
  footnote,
}) => (
  <div className="screen-header" data-screen-header="">
    <h1 className="page-title">{title}</h1>
    {subtitle && <p className="screen-subtitle">{subtitle}</p>}
    {stats && stats.length > 0 && <StatGroup items={stats} />}
    {footnote && <p className="stat-footnote">{footnote}</p>}
  </div>
);
