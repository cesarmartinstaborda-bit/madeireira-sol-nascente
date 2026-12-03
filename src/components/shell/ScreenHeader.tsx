import React from 'react';

export interface StatItem {
  label: string;
  /** Valor já formatado (por exemplo, formatCurrency). O prefixo "R$" é separado só na exibição. */
  value: string;
  size: 'lg' | 'md';
}

// Separa sinal, "R$" e o restante sem alterar o texto: sign + "R$" + rest === value.
const CURRENCY = /^(-?)(R\$)([\s\S]*)$/;

const StatValue: React.FC<{ value: string; size: StatItem['size'] }> = ({ value, size }) => {
  const match = CURRENCY.exec(value);
  return (
    <div className={size === 'lg' ? 'stat-value' : 'stat-value-sm'}>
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
        <StatValue value={item.value} size={item.size} />
      </div>
    ))}
  </div>
);

/** Cabeçalho de tela: título, subtítulo opcional e números de destaque opcionais. */
export const ScreenHeader: React.FC<{ title: string; subtitle?: string; stats?: StatItem[] }> = ({
  title,
  subtitle,
  stats,
}) => (
  <div className="screen-header" data-screen-header="">
    <h1 className="page-title">{title}</h1>
    {subtitle && <p className="screen-subtitle">{subtitle}</p>}
    {stats && stats.length > 0 && <StatGroup items={stats} />}
  </div>
);
