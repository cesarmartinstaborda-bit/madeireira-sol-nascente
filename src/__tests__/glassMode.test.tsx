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

  it('o modo css usa o vidro reforçado, todo em tokens', () => {
    const root = block(tokens, ':root');
    expect(root).toContain('--ds-glass-bg: rgba(255, 255, 255, 0.42);');
    expect(root).toContain('--ds-glass-filter: blur(28px) saturate(2.1);');
    expect(root).toContain('--ds-glass-border: rgba(255, 255, 255, 0.9);');
    expect(root).toContain('--ds-glass-highlight: inset 0 1px 0 rgba(255, 255, 255, 1);');
    expect(root).toContain('--ds-glass-shadow: 0 10px 30px rgba(40, 30, 20, 0.11);');
  });

  it('o modo library mantém os valores anteriores ao reforço', () => {
    const library = block(tokens, "[data-glass='library']");
    expect(library).toContain('--ds-glass-bg: rgba(255, 255, 255, 0.46);');
    expect(library).toContain('--ds-glass-filter: blur(24px) saturate(1.9);');
    expect(library).toContain('--ds-glass-shadow: 0 8px 24px rgba(40, 30, 20, 0.08);');
  });

  it('as regras de vidro só valem sem pedido de menos transparência', () => {
    const glass = read('components/glass.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const media = glass.indexOf('@media (prefers-reduced-transparency: no-preference) {');
    expect(media).toBeGreaterThan(-1);
    expect(glass.indexOf('[data-glass]')).toBeGreaterThan(media);
    expect(glass.match(/@media/g)).toHaveLength(1);
  });
});
