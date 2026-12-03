# DESIGN.md — Gestão Klabin (tema claro)

Regras de design para todas as etapas do redesenho. Vale para agentes e pessoas.
Os valores ficam em `src/styles/tokens.css`. Os componentes base ficam em
`src/styles/components.css`. Este arquivo explica como usar os dois.

## Direção

Base sóbria e minimalista: fundo cinza muito claro, superfícies brancas
sólidas, texto quase preto e um único azul de ação. Do estilo de murais de
imagens, usamos só as pílulas e os cantos arredondados. Não usamos nome,
logotipo ou fonte proprietária de nenhuma marca de referência, nem grade em
colunas ou vermelho de destaque.

O app é de trabalho: números e tabelas vêm primeiro. A hierarquia nasce de
tamanho, peso e espaço, não de cor.

## Tokens

Todos os valores visuais saem de `src/styles/tokens.css`. Não escreva cor,
raio, sombra ou tamanho de fonte soltos em componentes. Se faltar um valor,
crie um token novo e documente aqui.

As variáveis CSS ficam em `--ds-*`. O `@theme inline` do Tailwind v4 as expõe
como utilitários:

| Uso | Token | Utilitário Tailwind |
|---|---|---|
| Fundo da página | `--ds-bg` `#f5f5f7` | `bg-page` |
| Superfície (folhas, painéis, campos) | `--ds-surface` `#ffffff` | `bg-surface` |
| Preenchimento neutro (botão secundário, abas, aviso) | `--ds-fill` `#ececf0` | `bg-fill` |
| Preenchimento neutro ao passar o mouse | `--ds-fill-hover` `#e3e3e8` | `bg-fill-hover` |
| Texto primário | `--ds-text-primary` `#1d1d1f` | `text-fg` |
| Texto secundário | `--ds-text-secondary` `#6e6e73` | `text-fg-secondary` |
| Texto terciário | `--ds-text-tertiary` `#515154` | `text-fg-tertiary` |
| Destaque (ação e foco) | `--ds-accent` `#0066cc` | `bg-accent`, `text-accent` |
| Destaque ao passar o mouse | `--ds-accent-hover` `#0058b0` | `bg-accent-hover` |
| Erro | `--ds-danger` `#d70015` | `text-danger` |
| Alerta (texto / fundo) | `--ds-warning` `#b25000` / `--ds-warning-bg` `#fff4e5` | `text-warning`, `bg-warning-bg` |
| Divisória do cabeçalho de tabela | `--ds-divider-strong` `#e5e5ea` | `border-divider-strong` |
| Divisória entre linhas | `--ds-divider` `#efeff2` | `border-divider` |
| Borda de campo | `--ds-border-field` `#d2d2d7` | `border-border-field` |
| Fundo do modal | `--ds-overlay` `rgba(29,29,31,0.28)` | — |
| Estado ligado (checkbox, alternador) | `--ds-control-on` = texto primário | — |
| Raio pílula | `--ds-radius-pill` `999px` | `rounded-pill` |
| Raio de folha e painel | `--ds-radius-sheet` `20px` | `rounded-sheet` |
| Raio da barra lateral | `--ds-radius-sidebar` `26px` | `rounded-sidebar` |
| Raio de campo | `--ds-radius-field` `12px` | `rounded-field` |
| Sombra da folha principal | `--ds-shadow-sheet` `0 10px 30px rgba(60,40,20,0.06)` | `shadow-sheet` |
| Título de página | 40px, peso 600, `-0.035em` | `text-title` |
| Número de destaque | 46px / 28px, peso 600, `-0.03em` | `text-stat`, `text-stat-sm` |
| Corpo | 14px | `text-body` |
| Espaçamento | `--ds-space-1..12`, escala de 4px | escala padrão do Tailwind (também 4px) |

## Fundo, fonte e números

- O `body` tem `#f5f5f7` e três brilhos radiais presos à janela por um
  `body::before` fixo, que não rola com o conteúdo: âmbar no canto superior
  esquerdo, azul no superior direito e rosa na base. Cada brilho some até ficar
  transparente a 70% do raio. São os únicos gradientes do app.
- A fonte é Inter Variable, empacotada com `@fontsource-variable/inter`. Só os
  subconjuntos `latin` e `latin-ext` entram, em `src/styles/fonts.css`. Os
  arquivos vão para `dist/assets` e funcionam offline; não use CDN.
- O `body` tem `font-variant-numeric: tabular-nums`. Números usam a mesma fonte
  e cor neutra: sem `font-mono`, sem verde e sem cor por valor.

## Componentes base

Use as classes canônicas. Os nomes antigos entre parênteses são só apelidos
legados.

| Componente | Classe | Observação |
|---|---|---|
| Folha principal | `sheet` | Única superfície com sombra. |
| Painel | `panel` (`glass-card`, `glass-card-static`) | Branco sólido, raio 20px, sem sombra e sem desfoque. |
| Botão primário | `btn-primary` (`mac-button-primary`) | Pílula azul; só para a ação principal da tela. |
| Botão secundário | `btn-secondary` (`mac-button-secondary`) | Pílula `#ececf0`. |
| Abas segmentadas | `segmented` + `segmented-item` + `segmented-item-active` (`mac-segmented-*`) | Contêiner `#ececf0`; item ativo branco com sombra mínima. |
| Campo de texto | `field` | Raio 12px, borda `--ds-border-field`. |
| Seletor | `field field-select` | Seta própria; não use a nativa. |
| Campo de data | `field field-date` | |
| Busca | `search` | Pílula branca com lupa embutida. |
| Checkbox | `<input type="checkbox" class="checkbox">` | Nunca o checkbox branco padrão do navegador. |
| Alternador | `<button role="switch" aria-checked class="switch"><span class="switch-thumb"></span></button>` | O estado vem de `aria-checked`. |
| Tabela | `table-sheet` (`mac-table-container`), `table-head` (`mac-table-header`), `table-row` (`mac-table-row`) | Cabeçalho 12,5px, peso 400, cor secundária. |
| Indicador | `stat-label`, `stat-value` ou `stat-value-sm`, `stat-prefix` | `<span class="stat-prefix">R$</span>` antes do número. |
| Modal | `modal-backdrop` > `modal` | Folha branca de 20px sobre fundo escurecido suave. |
| Aviso | `notice`, opcional `notice-warning` ou `notice-danger` | Neutro por padrão. |
| Título | `page-title` | |

Foco: contorno de 2px em `#0066cc` com 2px de afastamento (`:focus-visible`).
Desabilitado: opacidade 0,4.

## Faça

- Use só tokens e classes base. Um valor novo vira token antes de ser usado.
- Reserve o azul para o botão de ação principal e para o foco.
- Use vermelho e âmbar só quando houver erro ou alerta de verdade.
- Escreva textos em sentence case ("Adicionar carga", não "ADICIONAR CARGA").
- Alinhe números à direita nas tabelas e use a fonte normal com `tabular-nums`.
- Separe seções por espaço e por uma divisória fina, não por caixas.

## Evite

- Cores néon (verde, rosa, laranja, roxo) em valores, ícones ou fundos.
- Selos e pílulas coloridas dentro de células de tabela.
- Quadradinhos coloridos atrás de ícones de indicadores.
- Rótulos em maiúsculas ou com espaçamento entre letras (`uppercase`, `tracking-*`).
- Card dentro de card. Dentro de uma folha, use divisórias e espaço.
- Sombras fora da folha principal e da aba ativa. Também `backdrop-blur` e vidro.
- Gradientes ou brilhos decorativos fora do fundo global.
- `font-mono` para números.
- Checkbox, seletor ou data com a aparência padrão do navegador.
- Cores fixas (`#12151a`, `bg-slate-*`, `text-white`) e as variáveis `--graphite-*`.

## Decisões em aberto, fáceis de trocar

- O estado ligado de checkbox e alternador usa o texto primário, não o azul,
  porque o azul fica reservado à ação e ao foco. Para mudar, troque
  `--ds-control-on`.
- A borda de campo usa `#d2d2d7`, o fundo das linhas ao passar o mouse usa
  `#f9f9fb` e o raio do checkbox é 6px. Esses valores não estavam na
  especificação original.
- As setas do seletor e a lupa da busca são SVGs embutidos na cor `#6e6e73`,
  que repete `--ds-text-secondary`. Se esse token mudar, atualize os dois SVGs
  em `components.css`.

## Casca do app

A casca tem três partes, montadas em `src/App.tsx`, `src/components/Sidebar.tsx`
e `src/components/Header.tsx`:

| Parte | Classe | Medidas (tokens) |
|---|---|---|
| Janela | `app-shell` | Não rola; ocupa `100vh`. |
| Menu lateral | `sidebar floating-surface` | Fixo a 16px do topo, da base e da esquerda (`--ds-shell-gap`); largura 216px (`--ds-sidebar-width`); raio 26px (`--ds-radius-sidebar`); padding 22px × 10px. |
| Coluna principal | `app-main` | Começa a 248px da esquerda (`--ds-content-left`) e termina a 24px da direita (`--ds-content-right`). |
| Faixa de cápsulas | `topbar` (no `<header>`) | A 16px do topo; 8px entre cápsulas (`--ds-capsule-gap`); não rola. |
| Área de conteúdo | `app-content` (no `<main>`) | 16px abaixo da faixa; é a única parte que rola; 24px de folga no fim. |

A janela usa a moldura nativa do sistema. Arrastar e os botões de minimizar,
maximizar e fechar são do sistema, então não há região de arraste no HTML. Não
crie `-webkit-app-region` sem mudar a janela em `electron.js`, e isso fica fora
desta etapa.

### Menu lateral

- Marca: logotipo de 28px (`sidebar-brand-logo`) ao lado do nome da empresa
  (`sidebar-brand-name`, 15px, peso 600, `-0.01em`). O nome vem das
  configurações, com "Sol Nascente" quando estiver vazio. Clicar no logotipo
  troca o logotipo personalizado, como antes.
- Item (`nav-item`): ícone de linha de 18px com traço 1,6 e cor herdada do
  texto; rótulo (`nav-label`) de 13,5px na cor terciária, cortado com
  reticências; contador opcional (`nav-count`), um número simples de 12px na cor
  secundária, alinhado à direita. O `title` mostra o rótulo completo e o
  subtítulo do módulo.
- Item ativo (`nav-item-active`): fundo `--ds-fill`, texto primário, peso 500,
  sem sombra. Ao passar o mouse, o fundo fica `--ds-nav-hover`.

### Superfície flutuante

O material do menu e das cápsulas vem só de `floating-surface`, que hoje é
branco sólido (`--ds-floating-bg`). A etapa do vidro troca só essa regra. As
outras classes (`sidebar`, `capsule`, `segmented`, `search`) cuidam só da
geometria. Não repita `background-color`, sombra ou `backdrop-filter` nelas.

### Cápsulas da faixa

| Cápsula | Marcação |
|---|---|
| Botão ou informação | `<button class="capsule floating-surface">` (ou `<div>`) |
| Ação principal (azul) | `<button class="capsule capsule-primary">` |
| Abas segmentadas | `<div class="segmented floating-surface">` com `segmented-item` e `segmented-item-active` (o ativo fica em `--ds-fill`) |
| Busca | `<input class="search capsule-search floating-surface">` |

As cápsulas não primárias usam 10px × 18px de padding e texto de 13px, e não
quebram linha.

### Como uma tela coloca cápsulas na faixa

Use `TopBarSlot` de `src/components/shell/TopBar.tsx`. Ele leva o conteúdo para
a faixa por um portal:

```tsx
import { TopBarSlot } from './shell/TopBar';

<TopBarSlot side="start">
  <div className="segmented floating-surface">…abas…</div>
</TopBarSlot>
<TopBarSlot side="end">
  <input className="search capsule-search floating-surface" placeholder="Buscar" />
  <button type="button" className="capsule capsule-primary">…ação…</button>
</TopBarSlot>
```

- `start` fica à esquerda e encolhe quando falta espaço. `end` fica à direita,
  antes das cápsulas globais (Saldo livre e CSV).
- A cápsula do Google Drive está escondida (`GOOGLE_DRIVE_UI_VISIBLE` em
  `src/config/hiddenFeatures.ts`), assim como a aba "Google Drive" de
  Configurações. O login e a reconexão da sessão continuam por baixo, porque a
  sincronização com o Firestore depende deles. Não crie cápsula nem aviso de
  Google ou Drive; os pontos desligados estão marcados com `OCULTO-GOOGLE-DRIVE`.
- O estado e os handlers continuam na tela; só o lugar do JSX muda.
- Sem destino montado (por exemplo, num teste que renderiza a tela sozinha), o
  slot não renderiza nada e não quebra. Nesse caso, teste a tela dentro do
  `TopBarProvider` com os `TopBarTarget` ou pelo `App`.
- Ao migrar uma tela, tire dela as abas e ações que foram para a faixa.

### Título provisório da tela

`ScreenTitle` (`src/components/shell/ScreenTitle.tsx`) mostra no topo da área de
conteúdo o título e o subtítulo que antes ficavam no cabeçalho, com
`page-title`. O bloco é marcado com `data-shell-title`. A etapa das telas pode
trocá-lo pelo título de cada tela.

### Evite na casca

- Sombras no menu e nas cápsulas, inclusive no item ativo.
- Vidro, transparência ou `backdrop-filter` antes da etapa do vidro, e fora de
  `floating-surface` depois dela.
- Cores nos ícones do menu ou da faixa. Os ícones herdam a cor do texto.
- Selos ou fundos coloridos nos contadores do menu.
- Cápsulas montadas dentro do conteúdo da tela quando o lugar delas é a faixa.

## Apelidos legados: remover na etapa de limpeza

Para o app mudar de tema sem reescrever as telas de uma vez, existem dois tipos
de apelido:

1. Classes antigas no mesmo seletor das novas: `mac-window`, `mac-toolbar`,
   `glass-card`, `glass-card-static`, `mac-button-primary`,
   `mac-button-secondary`, `mac-segmented-control`, `mac-segmented-item`,
   `mac-segmented-item-active`, `mac-table-container`, `mac-table-header` e
   `mac-table-row`.
2. Variáveis `--graphite-*` em `src/index.css`, que apontam para os tokens
   novos. `--graphite-bg` é transparente para o fundo global aparecer.

Ao refazer uma tela, troque os nomes antigos pelos canônicos. Quando nenhuma
tela usar mais um apelido, remova-o. Atualize também os testes que usam esses
nomes como seletor: `App.regression.test.tsx`, `driverFreightTabs.test.tsx` e
`driverFreightOrdering.test.tsx`.

## Fora do escopo da fundação

A casca (menu lateral e faixa de cápsulas) está pronta. O layout de cada tela, o visual
dos estados "Abater saldo" e "Pago", os PDFs e o DANFE ficam para as próximas
etapas. Elas devem seguir este arquivo.
