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
`page-title`. O bloco é marcado com `data-shell-title`. Ele vale só para as
telas ainda não migradas. Uma tela migrada renderiza o próprio `ScreenHeader`
(veja "Padrão de tela"), e o `App` deixa de pôr o `ScreenTitle` nela.

### Evite na casca

- Sombras no menu e nas cápsulas, inclusive no item ativo.
- Vidro, transparência ou `backdrop-filter` antes da etapa do vidro, e fora de
  `floating-surface` depois dela.
- Cores nos ícones do menu ou da faixa. Os ícones herdam a cor do texto.
- Selos ou fundos coloridos nos contadores do menu.
- Cápsulas montadas dentro do conteúdo da tela quando o lugar delas é a faixa.

## Padrão de tela

A tela Klabin (`KlabinDashboard`, `TableCargas`, `TableDepositos`) é o modelo.
Cada tela migrada segue esta ordem: abas e ações na faixa, título com números
de destaque e a folha com a tabela.

### Faixa

```tsx
<TopBarSlot side="start">
  <div className="segmented floating-surface">
    <button className="segmented-item segmented-item-active">Cargas (3)</button>
    <button className="segmented-item">Depósitos (2)</button>
  </div>
</TopBarSlot>
<TopBarSlot side="end">
  <input type="search" className="search capsule-search floating-surface" placeholder="Buscar" aria-label="Buscar" />
  <button className="capsule floating-surface">Gerar Extrato PDF</button>
  <button className="capsule capsule-primary">Adicionar Carga</button>
</TopBarSlot>
```

- Abas no lado `start`. A contagem fica no rótulo, entre parênteses.
- No lado `end`, nesta ordem: busca, ações secundárias (cápsulas brancas) e uma
  única ação principal (`capsule-primary`, azul). A ação principal acompanha a
  aba ativa.
- A busca só liga a interface a um filtro que já existe. Não crie lógica de
  busca nova numa etapa visual.
- Quando uma tela esconde algo da faixa global, use uma checagem por rota no
  `Header` (por exemplo `isKlabinRoute`, em `shell/screenRoutes.ts`).

### Título e números de destaque

```tsx
<ScreenHeader
  title="Klabin"
  stats={[
    { label: 'Saldo livre', value: formatCurrency(saldo), size: 'lg' },
    { label: 'Cargas abatidas', value: formatCurrency(totalAbatido), size: 'md' },
  ]}
/>
```

- `ScreenHeader` e `StatGroup` ficam em `src/components/shell/ScreenHeader.tsx`.
  O bloco é marcado com `data-screen-header`.
- `subtitle` é opcional. Use só se trouxer informação que o título não traz.
  Frase descritiva da tela não conta.
- `size: 'lg'` (46px) vale para o número principal, que é um só por tela.
  `size: 'md'` (28px) vale para os demais. O rótulo tem 13px, cor secundária e
  sem maiúsculas. O espaço entre números é de 56px.
- `value` recebe o texto já formatado. O "R$" é separado só na exibição
  (`stat-prefix`, menor e secundário), sem mudar o formatador.
- Use os números que a tela já calcula. Sem cartão, sem ícone e sem verde ou
  vermelho.
- Um número mostrado no destaque não se repete na faixa nem em cartão.
- Números que não cabem nos três do destaque vão em `footnote` do
  `ScreenHeader`: uma linha de 13px em cor secundária abaixo do grupo
  (`stat-footnote`). Exemplo: "30,00 t · Mão de obra R$ 3.200,00 · Tora R$ 3.400,00".
- `testId` num item vira `data-testid` do valor, para testes que conferem o número.
- O saldo livre é número de destaque na Klabin e no Painel. Nessas telas a
  cápsula global de saldo some (`showsBalanceStat`, em `shell/screenRoutes.ts`),
  para o saldo aparecer uma única vez.

### Grupos de números secundários

Para telas com muitos números (o Painel), use `sections` do `ScreenHeader`
abaixo do número principal:

```tsx
<ScreenHeader
  title="Painel Consolidado"
  stats={[{ label: 'Saldo livre', value: formatBRL(saldo), size: 'lg' }]}
  sections={[
    {
      label: 'Fretes',
      onOpen: () => onNavigate('Motoristas'),
      openLabel: 'Abrir Gestão de Motoristas',
      items: [
        { label: 'Fretes a pagar', value: formatBRL(aPagar), size: 'md' },
        { label: 'Fretes quitados', value: formatBRL(quitados), size: 'md' },
      ],
    },
  ]}
/>
```

- Cada grupo tem o rótulo do assunto em sentence case (13px, semibold, com
  divisória abaixo) e valores de 28px (`stat-sections`, `stat-section`).
- Os grupos ficam lado a lado e quebram linha sozinhos. Sem cartão, sem ícone e
  sem cor de significado.
- Com `onOpen`, o grupo inteiro vira um botão que leva à tela de origem dos
  números. O indicativo é discreto: sublinhado no rótulo e seta em cor secundária
  ao passar o mouse, com contorno azul no foco de teclado. Dê um `openLabel`.
- Contagens e números de apoio continuam no `footnote`.
- `before` coloca uma ação discreta acima do título, como "Voltar ao Histórico"
  em `text-action`.

### Folha com tabela

```tsx
<div className="sheet overflow-x-auto">
  <table className="data-table">
    <thead>
      <tr className="table-head">
        <th>Data</th><th>Motorista</th><th className="num">Total</th><th className="center">Ações</th>
      </tr>
    </thead>
    <tbody>
      <tr className="table-row">
        <td>20/08/2026</td>
        <td>Motorista<span className="cell-sub">ABC-1234</span></td>
        <td className="num">R$ 200,00</td>
        <td className="center"><button className="row-action" title="Editar registro">…</button></td>
      </tr>
    </tbody>
  </table>
</div>
```

- `data-table` define células de 14px com padding 11px 16px. `table-head` faz
  o cabeçalho de 12,5px, peso 400 e cor secundária. `table-row` traz a
  divisória e o hover.
- Números: `num` (à direita, tabular-nums, cor neutra). Valores de apoio, como
  R$/ton: `num cell-secondary`.
- Segunda linha de uma célula: `cell-sub` (12px, secundária).
- Lista vazia: uma linha com `cell-empty`.
- Ações por linha: `row-action` (ícone secundário que fica primário no hover,
  sem vermelho). Os indicadores (cadeado de mês trancado, clipe de anexos) usam
  a cor secundária.
- Não use título dentro da folha quando a tela tem abas. `sheet-heading` fica
  para folhas sem abas, como o Histórico.
- Cabeçalhos em sentence case ("Abater saldo", "R$/ton").
- Se houver seleção, use `checkbox`.

### Folha agrupada

Quando a listagem é agrupada (por exemplo, vendas por cliente), cada grupo é
uma folha própria, uma abaixo da outra, sem cartão externo. Modelo:
`src/components/sales/SalesPanel.tsx`.

```tsx
<div className="space-y-3">
  <div className="flex items-center justify-between px-1 text-small text-fg-secondary">
    <span>2 clientes com valores a receber</span>
    <button className="text-action">Recolher Todos</button>
  </div>
  <div className="sheet overflow-hidden">
    <div className="sheet-group-header" onClick={toggle}>
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-fg-secondary"><ChevronDown /></span>
        <div><span className="font-semibold">Cliente</span><span className="cell-sub">Contato</span></div>
        <span className="text-small text-fg-secondary">1 venda pendente</span>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-small text-fg-secondary">Total a receber</span>
        <span className="font-semibold tabular-nums">R$ 300,00</span>
        <button className="btn-secondary">Gerar PDF</button>
      </div>
    </div>
    <div className="overflow-x-auto border-t border-divider-strong">
      <table className="data-table">…</table>
    </div>
  </div>
</div>
```

- O cabeçalho do grupo é clicável e abre ou fecha a tabela. Botões dentro dele
  chamam `stopPropagation`.
- Quando o grupo não abre nem fecha (como os motoristas em Gestão de
  Motoristas), use `sheet-group-header cursor-default hover:bg-transparent`.
  O nome do grupo fica num `h3` e os contatos em `cell-sub`.
- Ações do grupo (Gerar PDF, Quitar, Reverter) ficam em `btn-secondary`. O azul
  fica só na faixa, porque com vários grupos haveria vários botões principais.
- Contagens e totais do grupo ficam em texto, sem selo e sem cor.
- Um segundo controle de abas (por exemplo "Pendentes | Quitadas") vai na faixa,
  à direita das abas principais, no mesmo `TopBarSlot` de início. Cada lado da
  faixa tem um único dono por vez, para a ordem das cápsulas não variar.

### Estados

```tsx
<button className="state-toggle" title="…">
  {!isDeducted && <span className="status-dot-warning" aria-hidden="true" />}
  {isDeducted ? 'Sim' : 'Não'}
</button>
```

- Estado em texto neutro, sem selo. Use `state-toggle` quando o clique alterna o
  estado, ou texto puro quando não alterna.
- Só a exceção que pede atenção ganha o ponto âmbar (`status-dot-warning`)
  antes do texto. Na Klabin, a exceção é a carga que não abate o saldo ("Não").
- Se a exceção não for clara, use texto neutro sem ponto.
- Quando o estado tem uma ação que mexe com dinheiro (quitar, reverter), a ação
  aparece escrita ao lado do estado, como `text-action`, e não fica só no
  `title`. Exemplo: "• Pendente  Quitar" e "Pago  Reverter".

### Diálogos

- Use `modal-backdrop` > `modal` (com `max-w-sm` ou `max-w-lg`). O título é
  `text-lg font-semibold text-fg` e o fechar no canto é um `row-action`.
- Rótulos com `field-label`. Campos com `field`, `field-select` ou
  `field-date`. Um `textarea.field` ganha altura e redimensionamento vertical.
- Avisos e resumos dentro do diálogo usam `notice` ou `notice-warning`.
- Botões: `btn-secondary` e `btn-primary`. A exclusão confirmada usa
  `btn-danger`, o único botão vermelho. A restauração de backup, que
  sobrescreve os dados, também usa `btn-danger`.

### Linha de configuração

```tsx
<form onSubmit={salvar} className="sheet overflow-hidden">
  <h2 className="sheet-heading">Preferências para novas cargas</h2>
  <SettingRow label="Abater novas cargas do saldo Klabin por padrão" htmlFor="t1" description="…">
    <Switch id="t1" checked={valor} onChange={setValor} />
  </SettingRow>
  <SettingRow label="Saldo livre" description="…">
    <span className="setting-value">{formatBRL(saldo)}</span>
  </SettingRow>
  <div className="setting-footer">
    <SettingFeedback message={feedback} />
    <button type="submit" className="btn-primary">Salvar alterações</button>
  </div>
</form>
```

- `SettingRow`, `Switch` e `SettingFeedback` ficam em
  `src/components/settings/SettingRow.tsx`.
- Um painel de configuração é uma folha (`sheet`). As seções começam com
  `sheet-heading`; uma seção depois da primeira ganha
  `border-t border-divider-strong`. Sem caixa dentro da folha.
- `setting-row`: rótulo à esquerda em 14px e peso normal (`setting-label`),
  descrição curta abaixo em 13px e cor secundária (`setting-desc`), controle à
  direita. As linhas são separadas por `divider`.
- `setting-row-stack` (`stack` no componente): para campo largo, com o controle
  abaixo do rótulo. Formulários de vários campos de texto podem usar a grade com
  `field-label` e `field`.
- `setting-value`: valor somente leitura à direita, em texto neutro.
- `setting-footer`: rodapé com "Salvar alterações" em `btn-primary` à direita e
  a mensagem de retorno ao lado. Ações secundárias da seção (por exemplo, "Testar
  conexão") ficam em `btn-secondary` no `sheet-heading`. Ações por linha
  (Baixar, Restaurar, Reabrir) são `text-action`.
- Mensagens: sucesso em texto secundário, sem verde; erro em `text-danger`;
  aviso real em `notice-warning`. Notas explicativas usam `notice` neutro.
- Estados (aberto, fechado, conectado): texto neutro, com cadeado ou ícone em
  cor secundária e sem selo. Só a exceção ganha o ponto âmbar (por exemplo,
  "Offline" ou armazenamento local indisponível). "Erro" de verdade usa
  `text-danger`.
- Escolha entre opções exclusivas: linhas selecionáveis (`setting-row` como
  botão, com `aria-pressed`) e um ✓ neutro na escolhida.
- Seletor de arquivo nativo fica escondido e é acionado por um `btn-secondary`.

### Aviso flutuante (toast)

```tsx
<div className="toast fixed bottom-5 right-5 z-60 floating-surface">
  <span>{toastMessage}</span>
</div>
```

- Superfície branca (`floating-surface`), borda fina `divider-strong` no lugar
  de sombra e raio `--ds-radius-field` (12px). Não use pílula, porque há
  mensagens longas.
- Texto primário, 13px, peso médio. Sem ponto, ícone ou cor de destaque.
- Fica no canto inferior direito, acima dos modais (`z-60`).
- Hoje todo aviso é neutro: `showToast` não informa o tipo. Para usar o token de
  erro, é preciso antes criar um tipo de aviso (erro, sucesso).

### Larguras de campos estreitos

- Campos estreitos em linhas editáveis usam tokens de largura, não valores
  soltos: `max-w-field-date` (`--ds-width-field-date`, 170px) e
  `max-w-field-rate` (`--ds-width-field-rate`, 130px).
- Para limites que caem na escala de 4px, use a escala do Tailwind
  (`max-w-45` = 180px).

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
