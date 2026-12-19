# Plano de desenvolvimento — Polv com Rune

> **Status (19/12/2026): substituído.** Após a análise comparativa, a stack do
> MVP foi mantida em **Tauri 2 + React 19 + TypeScript + Vite + Rust/SQLite**
> (ver `PRD.md` v2.4 e `.specs/STATE.md` AD-001). Este documento fica como
> registro da avaliação do Rune e não é o plano vigente; o plano aprovado é
> `.specs/features/workspace-mvp/plan.md`.

**Status:** proposta em avaliação — **Fase 0 (spike gate) obrigatória antes de fechar a stack**.
**Base analisada:** Rune `dev` @ `d58f7ea879c0fd0757fbf0556172a854e539e528` (19/12/2026, MIT, pré-1.0); Polv PRD v2.3; `DESIGN-PLAN.md` (8/8 blocos concluídos); `Workspace.html` **v23** no OpenDesign (`Polv · Design do produto`, `c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3`); Design System `ds-liquen` **v0.4** (`DESIGN.md`, `assets/tokens.*`, `ui_kits/workspace/`).

> Este documento substitui a direção de stack descrita no PRD v2.2 (Tauri 2 + React/TS + React Flow/tldraw + Zustand + Tiptap + xterm.js) como **candidata principal**. A troca só vira decisão fechada se a Fase 0 passar nos critérios abaixo.

## 1. Resumo da análise

**Vale testar Rune a sério? Sim.** O encaixe é forte para o produto que o design já descreve — app local-first, single-user, desktop nativo, canvas espacial, muitos componentes próprios, acessibilidade e verificação por agente — e Rune oferece peças prontas que atacam justamente os pontos mais caros: canvas com zoom/pan/cola/seleção/teclado/ARIA (`rune-kit::NodeGraph` e `zoom_pan::Canvas`), shell com sidebar e painel dividido, diálogos/popovers/selects/toasts, editor de texto rico com IME, Markdown com streaming, tokens temáticos, fontes embarcadas, acessibilidade nativa nas três desktops + web, empacotamento Linux (`.deb`/AppImage) e ferramentas headless (`--snap`, `--tree`, `--script`, `--video`) para o agente verificar o próprio trabalho.

**O custo principal também é claro:** Rune não renderiza HTML/CSS nem reaproveita o `Workspace.html` (6.549 linhas: 2.402 CSS + 4.113 JS). O protótipo e o Design System em HTML continuam sendo a **especificação visual e comportamental**, mas toda a UI do produto precisa ser reimplementada em Rust (views `fn(&S, &mut Cx<S>) -> El`). Além disso, Rune é **pré-1.0**, preso a um `dev rev`, e a integração com OpenCode/ACP, SQLite/FTS5 e CLI local precisam ser feitas em Rust (o POC Electrobun/Bun/React atual não roda dentro do Rune).

Por isso o plano divide a decisão em duas camadas:

1. **Fase 0 — spike gate (4–6 dias úteis):** provar os pontos de risco em pedaços reais e descartáveis, sem investir nas fatias A–D antes do GO.
2. **Fatias A–D:** só começam com o gate aprovado; seguem a ordem e o escopo do `DESIGN.md` (A Workspace espacial → B Sala da task → C Sessões com agente real → D Decisão e containers).

## 2. O que foi analisado

| Fonte | O que foi lido | Conclusão prática |
| --- | --- | --- |
| Rune (repo `anomalyco/rune`, `dev` @ `d58f7ea…`) | `README.md`, `ARCHITECTURE.md`, `PLAN.md`, `REACT.md`, `ELECTRON.md`, `WEB.md`, `crates/rune/README.md`, `crates/rune-kit/README.md`, `crates/rune-cli/README.md`, `examples/README.md` e código de `node_graph`, `zoom_pan`, `shell/split`, `markdown`, `rune-edit`, tokens e acessibilidade | Cobre a maior parte da UI e do ferramental; é pré-1.0 e exige spike em canvas, fidelidade visual, edição rica e integração Rust com OpenCode/SQLite |
| OpenDesign — `Workspace.html` v23 | Estrutura, tokens CSS, breakpoints (320–1500 px), 9 tipos de node, 3 boards, 8 telas de foco + Sala, onboarding, busca/Memória, Configurações, estados de sistema, undo, templates | É uma especificação rica e completa; o porte para Rune é reescrita, não embed |
| OpenDesign — DS `ds-liquen` v0.4 + `DESIGN.md` | Tokens (`assets/tokens.*`, `colors_and_type.css`), fontes (Fraunces, Inter, IBM Plex Mono), kit `ui_kits/workspace/`, inventário de componentes, acessibilidade WCAG 2.2 AA, tema claro único | Tokens podem virar `Kit`/`KitExt` em Rune; o visual editorial precisa de componentes Rune próprios (não usar o tema OpenCode como identidade) |
| POC atual (`poc/`) | Electrobun + Bun + React + `@opencode/client` + SQLite; CLI experimental `polv context/apply/attach/evidence/export` | Aproveita-se o aprendizado de protocolo/OpenCode, schema de contexto e testes de CLI; a camada Bun/React/webview sai |

## 3. Encaixe requisito × Rune

### 3.1 O que encaixa bem

| Necessidade da Polv (PRD/design) | Recurso do Rune | Avaliação |
| --- | --- | --- |
| App desktop local-first, um processo, sem servidor | Rune nativo em Rust; `AppSpec`/`Runtime` com estado `S` e views puras; `rune bundle` gera diretório FHS, `.tar.gz`, `.deb` e AppImage no Linux | **Forte** — valida no spike de build/empacotamento |
| Canvas global/infinito com pan/zoom, seleção múltipla, marquee, nós arrastáveis, conexões e legenda | `rune-kit::NodeGraph` (`node-graph`/`zoom-pan` no bundle `studio`): pan/zoom por ponteiro/teclado, marquee, multi-seleção, nudge por setas, culling de viewport, grupos/parent, arestas com estilo/rótulo/cor/router custom, `ViewportSnapshot`, ARIA; `node_view` aceita controles interativos dentro do card | **Forte, com ressalvas** — portas/grafo são orientadas a portas; validar nós livres, resize, containers e relações tracejadas; fallback: `zoom_pan::Canvas` + `El::virtual_items` + `Live` |
| Cards de node ricos e vivos (Nota, Documento, Contexto, Sessão, Task, Aprovação, Artefato, Kanban, Lista) | `node_view` custom + primitivas `El` (flex/grid, raios, bordas, sombras, SVG/`Shape`, `Pixels`); `Live<T>`/`LiveText` para mudanças de alta frequência sem recommitir a view | **Forte** — a silhueta visual da Polv é reimplementável; exige biblioteca interna de componentes |
| Rail ameixa recolhível, drawer estreito | `rune-kit::shell` (`Sidebar`, `SidebarToggle`, `SplitView`, `PaneState`), ou shell próprio com `el()` | **Forte** — adaptar comportamento e tokens ao layout Polv |
| Sala da task com duas colunas redimensionáveis | `SplitView`/divisor com arraste e teclado, `Dialog`/modal com foco preso e retorno de foco; abas e listas com scroll próprio | **Forte** — validar proporção 46/54, limites 30–70% e abas móveis |
| Overlays: pickers, selects, menus, confirmação, toasts, undo, banners | `Dialog`, `Popover`, `HoverCard`, `Select`, `Combobox`, `PopupList`, `Menu`/`context_menu`, `Toast`/`ToastRegion`, `Callout`, `Tooltip`, `Badge`, `Checkbox`, `RadioGroup`, `Field`/`TextInput`/`TextArea` | **Forte** — usar como base comportamental/acessível e vestir com tokens Polv |
| Documentos e mensagens em Markdown (inclusive streaming do agente) | `rune-kit::Markdown` (CommonMark + GFM: tabelas, listas/tasks, citações, código, links; streaming incremental com cache de parse; realce de sintaxe; `mermaid` com 17 diagramas; `find` para busca) | **Forte** — leitura de Documento e streaming de chat saem quase prontos |
| Nota/Documento com edição completa em foco | `rune-edit::TextEdit`: multi-linha, marcas inline (negrito/itálico/sublinhado/cor), blocos (parágrafo, listas, citação, código), pills, undo, multi-caret, IME nativo, clipboard HTML | **Médio-alto** — não é Tiptap nem Markdown nativo; decidir entre editor rico + conversão ou Markdown fonte + prévia; documentos muito longos ainda usam `String` contígua (rope é Target) |
| Código/terminal futuro | `CodeEditor`/`CodeView` (realce, gutter, fold), `terminal-grid` no core do Rune, `ansi_log` no kit | **Promissor** — fora do MVP; não bloquear a decisão nele |
| Busca local full-text (título/texto/tags, sem acento) | Fora do framework: `rusqlite` com SQLite embutido + FTS5 (`unicode61 remove_diacritics 2`, testar pt-BR) na camada Rust; consultas off-thread com `rune::Latest<T>` | **Forte** — Rune não traz banco, mas a camada Rust resolve |
| Persistência local, export/import, undo, snapshots | Estado Rust + SQLite (WAL, migrações, IDs estáveis) + arquivos de artefato; `AppSpec::poll`/`task::spawn`/`AppHandle::update_if`; `rune::machine` para fluxos modais/temporizados | **Forte** — arquitetura clara em crates |
| Agente real (OpenCode primeiro; ACP/CLI depois) | Serviço em segundo plano Rust (subprocesso/HTTP+SSE) + canais para a UI; `rune-http` (HTTP/1.1 bloqueante, sem dependências) ou `reqwest`/`ureq`; streaming de texto com `LiveText`/commits | **Médio** — a construir; `@opencode/client` do POC é JS/Bun e não é reutilizável diretamente |
| CLI local para agentes/skills na mesma API/sem lógica duplicada | Crate `polv-cli` em Rust compartilhando `polv-core`/`polv-store` com o app | **Forte** — mesmo processo de build, mesmo domínio |
| Acessibilidade WCAG 2.2 AA (teclado, foco, leitor de tela, reduced motion, contraste) | `role`, `label`, `help`, `.focusable`, `focus_group`, modal com poda de fundo, foco/retorno de foco; árvore de acessibilidade nativa (AT-SPI2 no Linux, UIA no Windows, NSAccessibility no macOS, TalkBack, VoiceOver), mirror DOM no web; `Reduce Motion`; `Kit::forced` para forced-colors; `--tree`/`accessibility_json` para testes | **Forte** — validar AT-SPI2/Orca, zoom 200% e reflow 320 px no spike |
| Design System / tokens / fontes | `Kit` (Palette, Type, Radius, Motion, Elevation, Metrics) + `KitExt` para tokens próprios + `Theme::from_json`; `AppSpec::fonts` aceita TTF/OTF/TTC/WOFF2/variáveis; ícones SVG/`Shape`/`Icon` | **Médio-alto** — a Polv tem tokens e componentes editoriais próprios; mapear `assets/tokens.json` → crate de tema Rust e validar por snapshots |
| Verificação por agente e desenvolvimento rápido | Headless com o mesmo renderer/layout em relógio virtual: `--snap`, `--tree`, `--script`, `--trace`, `--video`, `--playground`/stories, `Runtime` headless + ações de acessibilidade; `rune dev` com hot-patch de funções e `rune check` de pinos | **Muito forte** — encaixa no modo de trabalho com agentes |
| Web e mobile | Web `wasm32` (WebGPU + fallback CPU `CpuPainter`, DOM de acessibilidade, mirror de inputs, Playwright smoke); Android construído; iOS em andamento com lacunas de polimento de input | **Médio** — o alvo do MVP é desktop local-first; web/mobile ficam para depois e não entram como bloqueio do GO |

### 3.2 Lacunas e pontos de atenção

1. **Pré-1.0 e sem PRs:** pinar um `dev rev` (recomendado pelo próprio Rune; `dev` não é reescrito) e usar `rune check`/`.rune-pin.json`. Atualização de rev em PR isolado, com `cargo check` + suíte headless + snapshots. Não depender de itens marcados **Target** no `PLAN.md` do Rune (render thread dedicada, rope no `TextEdit`, polimento iOS, menus nativos Linux).
2. **Reescrita da UI:** o `Workspace.html` v23 é especificação, não código de produção. O app Rune não tem DOM/CSS/JSX. Estimar o custo desde já e construir um kit interno `polv-ui` (botões, campos, tags, badges, cards, listas, diálogos, pickers) na Fatia 0, com snapshots de referência.
3. **Fidelidade visual e layout:** o layout do Rune (Taffy flex/grid/block) difere do CSS: itens não encolhem por padrão, texto não quebra sem `.wrap()`, bordas consomem 0 pt, alinhamento não propaga por wrappers. O design usa Fraunces/Inter/IBM Plex Mono, escala editorial + `--lq-min-*`, tema claro único, 320 px sem overflow e `prefers-reduced-motion`. Tudo isso precisa de testes de layout/snapshot e revisão visual contra o protótipo.
4. **Canvas:** `NodeGraph` é um editor de grafo com portas; a Polv tem nodes livres (sem portas visíveis), seis tipos de relação com tracejado/rótulo, containers Kanban/Lista com interação interna, resize de containers e sub-canvas/fases. O `node_view` aceita controles interativos, mas resize de node e containers aninhados não são API pronta — provar no spike; se não atender, cair para canvas próprio com `zoom_pan::Canvas` + `El::virtual_items` + `Live` (já usados nos exemplos `playground`/`sketch`).
5. **Editor rico × Markdown:** `TextEdit` é rico (marcas/blocos/HTML), não guarda Markdown como fonte. Definir no spike: (a) `TextEdit` + exportação/importação própria de Markdown, ou (b) edição em Markdown (fonte) + prévia renderizada. Documentos longos: `TextEdit` ainda usa `String` contígua; medir com 10+ seções/50+ mensagens.
6. **OpenCode/ACP em Rust:** o POC atual usa `@opencode/client` em Bun (descoberta do serviço, assinatura de eventos, criação/remoção de sessão). No Rune isso vira um adaptador Rust (HTTP/SSE e/ou ACP/CLI com subprocesso). Se a API do serviço exigir biblioteca JS, opção de sidecar mínimo; mas o caminho preferido é Rust direto para manter um único processo e o empacotamento simples.
7. **Linux:** sem WebKitGTK; requer `libxkbcommon`/`libwayland-client` em runtime e Vulkan (com fallback CPU-first). `popup_menu` nativo não é suportado no Linux — menus devem ser in-window (o design da Polv já pede menus próprios). Testar Wayland e X11, AT-SPI2/Orca, `rune bundle` e abertura em máquina limpa.
8. **Plataformas:** o MVP é desktop local-first. Recomendação: validar primeiro em **Linux x86-64** (ambiente atual), mantendo o código portável para macOS/Windows (Rune já cobre), sem prometer web/mobile no MVP. Web/WASM e Android/iOS entram como fatias posteriores após o gate de desktop.
9. **Governança do Design System:** `Workspace.html`/`ds-liquen` continuam no OpenDesign como fonte de design e previews; o runtime Rune terá tokens Rust gerados/derivados de `assets/tokens.json`, com teste de sincronia para evitar deriva entre HTML e app.

## 4. Arquitetura proposta

Workspace Cargo único (um binário desktop + CLI), sem IPC entre processos para a UI:

```text
polv/
├── Cargo.toml                    # workspace, pin exato do Rune em [workspace.dependencies]
├── crates/
│   ├── polv-core/                # domínio: Workspace, Board, Node, Relation, Task, Room,
│   │                             # templates, invariantes, undo/redo, eventos, validação
│   ├── polv-store/               # SQLite (rusqlite bundled) + FTS5, migrações, artefatos,
│   │                             # snapshots/versões, export/import JSON
│   ├── polv-agents/              # adaptadores ACP/CLI; OpenCode primeiro (descoberta, HTTP/SSE,
│   │                             # sessões, streaming, cancelar/retry); roda fora da UI thread
│   ├── polv-cli/                 # CLI local (context, apply, attach, evidence, export, templates)
│   │                             # mesma camada de serviço do app
│   ├── polv-ui/                  # tema Polv (Kit/KitExt), fontes, ícones, componentes do DS
│   ├── polv-app/                 # binário Rune: AppSpec, estado S, views, telas, atalhos
│   └── polv-testkit/             # cenários headless, fixtures, snapshots e asserts de a11y
└── poc/                          # histórico (Electrobun/Bun/OpenCode) — não é o runtime alvo
```

### Princípios de implementação

- **Estado único e explícito:** `S` no app guarda workspace carregado, seleção, câmera/view atual, filtros, overlays, campos `TextEdit`, estado de streaming e pendências; views são funções puras `fn(&S, &mut Cx<S>) -> El`. Nada de lógica de domínio dentro da view.
- **Domínio separado da UI:** `polv-core` não depende de Rune; `polv-store` só depende de SQLite; `polv-ui`/`polv-app` dependem de Rune. Isso permite testar invariantes e CLI sem abrir janela e reduz o custo de um eventual fallback.
- **Trabalho lento fora da UI thread:** abrir/salvar banco, busca FTS, arquivos grandes, chamadas ao OpenCode e streaming ficam em `rune::task::spawn`/`serve` (ou threads do adaptador), entregando resultados via canal + `AppSpec::poll`/`AppHandle::update_if`/`Latest<T>`. A UI nunca bloqueia em I/O ou rede.
- **Streaming e eventos:** o adaptador OpenCode traduz eventos em mensagens tipadas (`SessionDelta`, `SessionStatus`, `ApprovalRequested`, etc.); a UI aplica commits incrementais (texto do agente via `LiveText`/`Markdown` em streaming quando possível) e mantém snapshots por envio conforme o PRD.
- **Persistência:** arquivo SQLite no diretório de dados do app (WAL, `foreign_keys`, migrações versionadas) + diretório de artefatos por hash; IDs estáveis; FTS5 sincronizada por triggers ou pela camada de serviço; export/import JSON validado com o mesmo schema do PRD/DESIGN.md. Nada de escrever em banco interno de outra ferramenta (ex.: `app.sqlite` do OpenDesign).
- **Tema e fontes:** `PolvTokens` implementando `KitExt` (cores semânticas da marca, superfícies de node, escala `--lq-min-*`, raios, motion) sobre `Kit`; cores derivadas do JSON de tokens; fontes embarcadas via `AppSpec::fonts` (`include_bytes!`), sem descoberta de fontes do sistema. Ícones como `Shape`/SVG inline (sem depender de glifos de fonte).
- **Acessibilidade como contrato:** todo controle com `role`/`label`/foco/teclado; diálogos com `modal` + `focus_return`; anúncios via `Tx::announce`; alvos ≥ 24 px (44 px preferido); foco visível 2 px; `Reduce Motion` respeitado; cores nunca sozinhas (ícone + texto + cor). Testes de a11y via árvore headless.
- **Agentes/CLI na mesma superfície:** `polv-cli` e o app usam os mesmos serviços de `polv-core`/`polv-store`, sem lógica duplicada; comandos iniciais do PRD (`context`, `apply`, `attach`, `evidence`, `export`, templates) preservados e cobertos por testes.

## 5. Fase 0 — Spike gate (bloqueante)

**Objetivo:** provar ou refutar a stack Rune nos pontos de maior incerteza, com entregáveis pequenos e reais. **Timebox:** 4–6 dias úteis. Local sugerido: `crates/` do workspace (ou branch `spike/rune`) — o que passar vira base da Fatia A; o que não passar é descartado com relatório.

| # | Experimento | Como provar | Critério de PASS |
| --- | --- | --- | --- |
| S1 | Build/execução/empacotamento Linux | `rune new`/workspace com `rune` pinado; `cargo test`; abrir janela em Wayland/X11; `rune bundle` gerando `.deb`/AppImage; testar fallback CPU (`RUNE_CPU_FIRST=only`) e GPU | App abre, renderiza fontes embarcadas, fecha limpo; pacote instala/abre em ambiente limpo; `rune check` sem erros de pin |
| S2 | Tema + telas de referência | `polv-ui`: tokens do DS mapeados para `Kit`/`KitExt`, Fraunces/Inter/IBM Plex Mono; renderizar onboarding, shell/rail recolhida, board com nodes, Sala da task, foco de Nota/Documento e Configurações em 1440, 390 e 320 px | Zero hex/tamanho solto fora do tema; 320 px sem overflow; foco/teclado funcionando; árvore de a11y presente; snapshots comparados com o `Workspace.html` v23 (diferenças visuais revisadas e aceitas) |
| S3 | Canvas espacial | 100–300 nodes de tipos diferentes + 6 relações; pan/zoom (ponteiro/teclado), marquee, multi-seleção, nudge, abrir foco por Enter/duplo clique, legenda/filtros, arrastar card Kanban entre colunas, checkbox da Lista, resize de container, sub-canvas/fase; medir frame p50/p95 com `--trace`/ferramentas | Interações e teclado funcionam em `NodeGraph` com `node_view` (ou decisão fundamentada de usar canvas próprio com `zoom_pan`/`virtual_items`); culling/performance aceitável com 300 nodes; sem perda de vínculo ao mover/remover referências |
| S4 | Sala da task + texto/Markdown | `SplitView` 46/54 com limites 30–70% por ponteiro e teclado; abas de conversa; leitor Markdown; edição de Nota/Documento (rico ou fonte+prévia); bandeja recolhível; streaming de resposta; estados offline/erro/retry; 320 px | Layout e foco corretos em 1440/390/320; editar incrementa versão e dispara aviso “fonte mudou”; streaming não reconstrui a tela toda; critérios de acessibilidade do bloco #4/#7 atendidos |
| S5 | Dados + OpenCode + CLI | SQLite+FTS5 (busca sem acento), export/import, undo; adaptador OpenCode em Rust: descobrir serviço, criar sessão, receber eventos/streaming, cancelar/retry, encerrar; CLI `context/apply/attach/evidence` sobre o mesmo banco | Testes de integração passam com serviço real do OpenCode; busca encontra termos sem acento; CLI e app leem o mesmo estado; nenhum bloqueio da UI thread |
| S6 | Acessibilidade e robustez | `--tree`/`accessibility_json`, navegação só de teclado nos fluxos principais, AT-SPI2 (Orca) num fluxo, zoom 200% (ou escala equivalente), conteúdo extremo (título 120, 12 tags, 52 mensagens, 66 cards, 12 seções) | Fluxos críticos operáveis por teclado; árvore expõe nomes/estados; sem clipping/overflow em 320 px; redução de movimento respeitada |

**Gate:** GO se S1–S5 passarem sem bloqueio e S6 sem falha crítica; senão, **NO-GO/ajuste** com relatório curto (o que falhou, custo de contorno, impacto). Fallback registrado: manter a stack anterior (Tauri 2/React) ou um híbrido, reavaliando o PRD. A decisão final fica registrada aqui e no PRD.

## 6. Fatias de entrega (após GO)

A ordem segue `DESIGN.md` › Roteiro de implementação. Os blocos de design #1–#8 já estão concluídos e servem de especificação pronta; a implementação transforma cada bloco em telas/testes.

### Preparação (dentro da Fatia A)

- Workspace Cargo, pin do Rune, `cargo fmt`/`clippy`/`test`, `rune check`, CI local/remoto, `.rune-pin.json`.
- `polv-core` + `polv-store`: schema SQLite/migrações, FTS5, repositórios, export/import, undo/redo, snapshots, artefatos.
- `polv-ui`: tema Polv, fontes, ícones, componentes base (botões, campos, tags, badges, cards, diálogo, picker, toast), stories/`--playground`.
- `polv-cli` com comandos do PRD e testes de contexto; harness `polv-testkit` (cenas headless, snapshots, asserts de a11y).
- Esqueleto do `polv-agents` (interface de adaptador + stub OpenCode).

### Fatia A — Workspace espacial

Escopo: onboarding/primeira execução (#1), shell/rail, boards e templates, canvas global + board/sub-canvas, 9 tipos de node, relações/legenda, filtros, câmera/ferramentas, foco de nodes e edição de Nota/Documento, Kanban/Lista como nodes, Sala em modo básico? (a Sala completa é fatia B), busca (#6), Memória (#6), Configurações (#3), estados de sistema (#4), confirmação/undo (#5), formulário/extremos (#7), kit de componentes (#8).

- **A1 — Fundação:** workspace, persistência, export/import, tema/fontes, shell/rail colapsável, onboarding, Configurações (tema claro único, idioma pt-BR preparado para i18n, atalhos, dados locais).
- **A2 — Canvas e nodes:** canvas global/board/fase, câmera/zoom/pan, seleção, criação/remoção com confirmação, relações e legenda, filtros (rápidos/tipo/tag/fase), estados/atenção/impedimento/tags, 7 nodes de conteúdo + containers Kanban/Lista (referências sem duplicação, checkbox local, arrastar/teclado), templates iniciais.
- **A3 — Foco, texto e busca:** telas de foco dos nodes, leitor/editor de Nota e Documento, Markdown, versionamento e “fonte mudou”, busca `Ctrl/Cmd+K` com FTS5 sem acento, página Memória, estados vazios/erro/offline, undo de 7 s, formulários e conteúdo extremo.
- **A4 — Acabamento da fatia:** acessibilidade ponta a ponta, 320 px, foco/retorno de foco, redução de movimento, snapshots de referência, revisão visual contra `Workspace.html` v23 e `ui_kits/workspace/`.

**Aceite da Fatia A:** os 11 critérios de validação do PRD (itens 1–6, 9–11, além do que couber à Sala) demonstráveis no app; persistência local real; nenhuma ação perde dados; teclado/leitor de tela; export/import; `cargo test` + suíte headless de snapshots/a11y verde.

### Fatia B — Sala da task

- Cabeçalho editorial fino, estado/atenção/impedimento/tags, corpo `Contexto | Conversas` com divisor redimensionável (ponteiro + teclado, limites 30–70%), leitor/editor interno mantendo a aba de conversa, listas planas de documentos/critérios/aprovações, rodapé fixo de estado/motivo, abas móveis em largura estreita, criação de conversa/documento já vinculada, vínculos muitos-para-muitos, retorno de foco e preservação de câmera ao fechar.
- **Aceite:** seção “Sala da task” do PRD e tela de referência atendidas em desktop e 320 px, sem conteúdo cortado/sobreposto; edição incrementa versão e dispara “fonte mudou”.

### Fatia C — Sessões com agente real

- Adaptador OpenCode/ACP real com streaming, cancelar/retry, status, erros/offline, reconexão; seleção de runtime/modelo por sessão com indisponibilidade e retry; snapshot inicial e por envio; bandeja “Contexto desta conversa” (Contexto da Task + próprio chat, estimativa de tokens, remover, chips), aviso de fonte alterada e “Enviar atualização”; contexto entre conversas sem misturar Tasks; histórico persistido e retomável.
- **Aceite:** POC atual de contexto/CLI migrado para Rust; criar sessão pelo rail/seleção/Memória; uma sessão vinculada a duas Tasks não mistura contexto; enviar, cancelar, falhar e tentar de novo em fluxo real.

### Fatia D — Decisão e containers/roadmap

- Approval com estados e decisão humana registrada (agente nunca aprova); Artefato com prévia/visualizador e vínculo a aprovação; Kanban/Lista completos em foco; template “Roadmap de integrações” com fases em sequência, sub-canvas por fase, progresso `aceitas/total`, impedimentos, arrastar entregável entre fases sem duplicar, adicionar entregável; biblioteca de templates e regras de schema aditivo/versão (conforme PRD › Templates).
- **Aceite:** invariantes do modelo de dados (DESIGN.md) cobertas por testes; fluxos de aprovação/artefato/roadmap completos; templates e instâncias independentes.

### Hardening e release

- Performance: canvas com muitos nodes (culling/`virtual_items`/memo/`Tracked`/`Selector`); streaming sem reconstruir a tela; memória em repouso; startup (CPU-first, `on_ready`); perfis de trace.
- Acessibilidade: revisão WCAG 2.2 AA, AT-SPI2/Orca no Linux, teclado completo, foco, contraste, zoom 200%, 320 px, `Reduce Motion`, forced-colors; auditoria de árvore headless.
- Dados: backup/restauração, migrações, integridade, export/import, recuperação de crash, limites de artefato.
- Distribuição: `rune bundle` Linux (`.deb`/AppImage/tar.gz), `.desktop`, ícone, smoke em ambiente limpo; atualização de pin do Rune documentada.
- Documentação: README de desenvolvimento, arquitetura, guia de contribuição e registro de decisões.

## 7. Mapeamento Design System/OpenDesign → Rune

| Referência no OpenDesign / DS | Implementação Rune |
| --- | --- |
| `assets/tokens.json`, `assets/tokens.css`, `colors_and_type.css` | `polv-ui::tokens` (derivado/validado contra o JSON) + `Kit`/`KitExt`; tema claro único |
| Fontes Fraunces, Inter, IBM Plex Mono (`fonts/`) | `AppSpec::fonts` com bytes embutidos (TTF/OTF/TTC/WOFF2/variável); famílias via `families` |
| Shell/rail, boards, filtros, toolbar/legenda | `Sidebar`/`SplitView` ou shell próprio + `Shape`/ícones; estados com tokens |
| Nodes (9 tipos), telas de foco, Sala | `NodeGraph::node_view` custom ou canvas próprio; `Dialog`/`SplitView`; componentes `polv-ui` |
| Selects/listbox, pickers, menus, confirmação, toasts/undo, banners | `Select`/`Combobox`/`PopupList`/`Menu`, `Dialog` (modal, foco inicial e retorno), `Toast`/`ToastRegion`, `Callout` |
| Campos, validação, limites de título/tags | `Field`, `TextInput`, `TextArea`/`TextEdit`, contadores e validação em estado/domínio |
| Nota/Documento | `TextEdit` rico (ou Markdown fonte + prévia) e `Markdown` para leitura/streaming |
| `ui_kits/workspace/index.html`, `preview/*.html` | Especificação visual/comportamental e stories de referência; não são runtime |
| Acessibilidade do `DESIGN.md` | roles/labels/foco/teclado/`Tx::announce`/`Reduce Motion`/`Kit::forced` + testes via árvore de a11y |

## 8. Decisões abertas (recomendação)

| ID | Decisão | Recomendação |
| --- | --- | --- |
| R-01 | Adotar Rune como stack do app desktop? | Sim, condicionado ao GO da Fase 0; fallback: manter Tauri/React |
| R-02 | Plataformas do MVP | Linux x86-64 primeiro (ambiente atual), código portável; macOS/Windows conforme acesso para testar; web/mobile pós-MVP |
| R-03 | Editor de Nota/Documento | Spike compara `TextEdit` rico + conversão com Markdown fonte + prévia; escolher o que atender edição completa e versionamento com menor custo |
| R-04 | Integração OpenCode | Adaptador Rust direto (HTTP/SSE/ACP) em `polv-agents`; sidecar só se o serviço exigir JS |
| R-05 | Canvas | Começar por `NodeGraph` com `node_view`; cair para `zoom_pan::Canvas` + `El::virtual_items` se resize/containers/relações custom não fecharem no spike |
| R-06 | Design System | Manter `ds-liquen`/`Workspace.html` como fonte de design; runtime em `polv-ui` com tokens gerados/sincronizados e snapshots de regressão |

## 9. Referências

- Rune: `README.md`, `ARCHITECTURE.md`, `PLAN.md`, `REACT.md`, `ELECTRON.md`, `WEB.md`, `crates/rune/README.md`, `crates/rune-kit/README.md`, `crates/rune-cli/README.md`, `examples/README.md` (rev `d58f7ea879c0fd0757fbf0556172a854e539e528`).
- Polv: `PRD.md` (v2.3), `DESIGN-PLAN.md`, `PLAN.md` (histórico), `DESIGN.md` do DS `ds-liquen` v0.4, `Workspace.html` v23, `poc/README.md`.
