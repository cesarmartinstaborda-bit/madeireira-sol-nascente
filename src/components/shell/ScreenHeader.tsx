import React from 'react';
import { ChevronRight } from 'lucide-react';

export interface StatItem {
  label: string;
  /** Valor já formatado (por exemplo, formatCurrency). O prefixo "R$" é separado só na exibição. */
  value: string;
  size: 'lg' | 'md';
  testId?: string;
  /** Cor de valores (regra bancária, ver DESIGN.md e src/utils/amountColor.ts). Omitido = neutro. */
  tone?: 'positive' | 'negative';
}

// Separa sinal, "R$" e o restante sem alterar o texto: sign + "R$" + rest === value.
const CURRENCY = /^(-?)(R\$)([\s\S]*)$/;

/** Grupo de números secundários com rótulo de assunto; com `onOpen`, o grupo inteiro leva à tela de origem. */
export interface StatSection {
  label: string;
  items: StatItem[];
  onOpen?: () => void;
  /** Nome acessível do grupo clicável (por exemplo, "Abrir Klabin"). */
  openLabel?: string;
}

const StatValue: React.FC<{ value: string; size: StatItem['size']; testId?: string; inline?: boolean; tone?: StatItem['tone'] }> = ({
  value,
  size,
  testId,
  inline,
  tone,
}) => {
  const match = CURRENCY.exec(value);
  const Tag = inline ? 'span' : 'div';
  const toneClass = tone === 'positive' ? ' text-amount-positive' : tone === 'negative' ? ' text-amount-negative' : '';
  return (
    <Tag className={(size === 'lg' ? 'stat-value' : 'stat-value-sm') + toneClass} data-testid={testId}>
      {match ? (
        <>
          {match[1]}
          <span className="stat-prefix">{match[2]}</span>
          {match[3]}
        </>
      ) : (
        value
      )}
    </Tag>
  );
};

/** Números de destaque da tela: rótulo acima, sem cartão e sem ícone. */
export const StatGroup: React.FC<{ items: StatItem[] }> = ({ items }) => (
  <div className="stat-group">
    {items.map((item) => (
      <div key={item.label} className="stat">
        <span className="stat-label">{item.label}</span>
        <StatValue value={item.value} size={item.size} testId={item.testId} tone={item.tone} />
      </div>
    ))}
  </div>
);

// Conteúdo em <span> para caber dentro de <button> quando o grupo é clicável.
const StatSectionBody: React.FC<{ section: StatSection }> = ({ section }) => (
  <>
    <span className="stat-section-label">
      {section.label}
      {section.onOpen && <ChevronRight className="stat-section-arrow" aria-hidden="true" />}
    </span>
    <span className="stat-section-items">
      {section.items.map((item) => (
        <span key={item.label} className="stat">
          <span className="stat-label">{item.label}</span>
          <StatValue value={item.value} size="md" testId={item.testId} tone={item.tone} inline />
        </span>
      ))}
    </span>
  </>
);

/** Grupos de números secundários, lado a lado, cada um com o rótulo do assunto acima. */
export const StatSections: React.FC<{ sections: StatSection[] }> = ({ sections }) => (
  <div className="stat-sections">
    {sections.map((section) =>
      section.onOpen ? (
        <button
          key={section.label}
          type="button"
          className="stat-section stat-section-link"
          onClick={section.onOpen}
          aria-label={section.openLabel}
        >
          <StatSectionBody section={section} />
        </button>
      ) : (
        <div key={section.label} className="stat-section">
          <StatSectionBody section={section} />
        </div>
      )
    )}
  </div>
);

/**
 * Cabeçalho de tela: título, subtítulo opcional, números de destaque opcionais,
 * grupos de números secundários com rótulo (telas com muitos números, como o
 * Painel) e uma linha secundária opcional.
 */
export const ScreenHeader: React.FC<{
  title: string;
  subtitle?: string;
  stats?: StatItem[];
  sections?: StatSection[];
  footnote?: React.ReactNode;
  /** Ação discreta acima do título (por exemplo, "Voltar ao Histórico"). */
  before?: React.ReactNode;
}> = ({ title, subtitle, stats, sections, footnote, before }) => (
  <div className="screen-header" data-screen-header="">
    {before && <div className="mb-3">{before}</div>}
    <h1 className="page-title">{title}</h1>
    {subtitle && <p className="screen-subtitle">{subtitle}</p>}
    {stats && stats.length > 0 && <StatGroup items={stats} />}
    {sections && sections.length > 0 && <StatSections sections={sections} />}
    {footnote && <p className="stat-footnote">{footnote}</p>}
  </div>
);
