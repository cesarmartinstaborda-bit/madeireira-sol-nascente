// Liquid Glass do menu lateral e das cápsulas da faixa (ver DESIGN.md).
//
// GLASS_MODE é o interruptor único:
//   'solid'   branco sólido, idêntico ao visual anterior ao vidro;
//   'css'     vidro só com backdrop-filter (styles/components/glass.css);
//   'library' vidro CSS mais uma camada decorativa da liquid-glass-react atrás
//             de cada cápsula da faixa (o menu fica no vidro CSS).
//
// Padrão: 'solid' nos testes (jsdom) e 'css' fora deles. O 'library' fica
// disponível sem ser o padrão: no teste no app o ganho visual não se distinguiu
// do 'css' e o custo de processador foi bem maior. Para gerar o app em outro
// modo sem editar código: VITE_GLASS_MODE=library npm run build.

export type GlassMode = 'solid' | 'css' | 'library';

const GLASS_MODES: readonly GlassMode[] = ['solid', 'css', 'library'];

export const isGlassMode = (value: unknown): value is GlassMode =>
  typeof value === 'string' && (GLASS_MODES as readonly string[]).includes(value);

export function resolveGlassMode(env: { MODE?: string; VITE_GLASS_MODE?: string }): GlassMode {
  if (env.MODE === 'test') return 'solid';
  return isGlassMode(env.VITE_GLASS_MODE) ? env.VITE_GLASS_MODE : 'css';
}

export const GLASS_MODE: GlassMode = resolveGlassMode(import.meta.env);

/** Atributo da .app-shell que liga as regras de vidro; no modo 'solid' não há atributo. */
export const glassRootProps = (mode: GlassMode = GLASS_MODE): { 'data-glass'?: 'css' | 'library' } =>
  mode === 'solid' ? {} : { 'data-glass': mode };

/**
 * Parâmetros da liquid-glass-react, escolhidos para ficar perto do vidro CSS.
 * Valores provisórios: o ajuste final depende do teste visual no app.
 * - blurAmount 0.625: a biblioteca desfoca 4 + blurAmount × 32 = 24px.
 * - saturation 190: equivale ao saturate(1.9) do modo CSS.
 * - displacementScale e aberrationIntensity baixos, elasticity 0: refração
 *   discreta, sem deformação elástica nem aberração cromática forte.
 */
export const GLASS_LIBRARY_PARAMS = {
  overLight: false,
  blurAmount: 0.625,
  saturation: 190,
  displacementScale: 20,
  aberrationIntensity: 0.5,
  elasticity: 0,
  mode: 'standard',
  padding: '0',
  cornerRadius: 999,
} as const;
