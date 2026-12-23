import React, { createContext, useContext, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

export type TopBarSide = 'start' | 'end';

interface TopBarTargets {
  start: HTMLElement | null;
  end: HTMLElement | null;
  setStart: (el: HTMLElement | null) => void;
  setEnd: (el: HTMLElement | null) => void;
}

const noop = () => {};
const TopBarContext = createContext<TopBarTargets>({ start: null, end: null, setStart: noop, setEnd: noop });

export const TopBarProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [start, setStart] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const value = useMemo(() => ({ start, end, setStart, setEnd }), [start, end]);
  return <TopBarContext.Provider value={value}>{children}</TopBarContext.Provider>;
};

/** Destino das cápsulas de uma tela dentro da faixa superior (renderizado pelo Header). */
export const TopBarTarget: React.FC<{ side: TopBarSide }> = ({ side }) => {
  const { setStart, setEnd } = useContext(TopBarContext);
  return <div className="topbar-slot" data-topbar-slot={side} ref={side === 'start' ? setStart : setEnd} />;
};

/**
 * Coloca cápsulas da tela na faixa superior. Enquanto o destino não estiver
 * montado (ou fora do TopBarProvider), não renderiza nada e não quebra.
 */
export const TopBarSlot: React.FC<{ side: TopBarSide; children: React.ReactNode }> = ({ side, children }) => {
  const targets = useContext(TopBarContext);
  const target = side === 'start' ? targets.start : targets.end;
  return target ? createPortal(children, target) : null;
};
