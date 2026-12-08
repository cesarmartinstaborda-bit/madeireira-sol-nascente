/**
 * Ponto único de decisão da cor de valores monetários (regra bancária, ver
 * DESIGN.md → "Cor de valores"). Todo lugar que colore um valor por sinal ou
 * por dívida passa por aqui; nenhum componente decide a cor sozinho.
 *
 * - 'saldo': positivo vira verde, negativo vira vermelho, zero fica neutro.
 * - 'devido': valor de dívida (frete a pagar, por exemplo). Maior que zero
 *   vira vermelho; zero (sem pendência) fica neutro.
 */
export type AmountKind = 'saldo' | 'devido';

export type AmountTone = 'positive' | 'negative' | undefined;

export function amountTone(value: number, kind: AmountKind = 'saldo'): AmountTone {
  if (!Number.isFinite(value)) return undefined;
  if (kind === 'devido') {
    return value > 0 ? 'negative' : undefined;
  }
  if (value > 0) return 'positive';
  if (value < 0) return 'negative';
  return undefined;
}

export function amountToneClass(value: number, kind: AmountKind = 'saldo'): string {
  const tone = amountTone(value, kind);
  if (tone === 'positive') return 'text-amount-positive';
  if (tone === 'negative') return 'text-amount-negative';
  return '';
}
