import React, { memo, useEffect, useState } from 'react';
import LiquidGlass from 'liquid-glass-react';
import { GLASS_LIBRARY_PARAMS, GLASS_MODE, type GlassMode } from '../../config/glass';

/** Cápsulas da faixa que recebem a camada da biblioteca (mesmas da regra de vidro CSS). */
const CAPSULE_SELECTOR = '.topbar-start .floating-surface, .topbar-start .capsule-primary, .topbar-end .floating-surface, .topbar-end .capsule-primary';

/** Mouse parado: com globalMousePos e mouseOffset vindos de fora a biblioteca não escuta o mouse. */
const STILL = { x: 0, y: 0 };

interface CapsuleBox {
  id: number;
  top: number;
  left: number;
  width: number;
  height: number;
}

const sameBoxes = (a: CapsuleBox[], b: CapsuleBox[]) =>
  a.length === b.length &&
  a.every((box, i) => {
    const other = b[i];
    return box.id === other.id && box.top === other.top && box.left === other.left && box.width === other.width && box.height === other.height;
  });

const reducedTransparencyQuery = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-transparency: reduce)')
    : null;

/** true quando o sistema pede menos transparência; aí a camada da biblioteca não é montada. */
export function usePrefersReducedTransparency(): boolean {
  const [reduced, setReduced] = useState(() => reducedTransparencyQuery()?.matches ?? false);
  useEffect(() => {
    const query = reducedTransparencyQuery();
    if (!query || typeof query.addEventListener !== 'function') return;
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/**
 * Uma instância da biblioteca atrás de uma cápsula. A biblioteca centraliza o
 * vidro em top/left com translate(-50%, -50%) e só mede o próprio tamanho ao
 * montar; por isso recebe o centro da cápsula e é recriada (key) quando o
 * tamanho muda. O filho vazio só dá o tamanho do vidro.
 */
export const GlassCapsule = memo(function GlassCapsule({ box }: { box: CapsuleBox }) {
  return (
    <LiquidGlass
      key={`${box.width}x${box.height}`}
      {...GLASS_LIBRARY_PARAMS}
      globalMousePos={STILL}
      mouseOffset={STILL}
      style={{ position: 'absolute', top: `${box.top + box.height / 2}px`, left: `${box.left + box.width / 2}px` }}
    >
      <div style={{ width: box.width, height: box.height }} />
    </LiquidGlass>
  );
}, (prev, next) => sameBoxes([prev.box], [next.box]));

/**
 * Camada decorativa da liquid-glass-react atrás das cápsulas da faixa (modo
 * 'library'). Não altera as cápsulas: elas continuam sendo os mesmos elementos,
 * com o mesmo foco e eventos; só ganham o atributo data-glass-layer enquanto
 * há vidro da biblioteca por trás. Nos modos 'solid' e 'css' não renderiza nada.
 */
export function TopBarGlass({ header, mode = GLASS_MODE }: { header: HTMLElement | null; mode?: GlassMode }) {
  const reduced = usePrefersReducedTransparency();
  const enabled = mode === 'library' && !reduced && header !== null;
  const [boxes, setBoxes] = useState<CapsuleBox[]>([]);

  useEffect(() => {
    if (!enabled || !header) return;

    const ids = new WeakMap<Element, number>();
    let nextId = 0;
    let marked: Element[] = [];
    let frame: number | null = null;
    const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => schedule()) : null;
    const observed = new Set<Element>();

    const idOf = (el: Element) => {
      let id = ids.get(el);
      if (id === undefined) {
        id = nextId++;
        ids.set(el, id);
      }
      return id;
    };

    // Todas as leituras de layout num único quadro.
    const measure = () => {
      frame = null;
      const capsules = Array.from(header.querySelectorAll(CAPSULE_SELECTOR));
      const headerRect = header.getBoundingClientRect();
      const startRect = header.querySelector('.topbar-start')?.getBoundingClientRect() ?? null;
      const next: CapsuleBox[] = [];
      const visible: Element[] = [];

      for (const el of capsules) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        // Cápsula que passa do fim de .topbar-start (janela abaixo da largura mínima) fica só com o vidro CSS.
        if (startRect && el.closest('.topbar-start') && (rect.left < startRect.left || rect.right > startRect.right)) continue;
        visible.push(el);
        next.push({ id: idOf(el), top: rect.top - headerRect.top, left: rect.left - headerRect.left, width: rect.width, height: rect.height });
      }

      for (const el of marked) if (!visible.includes(el)) el.removeAttribute('data-glass-layer');
      for (const el of visible) el.setAttribute('data-glass-layer', '');
      marked = visible;
      setBoxes((prev) => (sameBoxes(prev, next) ? prev : next));
    };

    const schedule = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(measure);
    };

    // Uma observação de tamanho por cápsula, mais a faixa (largura da janela).
    const syncObserved = () => {
      if (!resizeObserver) return;
      const current = new Set<Element>([header, ...Array.from(header.querySelectorAll(CAPSULE_SELECTOR))]);
      for (const el of observed) {
        if (!current.has(el)) {
          resizeObserver.unobserve(el);
          observed.delete(el);
        }
      }
      for (const el of current) {
        if (!observed.has(el)) {
          resizeObserver.observe(el);
          observed.add(el);
        }
      }
    };

    const mutationObserver = new MutationObserver(() => {
      syncObserved();
      schedule();
    });
    mutationObserver.observe(header, { childList: true, subtree: true });
    syncObserved();
    schedule();

    return () => {
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
      for (const el of marked) el.removeAttribute('data-glass-layer');
      setBoxes([]);
    };
  }, [enabled, header]);

  if (!enabled || boxes.length === 0) return null;

  return (
    <div className="glass-layer" aria-hidden="true">
      {boxes.map((box) => (
        <GlassCapsule key={box.id} box={box} />
      ))}
    </div>
  );
}
