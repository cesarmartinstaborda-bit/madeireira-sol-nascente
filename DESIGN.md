# DESIGN.md — Gestão Klabin (tema claro)

Regras de design do app. Vale para agentes e pessoas. Os valores ficam em
`src/styles/tokens.css`; os componentes base ficam em `src/styles/components/`
(`base.css`, `shell.css` e `screen.css`, importados nessa ordem pelo
`src/index.css`). Este arquivo explica como usar os dois.

## Princípios

- Base sóbria e minimalista: fundo cinza muito claro, superfícies brancas
  sólidas, texto quase preto e um único azul de ação. Do estilo de murais de
  imagens, usamos só as pílulas e os cantos arredondados. Não usamos nome,
  logotipo ou fonte proprietária de nenhuma marca de referência.
- O app é de trabalho: números e tabelas vêm primeiro. A hierarquia nasce de
  tamanho, peso e espaço, não de cor.
- Azul só para a ação principal e o foco. Vermelho e âmbar só para erro ou
  alerta de verdade.
- Textos em sentence case ("Adicionar carga", não "ADICIONAR CARGA").
- Seções se separam por espaço e divisória fina, não por caixas.

## Tokens

Todo valor visual sai de `src/styles/tokens.css`. Não escreva cor, raio, sombra,
largura ou tamanho de fonte soltos em componentes. Se faltar um valor, crie um
token e documente aqui. As variáveis ficam em `--ds-*`; o `@theme inline` do
Tailwind v4 as expõe como utilitários.

| Uso | Token | Utilitário |
|---|---|---|
| Fundo da página | `--ds-bg` `#f5f5f7` | `bg-page` |
| Superfície (folhas, campos) | `--ds-surface` `#ffffff` | `bg-surface` |
| Superfície flutuante | `--ds-floating-bg` | `floating-surface` |
| Preenchimento neutro | `--ds-fill` `#ececf0` / `--ds-fill-hover` `#e3e3e8` | `bg-fill`, `bg-fill-hover` |
| Linha ao passar o mouse | `--ds-row-hover` `#f9f9fb` | `hover:bg-row-hover` |
| Texto primário / secundário / terciário | `--ds-text-primary` `#1d1d1f` / `--ds-text-secondary` `#6e6e73` / `--ds-text-tertiary` `#515154` | `text-fg`, `text-fg-secondary`, `text-fg-tertiary` |
| Destaque (ação e foco) | `--ds-accent` `#0066cc` / `--ds-accent-hover` `#0058b0` | `bg-accent`, `text-accent` |
| Erro | `--ds-danger` `#d70015` | `text-danger` |
| Alerta (texto / fundo) | `--ds-warning` `#b25000` / `--ds-warning-bg` `#fff4e5` | `text-warning`, `bg-warning-bg` |
| Divisórias | `--ds-divider-strong` `#e5e5ea` / `--ds-divider` `#efeff2` | `border-divider-strong`, `border-divider` |
| Borda de campo | `--ds-border-field` `#d2d2d7` | `border-border-field` |
| Fundo do modal | `--ds-overlay` | — |
| Estado ligado (checkbox, alternador) | `--ds-control-on` = texto primário | — |
| Raios | `--ds-radius-pill` 999px, `--ds-radius-sheet` 20px, `--ds-radius-sidebar` 26px, `--ds-radius-field` 12px, `--ds-radius-check` 6px | `rounded-pill`, `rounded-sheet`, `rounded-sidebar`, `rounded-field` |
| Sombra da folha | `--ds-shadow-sheet` | `shadow-sheet` |
| Título de página | 40px, peso 600, `-0.035em` | `text-title` |
| Número de destaque | 46px / 28px, peso 600, `-0.03em` | `text-stat`, `text-stat-sm` |
| Corpo / pequeno | 14px / 12,5px | `text-body`, `text-small` |
| Campos estreitos | `--ds-width-field-date` 170px, `--ds-width-field-rate` 130px | `max-w-field-date`, `max-w-field-rate` |
| Espaçamento | `--ds-space-1..12`, escala de 4px | escala padrão do Tailwind |

Limites que caem na escala de 4px usam a escala do Tailwind (`max-w-45` = 180px).

### Fundo, fonte e números

- O `body` tem `#f5f5f7` e três brilhos radiais presos à janela por um
  `body::before` fixo (âmbar no alto à esquerda, azul no alto à direita, rosa na
  base). São os únicos gradientes do app. A casca é transparente para eles
  aparecerem.
- Fonte Inter Variable, empacotada com `@fontsource-variable/inter`
  (`latin` e `latin-ext`, em `src/styles/fonts.css`). Funciona offline; sem CDN.
- `font-variant-numeric: tabular-nums` no `body`. Números usam a mesma fonte e
  cor neutra: sem `font-mono` e sem cor por valor.

## Componentes base

| Componente | Classe | Observação |
|---|---|---|
| Folha principal | `sheet` | Única superfície com sombra. |
| Título | `page-title` | |
| Botão primário | `btn-primary` | Pílula azul; só para a ação principal. |
| Botão secundário | `btn-secondary` | Pílula `--ds-fill`. |
| Botão destrutivo | `btn-danger` | Único botão vermelho; só em ação confirmada. |
| Ação por linha | `row-action` | Ícone secundário, primário no hover, sem vermelho. |
| Ação em texto | `text-action` | Discreta e neutra (Quitar, Reverter, Recolher todos). |
| Abas segmentadas | `segmented` + `segmented-item` + `segmented-item-active` | Item ativo branco com sombra mínima. |
| Campo | `field`, `field field-select`, `field field-date` | Raio 12px; seta própria no seletor. |
| Rótulo de campo | `field-label` | |
| Busca | `search` | Pílula com lupa embutida. |
| Checkbox | `<input type="checkbox" class="checkbox">` | Nunca o padrão do navegador. |
| Alternador | `<button role="switch" aria-checked class="switch"><span class="switch-thumb"></span></button>` | Estado vem de `aria-checked`. |
| Tabela | `data-table`, `table-head`, `table-row` | Cabeçalho 12,5px, peso 400, cor secundária. |
| Indicador | `stat-label`, `stat-value` ou `stat-value-sm`, `stat-prefix` | `<span class="stat-prefix">R$</span>` antes do número. |
| Modal | `modal-backdrop` > `modal` | Folha branca de 20px sobre fundo escurecido suave. |
| Aviso em linha | `notice`, opcional `notice-warning` ou `notice-danger` | Neutro por padrão. |

Foco: contorno de 2px em `--ds-accent` com 2px de afastamento
(`:focus-visible`). Desabilitado: opacidade 0,4.

## Casca

A casca é montada em `src/App.tsx`, `src/components/Sidebar.tsx` e
`src/components/Header.tsx`.

| Parte | Classe | Medidas (tokens) |
|---|---|---|
| Janela | `app-shell` | Não rola; ocupa `100vh`. |
| Menu lateral | `sidebar floating-surface` | Fixo a 16px das bordas (`--ds-shell-gap`); largura 216px (`--ds-sidebar-width`); raio 26px. |
| Coluna principal | `app-main` | De 248px da esquerda (`--ds-content-left`) a 24px da direita (`--ds-content-right`). |
| Faixa de cápsulas | `topbar` (no `<header>`) | A 16px do topo; 8px entre cápsulas (`--ds-capsule-gap`); não rola. |
| Área de conteúdo | `app-content` (no `<main>`) | 16px abaixo da faixa; única parte que rola. |

A janela usa a moldura nativa do sistema. Não crie `-webkit-app-region` sem
mudar a janela em `electron.js`.

### Menu lateral

- Marca: logotipo de 28px (`sidebar-brand-logo`) e nome da empresa
  (`sidebar-brand-name`, 15px, peso 600). Clicar no logotipo troca o logotipo
  personalizado.
- Item (`nav-item`): ícone de linha de 18px na cor do texto, rótulo
  (`nav-label`) de 13,5px na cor terciária e contador opcional (`nav-count`),
  número simples de 12px em cor secundária.
- Item ativo (`nav-item-active`): fundo `--ds-fill`, texto primário, peso 500,
  sem sombra.

### Superfície flutuante

O material do menu, das cápsulas e do aviso flutuante vem só de
`floating-surface`, hoje branco sólido (`--ds-floating-bg`). As outras classes
(`sidebar`, `capsule`, `segmented`, `search`, `toast`) cuidam só da geometria.
Não repita `background-color`, sombra ou `backdrop-filter` nelas.

### Cápsulas da faixa

| Cápsula | Marcação |
|---|---|
| Botão ou informação | `<button class="capsule floating-surface">` (ou `<div>`) |
| Ação principal (azul) | `<button class="capsule capsule-primary">` |
| Abas segmentadas | `<div class="segmented floating-surface">` (ativo em `--ds-fill`) |
| Busca | `<input class="search capsule-search floating-surface">` |

Uma tela põe cápsulas na faixa com `TopBarSlot` (`src/components/shell/TopBar.tsx`):

```tsx
<TopBarSlot side="start">
  <div className="segmented floating-surface">…abas…</div>
</TopBarSlot>
<TopBarSlot side="end">
  <input className="search capsule-search floating-surface" placeholder="Buscar" aria-label="Buscar" />
  <button type="button" className="capsule capsule-primary">…ação…</button>
</TopBarSlot>
```

- `start` fica à esquerda e encolhe; `end` fica à direita, antes das cápsulas
  globais (Saldo livre e CSV). Cada lado tem um único dono por vez.
- Estado e handlers ficam na tela; só o lugar do JSX muda.
- Sem destino montado (teste que renderiza a tela sozinha), o slot não
  renderiza nada. Teste dentro do `TopBarProvider` com os `TopBarTarget` ou pelo
  `App`.
- Para esconder algo da faixa global numa rota, use as checagens de
  `shell/screenRoutes.ts` (`isKlabinRoute`, `showsBalanceStat`).

## Padrão de tela

Cada tela segue esta ordem: abas e ações na faixa, título com números de
destaque e a folha com a tabela. A tela Klabin é o modelo.

### Faixa

- Abas no lado `start`, com a contagem no rótulo entre parênteses.
- No lado `end`, nesta ordem: busca, ações secundárias (cápsulas brancas) e uma
  única ação principal (`capsule-primary`), que acompanha a aba ativa.
- A busca só liga a interface a um filtro existente.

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

- `ScreenHeader` fica em `src/components/shell/ScreenHeader.tsx`, marcado com
  `data-screen-header`. Toda tela renderiza o próprio.
- `subtitle` só quando traz informação que o título não traz.
- `size: 'lg'` (46px) para o único número principal; `'md'` (28px) para os
  demais. Rótulo de 13px em cor secundária.
- `value` recebe o texto já formatado; o "R$" é separado só na exibição.
- Use os números que a tela já calcula. Sem cartão, sem ícone, sem cor.
- Um número no destaque não se repete na faixa nem em cartão. O saldo livre é
  destaque na Klabin e no Painel; ali a cápsula global some (`showsBalanceStat`).
- Números de apoio vão em `footnote` (`stat-footnote`, 13px, secundária).
- `testId` num item vira `data-testid` do valor.
- `before` coloca uma ação discreta acima do título ("Voltar ao Histórico").

### Grupos de números secundários

Para telas com muitos números (o Painel), use `sections`:

```tsx
<ScreenHeader
  title="Painel Consolidado"
  stats={[{ label: 'Saldo livre', value: formatBRL(saldo), size: 'lg' }]}
  sections={[{
    label: 'Fretes',
    onOpen: () => onNavigate('Motoristas'),
    openLabel: 'Abrir Gestão de Motoristas',
    items: [{ label: 'Fretes a pagar', value: formatBRL(aPagar), size: 'md' }],
  }]}
/>
```

- Rótulo do assunto em sentence case (13px, semibold, divisória abaixo) e
  valores de 28px (`stat-sections`, `stat-section`). Grupos lado a lado.
- Com `onOpen`, o grupo vira botão para a tela de origem: sublinhado no rótulo
  e seta secundária no hover, contorno azul no foco. Dê um `openLabel`.

### Folha com tabela

```tsx
<div className="sheet overflow-x-auto">
  <table className="data-table">
    <thead>
      <tr className="table-head"><th>Data</th><th className="num">Total</th><th className="center">Ações</th></tr>
    </thead>
    <tbody>
      <tr className="table-row">
        <td>20/08/2026<span className="cell-sub">ABC-1234</span></td>
        <td className="num">R$ 200,00</td>
        <td className="center"><button className="row-action" title="Editar registro">…</button></td>
      </tr>
    </tbody>
  </table>
</div>
```

- `data-table`: células de 14px, padding 11px 16px.
- Números em `num` (à direita, neutros); valores de apoio em `num cell-secondary`.
- Segunda linha da célula: `cell-sub`. Lista vazia: linha com `cell-empty`.
- Indicadores (cadeado, clipe) em cor secundária.
- Sem título dentro da folha quando a tela tem abas; `sheet-heading` só para
  folhas sem abas, como o Histórico.

## Folha agrupada

Listagem agrupada (vendas por cliente, fretes por motorista): uma folha por
grupo, uma abaixo da outra, sem cartão externo. Modelo:
`src/components/sales/SalesPanel.tsx`.

```tsx
<div className="sheet overflow-hidden">
  <div className="sheet-group-header" onClick={toggle}>
    <div className="flex items-center gap-3 min-w-0">
      <span className="text-fg-secondary"><ChevronDown /></span>
      <div><span className="font-semibold">Cliente</span><span className="cell-sub">Contato</span></div>
    </div>
    <div className="flex items-center gap-3">
      <span className="font-semibold tabular-nums">R$ 300,00</span>
      <button className="btn-secondary">Gerar PDF</button>
    </div>
  </div>
  <div className="overflow-x-auto border-t border-divider-strong">
    <table className="data-table">…</table>
  </div>
</div>
```

- O cabeçalho abre e fecha a tabela; botões dentro dele chamam
  `stopPropagation`.
- Grupo que não recolhe: `sheet-group-header cursor-default hover:bg-transparent`,
  nome num `h3` e contatos em `cell-sub`.
- Ações do grupo em `btn-secondary`; o azul fica só na faixa.
- Contagens e totais em texto, sem selo e sem cor.
- Um segundo controle de abas ("Pendentes | Quitadas") vai na faixa, no mesmo
  `TopBarSlot` de início.

## Linha de configuração

```tsx
<form onSubmit={salvar} className="sheet overflow-hidden">
  <h2 className="sheet-heading">Preferências para novas cargas</h2>
  <SettingRow label="Abater novas cargas do saldo Klabin por padrão" htmlFor="t1" description="…">
    <Switch id="t1" checked={valor} onChange={setValor} />
  </SettingRow>
  <div className="setting-footer">
    <SettingFeedback message={feedback} />
    <button type="submit" className="btn-primary">Salvar alterações</button>
  </div>
</form>
```

- `SettingRow`, `Switch` e `SettingFeedback` ficam em
  `src/components/settings/SettingRow.tsx`.
- Painel de configuração é uma folha; seções começam com `sheet-heading`, e as
  seguintes ganham `border-t border-divider-strong`.
- `setting-row`: rótulo (`setting-label`, 14px) e descrição (`setting-desc`,
  13px, secundária) à esquerda, controle à direita.
- `setting-row-stack` (`stack`): controle abaixo do rótulo, para campo largo.
- `setting-value`: valor somente leitura, neutro.
- `setting-footer`: "Salvar alterações" em `btn-primary` à direita e a mensagem
  ao lado. Ações secundárias da seção em `btn-secondary` no `sheet-heading`;
  ações por linha em `text-action`.
- Opções exclusivas: linhas selecionáveis (`setting-row` como botão, com
  `aria-pressed`) e um ✓ neutro na escolhida.
- Seletor de arquivo nativo escondido, acionado por um `btn-secondary`.

## Estados

```tsx
<button className="state-toggle" title="…">
  {!isDeducted && <span className="status-dot-warning" aria-hidden="true" />}
  {isDeducted ? 'Sim' : 'Não'}
</button>
```

- Estado em texto neutro, sem selo. `state-toggle` quando o clique alterna;
  texto puro quando não alterna.
- Só a exceção que pede atenção ganha o ponto âmbar (`status-dot-warning`). Na
  Klabin, é a carga que não abate o saldo. Se a exceção não for clara, sem ponto.
- Ação que mexe com dinheiro (quitar, reverter) aparece escrita ao lado do
  estado, como `text-action`: "• Pendente  Quitar", "Pago  Reverter".
- Estados de configuração (aberto, fechado, conectado): texto neutro com ícone
  secundário. "Erro" de verdade usa `text-danger`.

## Avisos e diálogos

### Diálogos

- `modal-backdrop` > `modal` (com `max-w-sm`, `max-w-md` ou `max-w-lg`). Título
  `text-lg font-semibold text-fg`; o fechar no canto é um `row-action`.
- Rótulos em `field-label`; campos em `field`, `field-select` ou `field-date`.
- Resumos e alertas dentro do diálogo em `notice` ou `notice-warning`.
- Botões `btn-secondary` e `btn-primary`. Exclusão confirmada e restauração de
  backup usam `btn-danger`.
- Não use `confirm()`, `alert()` nem `prompt()` do navegador.

### Mensagens em linha

Sucesso em texto secundário, sem verde; erro em `text-danger`; alerta real em
`notice-warning`; nota explicativa em `notice` neutro.

### Aviso flutuante (toast)

```tsx
<div className="toast fixed bottom-5 right-5 z-60 floating-surface">
  <span>{toastMessage}</span>
</div>
```

- Superfície flutuante branca, borda fina `divider-strong` no lugar de sombra,
  raio de campo (12px; pílula não serve para mensagens longas).
- Texto primário, 13px, peso médio. Sem ponto, ícone ou cor.
- Canto inferior direito, acima dos modais (`z-60`), por 3,5 segundos.
- Todo aviso é neutro: `showToast` não informa o tipo. Para usar o token de
  erro, é preciso antes criar um tipo de aviso (erro, sucesso).

## O que evitar

- Cores néon (verde, rosa, laranja, roxo) em valores, ícones ou fundos.
- Cores fixas (`#12151a`, `bg-slate-*`, `text-white`) e valores soltos entre
  colchetes; crie um token.
- Selos e pílulas coloridas em células de tabela ou contadores do menu.
- Quadradinhos coloridos atrás de ícones de indicadores.
- Rótulos em maiúsculas ou com espaçamento entre letras (`uppercase`,
  `tracking-*`).
- Card dentro de card. Dentro de uma folha, use divisórias e espaço.
- Sombras fora da folha principal e da aba ativa.
- Vidro, transparência ou `backdrop-filter` fora de `floating-surface`.
- Gradientes ou brilhos decorativos fora do fundo global.
- `font-mono` para números.
- Checkbox, seletor ou data com a aparência padrão do navegador.
- Cápsulas montadas dentro do conteúdo quando o lugar delas é a faixa.

## Notas de manutenção

- O estado ligado de checkbox e alternador usa o texto primário, não o azul,
  porque o azul fica reservado à ação e ao foco. Para mudar, troque
  `--ds-control-on`.
- As setas do seletor e a lupa da busca são SVGs embutidos na cor `#6e6e73`,
  que repete `--ds-text-secondary`. Se esse token mudar, atualize os SVGs em
  `src/styles/components/base.css`.
- Cada arquivo de `src/styles/components/` fica abaixo de 500 linhas. A ordem
  de importação no `src/index.css` faz parte da cascata: não a troque.

## Código escondido (Google Drive)

O dono não usa Google nem Drive. A interface do Drive está desligada, mas o
código continua no lugar, porque o login, a reconexão da sessão e a
sincronização com o Firestore dependem dele. Não altere esse código numa etapa
visual e não crie cápsula nem aviso de Google ou Drive.

Chaves em `src/config/hiddenFeatures.ts`:

| Chave | Valor | O que desliga |
|---|---|---|
| `GOOGLE_DRIVE_UI_VISIBLE` | `false` | Cápsula do Google Drive na faixa e aba "Google Drive" em Configurações. |
| `GOOGLE_DRIVE_PDF_AUTOUPLOAD` | `false` | Cópia automática ao Drive de cada PDF gerado e o aviso depois dela. |

Pontos marcados com `OCULTO-GOOGLE-DRIVE`:

- `src/App.tsx`: sem envio automático e sem aviso depois do PDF.
- `src/components/Header.tsx`: cápsula escondida; o `initAuth` continua.
- `src/components/ConfiguracoesAjustes.tsx`: explorador do Drive não renderizado.
- `src/components/settings/useSettingsController.ts`: aba fora da navegação.
- `src/utils/pdf/base.ts`: cópia automática ao Drive desligada.
- `src/styles/legacy-hidden.css`: as duas variáveis antigas
  (`--graphite-border-subtle`, `--graphite-text-secondary`) que só o
  `GoogleDriveExplorer` usa. Sai junto com esse código.

Componentes escondidos, com visual antigo preservado: `GoogleDriveExplorer`,
`GoogleSignInButton` e `components/drive/`.

Fora do escopo do design também: os utilitários de PDF e imagem
(`src/utils/pdfVisualStyle.ts`, `src/utils/maoDeObraImage.ts`), os PDFs e o
DANFE, que têm paleta própria.

## Próxima etapa: Liquid Glass

A Parte A (interface no tema claro) está concluída. A próxima etapa aplica o
Liquid Glass só à classe `floating-surface`: menu lateral, cápsulas da faixa e
aviso flutuante. Folhas, tabelas, campos e diálogos continuam brancos e
sólidos. Como o material está concentrado nessa classe, a troca deve mexer só
na regra de `floating-surface` em `src/styles/components/shell.css` e nos
tokens de que ela precisar.
