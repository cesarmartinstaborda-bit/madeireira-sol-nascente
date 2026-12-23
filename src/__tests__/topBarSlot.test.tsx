import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TopBarProvider, TopBarSlot, TopBarTarget } from '../components/shell/TopBar';

afterEach(cleanup);

describe('TopBarSlot — cápsulas da tela na faixa superior', () => {
  it('leva o conteúdo para o lado certo da faixa', () => {
    render(
      <TopBarProvider>
        <header>
          <TopBarTarget side="start" />
          <TopBarTarget side="end" />
        </header>
        <main>
          <TopBarSlot side="start"><button type="button">Cargas</button></TopBarSlot>
          <TopBarSlot side="end"><button type="button">Adicionar carga</button></TopBarSlot>
        </main>
      </TopBarProvider>,
    );

    const start = document.querySelector('[data-topbar-slot="start"]') as HTMLElement;
    const end = document.querySelector('[data-topbar-slot="end"]') as HTMLElement;
    expect(within(start).getByRole('button', { name: 'Cargas' })).toBeTruthy();
    expect(within(end).getByRole('button', { name: 'Adicionar carga' })).toBeTruthy();
    expect(within(document.querySelector('main')!).queryByRole('button')).toBeNull();
  });

  it('sem destino montado não renderiza nada e não quebra', () => {
    render(
      <main>
        <TopBarSlot side="start"><button type="button">Cargas</button></TopBarSlot>
        <p>conteúdo</p>
      </main>,
    );

    expect(screen.queryByRole('button', { name: 'Cargas' })).toBeNull();
    expect(screen.getByText('conteúdo')).toBeTruthy();
  });
});
