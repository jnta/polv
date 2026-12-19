# Plano — Polv (rename + design + Sala da Task + novos nodes)

> **Nota (19/12/2026):** este documento registra o plano executado de rename,
> design e containers Kanban/Lista. O plano de desenvolvimento aprovado da Polv
> (stack Tauri 2 + React/TypeScript + Rust/SQLite) está em
> `.specs/features/workspace-mvp/plan.md`; a avaliação do Rune ficou em
> `DEV-PLAN.md` (substituído).

Status: **executado em 17/12/2026**.
Decisões acordadas em 17/12/2026 e aplicadas na branch `polv`.

> Nota de execução: o rename, o PRD e a POC vivem neste repositório; o
> protótipo visual (`Workspace.html`, `Home.html`, `Identidade-03.html`) e o
> Design System vivem no OpenDesign e foram gravados lá com histórico nativo de
> versões (por isso não aparecem como diff do Git).

## Decisões fechadas

| # | Decisão |
| --- | --- |
| D1 | Nome novo: **Polv** (exibição), slug `polv`, uppercase `POLV`. Rename em tudo que é visível/operacional: GitHub, pasta local, PRD, OpenDesign (projetos, arquivos, títulos), Design System, POC. Não reescrever histórico do Git nem IDs internos. |
| D2 | Logo: manter paleta, tipografia e símbolo; redesenhar apenas o wordmark para "Polv" (SVG + PNGs/alternates do DS). |
| D3 | `Home.html` histórico: alterar **somente** os textos de nome ("Polv" → "Polv"), sem tocar em estrutura/design; ajustar a nota do PRD. |
| D4 | Base das correções de design: `Workspace.html` no OpenDesign (projeto `Polv · Design do produto`), editado no lugar, mantendo arquivo único. POC em `Code/polv` só entra no rename. |
| D5 | Sala da Task: manter overlay da Sala e refazer o layout conforme o PRD — cabeçalho claro + corpo em duas colunas `Contexto \| Conversas` com divisor redimensionável, leitor de documento lado a lado, aba de conversa preservada. |
| D6 | Kanban: node no canvas (container com colunas e cards), cards são referências a nodes existentes do board (sem duplicar entidade). Colunas configuráveis, arrastar card entre colunas. |
| D7 | Lista: node com itens que guardam link para node do board; checkbox é estado do próprio item (não altera estado da Task); clique no título abre/foca o node; item só com texto permitido; arrastar node para a lista cria item. |
| D8 | Novos tipos: implementar **somente** Kanban e Lista agora, com registro extensível de tipos e catálogo documentado no PRD/DS. |
| D9 | Revisão fluxo a fluxo de todas as telas do `Workspace.html` (consistência visual/UX + tokens), incluindo botão de fechar menu lateral, selects customizados e espaçamento seletor × legenda em todos os lugares onde aparecem. |
| D10 | Registro: `PLAN.md` no repo + PRD para v2.2 nas decisões de produto. Execução futura em commits atômicos na branch `polv` com PR ao final. **Agora: só o plano.** |

## Inventário atual (fatos levantados)

- Repo GitHub: `jnta/polv` (privado, descrição "Polv — Work is a living system.").
- Pasta local: `/home/jnta/Code/polv` (`PRD.md` v2.1 + `poc/`).
- OpenDesign (`/home/jnta/Applications/open-design-src/.od`, daemon 7456/7457):
  - `Polv · Design do produto` (`c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3`): `Workspace.html` (2.746 linhas, protótipo vivo), `Home.html` (histórico), `Identidade-03.html`.
  - `Polv · Identidade visual` (`liquen-identidade`).
  - `Polv` (`ds-liquen`, Design System): `brand.json` com `name: "Polv"`, logos em `assets/logos/liquen-*.svg`.
- POC: `poc/package.json` (`polv-poc`), `poc/polv.ts`, `poc/view.tsx`, `poc/index.html`, `poc/electrobun.config.ts`, `poc/hutch.config.ts`, build `PolvProbe-dev`.
- Pontos do `Workspace.html` ligados às correções:
  - Menu lateral: `<aside class="rail" id="rail">` (linha 831); hoje só existe "Fechar navegação" (linha 832) sem colapso desktop.
  - Selects nativos: `selectHtml()` (linha 1313) com `<select class="selectControl">`; usado na barra de filtros (linhas ~1320) e nos diálogos (linhas 2156, 2165).
  - Seletor × legenda: `Legend` (linha ~1532) e `selectionDock` (linha ~1537).
  - Sala da Task: `contextSide` (1689), `roomContext` (1917), `roomChats` (1919), "Fechar Sala" (1909).
- Observação: `GET /api/projects` respondeu `{"projects":[]}`; antes de editar via API será preciso conferir workspace/autenticação do daemon. Nunca manipular `app.sqlite` diretamente.

## Etapa 1 — Rename Polv → Polv

1. **GitHub**: `gh repo rename polv` em `jnta/polv`; atualizar descrição ("Polv — Work is a living system.") e tópicos se houver. Links antigos redirecionam.
2. **Pasta local**: renomear `/home/jnta/Code/polv` → `/home/jnta/Code/polv` (ajustar cwd de sessões/worktrees depois).
3. **PRD.md**: todas as ocorrências de Polv/polv → Polv/polv; título, posicionamento, nomes de design system ("Identidade Polv"); preservar referências históricas a "Liquen" nos commits antigos (não reescrever histórico).
4. **OpenDesign**:
   - Renomear nomes de exibição dos 3 projetos via API/UI nativa: `Polv · Design do produto` → `Polv · Design do produto`, `Polv · Identidade visual` → `Polv · Identidade visual`, `Polv` (DS) → `Polv`.
   - `Workspace.html` e `Identidade-03.html`: `<title>`, textos, aria-labels, `aria-label="Polv"` do logo (`window.POLV_ASSETS` → `window.POLV_ASSETS` se viável), `POLV` em maiúsculas.
   - `Home.html`: apenas strings de nome (17 ocorrências), sem tocar em estrutura/design.
5. **Design System**: `brand.json` (`name`, tagline, descrição), `DESIGN.md`, `SKILL.md`, `README.md`, `_ds_manifest.json`, `system/kit.html`/tokens/preview; redesenhar wordmark "Polv" mantendo símbolo/paleta e regenerar alternates PNG/SVG (inclui `app-icon` se aplicável). Não renomear diretório interno `ds-liquen` nem IDs (D1) — só nome exibido e conteúdos.
6. **POC**: `polv-poc` → `polv-poc` (package + lock), `poc/polv.ts` → `poc/polv.ts` e imports, `index.html`, textos de UI, `electrobun.config.ts`, `hutch.config.ts`, nome do app/binário/build; limpar/regenerar caches `.hutch` e `build/` em vez de renomear à mão.

**Aceite**: `grep -ri polv` no repo e nos projetos OpenDesign só retorna histórico do Git, `.file-versions` antigas e IDs internos; nenhum texto visível, título, logo ou nome de projeto diz "Polv"; protótipo e POC abrem sem erro de asset.

## Etapa 2 — Correções de design transversais

1. **Fechar menu lateral**: botão explícito de fechar no topo do rail; colapso para trilho de ícones (ou ocultar com botão flutuante de abrir), estado persistido, `aria-expanded`/`aria-controls`, foco visível, Esc quando focado, comportamento separado no mobile (drawer + backdrop). Não sobrepor conteúdo do canvas.
2. **Selects customizados**: substituir todo `<select>` nativo por componente próprio acessível (combobox/listbox): botão com valor atual + chevron, popover com superfície/tokens do DS, item selecionado e hover claros, teclado (setas, Home/End, Enter, Esc, type-ahead), fecha ao clicar fora, sem overflow cortado. Reescrever `selectHtml()` uma vez e manter API para filtros, fases e diálogos.
3. **Seletor × legenda**: reposicionar legenda e dock de seleção para zonas que não colidem em nenhuma largura (ex.: legenda em painel próprio fora da faixa do seletor/dock, ou dock acima da legenda com espaço reservado); garantir que filtros ativos, dock de seleção e legenda nunca se sobrepõem em desktop, tela estreita e zoom alterado.

**Aceite**: nenhum `<select>` nativo; legenda e seletor/dock sem sobreposição em ≥3 larguras testadas; rail fecha/abre por mouse e teclado.

## Etapa 3 — Sala da Task (rework)

- Estrutura: overlay com cabeçalho (título, estado, impedimento, tags, boards/fases onde aparece + fechar) e corpo em duas colunas: **Contexto** (resultado esperado, documentos/notas, decisões, critérios de aceite, aprovações, artefatos) e **Conversas** (abas de chats vinculados, status, composer, bandeja de contexto com estimativa de tokens).
- Divisor redimensionável entre colunas (pointer + teclado), com mínimos sensatos e estado preservado; leitor de documento abre dentro da coluna de Contexto permitindo ler e conversar lado a lado; aba de conversa permanece ativa.
- Layout responsivo: em largura estreita a Sala ocupa a tela; fechar devolve foco ao node da Task preservando a câmera.
- Hierarquia visual e espaçamento refeitos com tokens do DS; estados vazios, long-content e scroll independente por painel.

**Aceite**: PRD seção "Sala da task" atendida (itens de cabeçalho, contexto, conversas, vínculos, criação pela Sala, contexto entre conversas); nenhum conteúdo cortado/sobreposto em desktop e estreito.

## Etapa 4 — Novos nodes e templates

1. **Registro de tipos**: `TYPE_META`/render evoluem para um registro de definições de node (renderer padrão e em foco, tamanho mínimo, ícone, campos do inspetor, capacidades como `holdsReferences`, `checkableItems`), preparado para tipos futuros (Terminal, Browser, Repository...). Documentar catálogo no PRD.
2. **Node Kanban**:
   - Container redimensionável no canvas; colunas com nome configurável (adicionar, renomear, reordenar, remover; remover coluna devolve cards ao board, não exclui nodes).
   - Cards são referências `{ nodeId }` a nodes existentes do board (Task etc.), sem duplicar entidade.
   - Arrastar card entre/ dentro de colunas, adicionar por arrastar node ou seletor, remover card só remove a referência; clicar abre/foca o node.
   - Alternativa por teclado para mover card; tokens do DS (mesma família de silhueta de container, sem cor hex solta).
3. **Node Lista**:
   - Itens ordenáveis com texto opcional, link opcional para node do board e checkbox próprio (`checked`) que não altera o estado da Task.
   - Clicar no título foca/abre o node vinculado; arrastar node para a lista cria item vinculado; remover item não exclui node; contador opcional de concluídos.
4. **Templates**: prever templates iniciais que criam/instanciam Kanban e Lista (schema no PRD conforme seção Templates: fases, entregáveis-esqueleto, organização inicial), com instância independente do schema.
5. **DS/PRD**: tokens e documentação de componentes (kanban, lista, item, checkbox, coluna) e atualização da tabela de nodes/cortes do MVP.

**Aceite**: criar, referenciar, mover, remover e abrir nodes a partir de Kanban e Lista sem duplicar nós nem perder vínculos; acessível por teclado; apenas tokens do DS.

## Etapa 5 — Revisão fluxo a fluxo + documentação

- Percorrer e revisar no `Workspace.html`: canvas global, boards (Checkout, Roadmap de integrações), sub-canvas de fase, barra de filtros/chips/limpar/filtros recentes, Sala da Task, diálogo de foco (nota/documento/sessão), bandeja de contexto/snapshot/"fonte mudou", criar board, busca, memória de contextos, aprovação/impedimento, estados vazios e telas estreitas.
- Checklist por fluxo: hierarquia e espaçamento, consistência de tokens (zero hex/fonte/raio/espaçamento soltos), estados de hover/foco/seleção/arrastar, sobreposições, acessibilidade (foco, teclado, aria), `prefers-reduced-motion`, densidade de texto.
- Atualizar PRD para **v2.2** (rename Polv, decisões de Sala, catálogo de nodes/templates Kanban e Lista, escopo de design) e sincronizar DS (tokens/kit/descrições).

## Verificação final

- Rename: grep de resíduos + abertura dos 3 HTMLs e da POC.
- Design: teste visual em larguras desktop/estreita/zoom; nenhum select nativo; rail fechável; sem sobreposição seletor/legenda.
- Sala da Task: dois painéis com divisor, leitura + conversa simultâneas, criação de conversa/documento vinculado, snapshot/contexto por Task.
- Kanban/Lista: referências sem duplicação, checkbox local, navegação ao node vinculado, arrastar-e-soltar e teclado.
- Regressão: filtros, câmera, foco e templates continuam funcionando; critérios de validação do PRD revisados.

## Riscos e cuidados

- OpenDesign: confirmar acesso do daemon/workspace antes de editar; usar gravação nativa com histórico; não manipular `app.sqlite`.
- Rename da pasta local quebra cwd de sessões/worktrees abertas — ajustar depois.
- `ds-liquen` e `.file-versions` antigas mantêm nomes/IDs internos de propósito.
- Redesenho do wordmark exige revisão visual em ambos os fundos (creme/ameixa).

## Ordem de commit (quando a execução for aprovada)

Branch `polv`, PR ao final, commits atômicos:
1. rename (repo/arquivos/DS/logo/POC/PRD) — `chore: rename Polv para Polv`
2. correções transversais (rail, selects, legenda) — `fix: navegação, selects e legenda`
3. Sala da Task — `feat: reformula Sala da Task`
4. Kanban + Lista + registro de tipos — `feat: nodes Kanban e Lista`
5. revisão de fluxos + PRD v2.2/DS — `docs: sincroniza fluxos, PRD e Design System`


## Registro de execução

- **Rename:** GitHub `jnta/pando` → `jnta/polv` (descrição atualizada), pasta local `Code/polv`, PRD/PLAN/POC renomeados (`polv-poc`, `PolvProbe`, `polv.ts`, `POLV_*`), projetos OpenDesign renomeados para `Polv · Design do produto`, `Polv · Identidade visual` e `Polv`, `brand.json`/docs/previews do DS atualizados, wordmark "Polv" desenhado e assets SVG/PNG regenerados, `Home.html` só com troca de nomes.
- **Correções de design (`Workspace.html`):** botão de recolher/expandir no rail (persistido, rail de ícones ≥641 px, drawer no mobile), selects customizados com listbox e teclado (zero `<select>` nativo), rodapé do canvas em três zonas (legenda/ferramentas/zoom) com faixa rolável da legenda abaixo de 1024 px e zero sobreposição entre 390 e 1440 px.
- **Sala da Task:** cabeçalho editorial, corpo `Contexto | Conversas` com divisor de 11 px e alça, rodapé fixo de ações/estado/motivo, cartões de borda 1 px no Contexto, leitor mantendo Conversas ativas, abas móveis e retorno de foco ao node da Task ao fechar.
- **Kanban e Lista:** registro `NODE_TYPES`; node Kanban (colunas add/renomear/remover, cards-referência, picker, arrastar e ← →, remoção sem excluir node); node Lista (itens texto/link, checkbox local, picker, abrir node vinculado, contador); modelos de board em “Novo board” (`Canvas livre`, `Kanban`, `Lista de itens`); board-exemplo `Organização` no protótipo.
- **Fluxos e docs:** revisão de canvas global, boards, Roadmap, sub-canvas, filtros, diálogos, sessões e Sala em desktop/mobile sem erros de console; PRD v2.2, `DESIGN.md`, `README.md`, `brand.json` e previews do DS sincronizados (`canvas-nodes.html`, `task-room.html`).
- **Commits:** `chore: rename Pando para Polv` (5c51d0c) + `docs: atualiza PRD v2.2 e registro do plano`; alterações do OpenDesign versionadas no próprio aplicativo.
