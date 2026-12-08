import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GLASS_MODE, glassRootProps, resolveGlassMode, type GlassMode } from '../config/glass';
import { TopBarGlass } from '../components/shell/GlassSurface';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GLASS_MODE', () => {
  it('é solid nos testes, para as fotografias continuarem estáveis', () => {
    expect(GLASS_MODE).toBe('solid');
  });

  it('usa css fora dos testes e aceita VITE_GLASS_MODE válido', () => {
    expect(resolveGlassMode({ MODE: 'production' })).toBe('css');
    expect(resolveGlassMode({ MODE: 'production', VITE_GLASS_MODE: 'library' })).toBe('library');
    expect(resolveGlassMode({ MODE: 'production', VITE_GLASS_MODE: 'solid' })).toBe('solid');
    expect(resolveGlassMode({ MODE: 'production', VITE_GLASS_MODE: 'vidro' })).toBe('css');
    expect(resolveGlassMode({ MODE: 'test', VITE_GLASS_MODE: 'library' })).toBe('solid');
  });

  it('só marca a raiz com data-glass nos modos de vidro', () => {
    expect(glassRootProps('solid')).toEqual({});
    expect(glassRootProps('css')).toEqual({ 'data-glass': 'css' });
    expect(glassRootProps('library')).toEqual({ 'data-glass': 'library' });
  });
});

/** Faixa mínima igual à do Header, com uma aba segmentada, uma busca e duas cápsulas. */
function Faixa({ mode }: { mode: GlassMode }) {
  const [header, setHeader] = useState<HTMLElement | null>(null);
  return (
    <div className="app-shell" {...glassRootProps(mode)}>
      <header className="topbar" ref={setHeader}>
        <TopBarGlass header={header} mode={mode} />
        <div className="topbar-start">
          <div className="segmented floating-surface"><button className="segmented-item segmented-item-active">Cargas</button></div>
        </div>
        <div className="topbar-end">
          <input className="search capsule-search floating-surface" aria-label="Buscar" />
          <button className="capsule floating-surface">Extrato PDF</button>
          <button className="capsule capsule-primary">Adicionar carga</button>
        </div>
      </header>
    </div>
  );
}

const renderFaixa = (mode: GlassMode) => render(<Faixa mode={mode} />);

/** jsdom não calcula layout: dá a cada cápsula 120 × 36 e à faixa 1000 × 52. */
function fakeLayout() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const wide = this.matches('.topbar, .topbar-start, .topbar-end');
    const width = wide ? 1000 : 120;
    const height = wide ? 52 : 36;
    return { x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, width, height, toJSON: () => ({}) } as DOMRect;
  });
}

describe('TopBarGlass', () => {
  it.each(['solid', 'css'] as const)('no modo %s não monta camada da biblioteca', async (mode) => {
    fakeLayout();
    const { container } = renderFaixa(mode);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(container.querySelector('.glass-layer')).toBeNull();
    expect(container.querySelector('[data-glass-layer]')).toBeNull();
    expect(container.querySelector('.app-shell')?.getAttribute('data-glass')).toBe(mode === 'solid' ? null : 'css');
  });

  it('no modo library monta uma camada por cápsula, decorativa e sem mexer nas cápsulas', async () => {
    fakeLayout();
    const { container } = renderFaixa('library');
    await waitFor(() => expect(container.querySelector('.glass-layer')).not.toBeNull());
    const layer = container.querySelector('.glass-layer')!;
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    expect(layer.querySelectorAll('.glass')).toHaveLength(4);
    expect(container.querySelectorAll('[data-glass-layer]')).toHaveLength(4);
    // As duas camadas de escurecimento de cada instância ficam como filhas diretas
    // da camada, onde a regra de glass.css as esconde. Precaução: o
    // build não gera opacity-0; se gerar o fundo preto, elas apareceriam pretas.
    // Seletor montado em partes para o Tailwind não ler o nome e gerar a classe.
    expect(layer.querySelectorAll(`:scope > .${'bg'}-${'black'}`)).toHaveLength(8);
    // As cápsulas continuam sendo os mesmos elementos, fora da camada.
    expect(layer.querySelector('button, input')).toBeNull();
    expect(container.querySelector('.topbar-end button.capsule-primary')?.textContent).toBe('Adicionar carga');
  });

  it('no modo library respeita prefers-reduced-transparency', async () => {
    fakeLayout();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { container } = renderFaixa('library');
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(container.querySelector('.glass-layer')).toBeNull();
  });

  it('desconecta os observadores e limpa as marcas ao desmontar', async () => {
    fakeLayout();
    const disconnect = vi.fn();
    const observe = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      observe = observe;
      unobserve = vi.fn();
      disconnect = disconnect;
    });
    const mutationDisconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const { container, unmount } = renderFaixa('library');
    await waitFor(() => expect(container.querySelectorAll('[data-glass-layer]')).toHaveLength(4));
    // A faixa e cada uma das 4 cápsulas são observadas uma vez.
    expect(observe).toHaveBeenCalledTimes(5);
    const capsules = Array.from(container.querySelectorAll('[data-glass-layer]'));
    unmount();
    expect(disconnect).toHaveBeenCalled();
    expect(mutationDisconnect).toHaveBeenCalled();
    expect(capsules.every((el) => !el.hasAttribute('data-glass-layer'))).toBe(true);
  });
});

describe('valores do vidro', () => {
  const read = (file: string) => readFileSync(resolve(process.cwd(), 'src/styles', file), 'utf8');
  const block = (css: string, selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf('}', css.indexOf(`${selector} {`)));
  const tokens = read('tokens.css');

  it('o modo css usa o vidro quase transparente aprovado, todo em tokens', () => {
    const root = block(tokens, ':root');
    expect(root).toContain('--ds-glass-fill: linear-gradient(135deg, rgba(255, 255, 255, 0.2), rgba(255, 255, 255, 0.05) 45%, rgba(255, 255, 255, 0.12));');
    expect(root).toContain('--ds-glass-specular: radial-gradient(120% 70% at 12% 0%, rgba(255, 255, 255, 0.55), transparent 55%);');
    expect(root).toContain('--ds-glass-filter: var(--ds-glass-edge) blur(5px) saturate(1) brightness(1.03);');
    expect(root).toContain('--ds-glass-border: rgba(255, 255, 255, 0.55);');
    expect(root).toContain('--ds-glass-highlight: inset 0 1.5px 1px rgba(255, 255, 255, 0.95);');
    expect(root).toContain('--ds-glass-edge-bottom: inset 0 -1.5px 1px rgba(255, 255, 255, 0.55);');
    expect(root).toContain('--ds-glass-edge-left: inset 1.5px 0 1px rgba(255, 255, 255, 0.45);');
    expect(root).toContain('--ds-glass-edge-right: inset -1.5px 0 1px rgba(255, 255, 255, 0.3);');
    expect(root).toContain('--ds-glass-glow: inset 0 0 26px rgba(255, 255, 255, 0.2);');
    expect(root).toContain('--ds-glass-shadow: 0 12px 32px rgba(40, 30, 20, 0.14);');
  });

  it('o vidro do modo css tem saturação obrigatoriamente 1 e desfoque leve', () => {
    const root = block(tokens, ':root');
    expect(root).toContain('blur(5px) saturate(1) brightness(1.03)');
    expect(root).not.toMatch(/saturate\(1\.[1-9]/);
  });

  it('o modo css desenha o contorno direcional só com sombras internas', () => {
    const glass = read('components/glass.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const surface = block(glass, "[data-glass='css'] .floating-surface");
    expect(surface).toContain('var(--ds-glass-highlight)');
    expect(surface).toContain('var(--ds-glass-edge-bottom)');
    expect(surface).toContain('var(--ds-glass-edge-left)');
    expect(surface).toContain('var(--ds-glass-edge-right)');
    expect(surface).toContain('var(--ds-glass-glow)');
    expect(surface).toContain('var(--ds-glass-shadow)');
  });

  it('o modo library mantém os valores anteriores ao reforço', () => {
    const library = block(tokens, "[data-glass='library']");
    expect(library).toContain('--ds-glass-fill: linear-gradient(135deg, rgba(255, 255, 255, 0.46), rgba(255, 255, 255, 0.46));');
    expect(library).toContain('--ds-glass-filter: blur(24px) saturate(1.9);');
    expect(library).toContain('--ds-glass-shadow: 0 8px 24px rgba(40, 30, 20, 0.08);');
  });

  it('o fundo tem os três brilhos da primeira versão, na força aprovada', () => {
    const index = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const root = block(tokens, ':root');
    const before = block(index, 'body::before');
    expect(root).toContain('--ds-bg: #f5f5f7;');
    expect(root).toContain('--ds-glow-amber: rgba(255, 176, 92, 0.42);');
    expect(root).toContain('--ds-glow-blue: rgba(124, 172, 255, 0.34);');
    expect(root).toContain('--ds-glow-rose: rgba(255, 166, 186, 0.22);');
    expect(root).toContain('--ds-glow-strength: 1;');
    expect(before).toContain('opacity: var(--ds-glow-strength);');
    expect(before).toContain('position: fixed;');
    expect(index).toContain('radial-gradient(620px 420px at 14% 6%, var(--ds-glow-amber), transparent 70%)');
    expect(index).toContain('radial-gradient(760px 460px at 88% 2%, var(--ds-glow-blue), transparent 70%)');
    expect(index).toContain('radial-gradient(640px 380px at 52% 104%, var(--ds-glow-rose), transparent 70%)');
  });

  it('barras de rolagem finas e neutras, sem scrollbar-width/scrollbar-color que as desligariam', () => {
    const all = ['tokens.css', 'components/base.css', 'components/shell.css', 'components/screen.css', 'components/glass.css']
      .map(read).join('\n') + readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const code = all.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/scrollbar-(width|color)\s*:/);
    expect(block(tokens, ':root')).toContain('--ds-scrollbar-size: 6px;');
    expect(block(tokens, ':root')).toContain('--ds-scrollbar: rgba(0, 0, 0, 0.16);');
  });

  it('a coluna Ações fixa mostra o degradê só enquanto há conteúdo atrás dela', () => {
    const screen = read('components/screen.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const fade = block(screen, '.data-table .cell-actions::before');
    expect(fade).toContain('right: 100%;');
    expect(fade).toContain('opacity: 0;');
    expect(screen).toContain('animation-timeline: scroll(nearest inline);');
    expect(screen).toMatch(/@keyframes cell-actions-fade/);
    expect(block(screen, '.data-table .cell-actions')).not.toMatch(/width/);
  });

  it('as regras de vidro só valem sem pedido de menos transparência', () => {
    const glass = read('components/glass.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const media = glass.indexOf('@media (prefers-reduced-transparency: no-preference) {');
    expect(media).toBeGreaterThan(-1);
    expect(glass.indexOf('[data-glass]')).toBeGreaterThan(media);
    expect(glass.match(/@media/g)).toHaveLength(1);
  });
});
