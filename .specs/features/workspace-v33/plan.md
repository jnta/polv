# Paridade com o OpenDesign v33 e Arquivos OFS reais

**Approved**: 2026-12-22 - user: "aprovado, pode implementar"
**Settled mid-build:** none
**Review:** sent at 40815ab
**Fix pass:** done - corrigidos os dois probes (linha ausente no manifesto não bloqueia a fábrica; Descartar relê o disco atual) e as diferenças de captura (grafo e transições do Blueprint, ordem/colunas da Sala e backlink, grid da Lista, prévia do Artefato, alinhamento em Configurações, métricas com período e nomes, barra/artefato/320 da Sala, ações do diálogo mobile, Nova fábrica pré-preenchida com ícone, cópia dos menus e contorno/contagem da Memória), com testes de regressão; bash scripts/check.sh passou
**Break the plan:** round 1 - critical: 2 - high: 4 - lock SQLite `BEGIN IMMEDIATE` e travessia `openat`/`renameat`/`O_NOFOLLOW` fecham saves concorrentes e troca de pai por symlink (critérios 43, 45, 46; doors 1–2); `inspect_factory`/runtime rejeitam symlink em raiz de linha e diretórios conhecidos (45); escrita usa path factory-relativo estável (40, 45, 46); revisão de rascunho impede limpar texto digitado durante save (42, 43); dev-server valida Host/Origin/JSON e devolve 403 (47)

## Problem

O app desktop está na iteração v27 do Workspace: a Fábrica já separa Definição OFS e
prática, mas a Definição não lê nem grava os arquivos OFS pelo app, não mostra o
blueprint canvas-first nem as abas de Arquivos/Recursos/Métricas do desenho atual, e a
maioria das telas ainda organiza a atenção como antes do overhaul de prioridade. Quem usa
precisa procurar filtros, legenda, contexto de conversa e ações destrutivas no meio de
controles de apoio; a Visão global mostra miniaturas de boards em vez de dizer o que
precisa de decisão; a Sala da Task divide contexto e conversa em vez de colocar prova e
decisão em primeiro plano; os focos de Note/Documento/Contexto/Sessão/Aprovação/Artefato/
Kanban/Lista não têm a identidade própria do desenho; e os tokens de sucesso ainda são
lilases, com checkbox dependente de `accent-color`. O design atual (`Workspace.html` v33)
já contém as versões 28–33 dessas mudanças, mas o código do app ainda não as implementou.

O custo é uma interface funcional porém mais ruidosa que a especificação visual, um
módulo de Fábrica cuja Definição é somente leitura mesmo quando a pessoa precisa corrigir
um `factory.yaml` ou `worker.md`, e estados de sucesso/pendência menos distintos do que o
Design System validado. Quando esta entrega existir, cada tela terá a composição
prioritária do v33, a Fábrica terá a Definição canvas-first com editor real dos arquivos
OFS (com proteção de caminho, versão e conflito), e o checkbox/sucesso usarão o DS v0.5 em
todo o produto.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| 1) Gravar/ler fora da pasta registrada da fábrica, via path traversal, symlink ou arquivo não-OFS | Allowlist de nomes OFS em `polv-factory`, rejeição de caminho absoluto/`..`/oculto/NUL e de symlink em arquivo, diretório intermediário, raiz da linha e diretórios conhecidos (inclusive no `inspect_factory`/`factory_runtime` reutilizados); no Unix, travessia e gravação por descritor de diretório com `openat`/`renameat`/`O_NOFOLLOW` a partir da raiz canônica (`libc`, door 2), sem seguir link em troca durante a operação | 45 |
| 2) Sobrescrever silenciosamente uma alteração externa feita no arquivo desde a leitura (salvar exige conferência de versão/conflito) | Token `sha256:<hex>` do conteúdo + caminho factory-relativo estável no alvo; `factory_file_write` adquire lock de escrita entre processos (transação SQLite `BEGIN IMMEDIATE` em `polv-store`) e relê o hash atual sob o lock antes de gravar; divergência retorna `409 conflict`; duas cópias concorrentes com o mesmo token geram um `200` e um `409`; a UI mantém o rascunho e só sobrescreve após “Salvar por cima” explícito | 43, 46 |
| 3) Perder o texto editado quando o YAML fica inválido — ele é gravado e os diagnósticos aparecem, sem rollback silencioso | Escrita atômica dos bytes exatos antes de qualquer parse; `inspect_factory` relê e devolve diagnósticos; revisão do rascunho é conferida para não limpar texto digitado durante o save; nenhum rollback automático | 42, 43, 44 |
| 4) Simular runtime, respostas ou dados nos estados reais (inclui não semear demo do protótipo) | Todas as telas leem `workspace_load`, `factory_list`/`factory_detail`, `factory_files_*`, `factory_reconcile` e `factory_metrics`; nenhuma constante demo de fábrica/ordem/métrica é copiada; estados vazios reais; teste proíbe nomes demo | 55 |
| 5) Executar comando/editor arbitrário pelo botão de abrir pasta ou enviar dados para nuvem | `factory_open_folder` aceita só `factoryId`, resolve o caminho canônico no registro e executa um binário fixo do SO (`xdg-open`/`open`/`explorer`) com o caminho como único argumento, sem shell; nenhuma chamada de rede nova; o dev-server `/__ipc` aceita apenas Host loopback, Origin local/ausente e `Content-Type: application/json`, devolvendo 403 ao resto | 47 |
| 6) Mudar semântica de Task/Fábrica (aceite humano, conclusão de ordem ≠ task, snapshot por ordem) | IPC/domínio existentes preservados: aceite continua exigindo revisão, todos os critérios e sem impedimento; `run_start` continua gravando snapshot/hash e novas ordens releem a config; testes de domínio e e2e continuam passando | 22, 37, 44 |
| 7) Remover estados reais de erro/offline/loading ou quebrar foco/teclado/320 px | Componentes de banner/erro/vazio existentes preservados; Playwright + axe em 1440/390/320 e testes de foco/teclado verificam `scrollWidth <= innerWidth`, foco visível e diálogo/tab ordenado | 57 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| `xdg-open`/`open`/`explorer` abre a pasta registrada no gerenciador padrão do SO, pode retornar antes da janela aparecer e não altera os arquivos da pasta | doc | 2026-12-22: `which xdg-open` em `/usr/bin/xdg-open`; referência freedesktop `https://portland.freedesktop.org/doc/xdg-open.html` (abre arquivo/URL/pasta no aplicativo preferido do usuário). O app trata o código de saída de forma assíncrona e exibe erro se o binário não existir; não depende de estado do gerenciador. |
| OpenCode local continua sendo o único runtime de ordens e a fonte de tokens/custo somente quando expõe por sessão | test | Cobertura existente do adaptador `polv-agents` e e2e S11; o novo UI apenas consome `factory_metrics`/`factory_reconcile`, mantendo “Indisponível” quando o dado não existe. |

States: none - o gerenciador de arquivos do SO é uma ação sem estado lido pelo produto; ordens/gates/tasks mantêm os estados já modelados, sem mudança de transição nesta entrega.

## Shape

Reutiliza o registro `factories`, o inspetor OFS (`inspect_factory`), o runtime de ordens existente, o store Zustand e os tokens/CSS Modules em vez de criar um segundo backend ou outro sistema de design; as regras que mudam o resultado (allowlist/contenção/versão/ escrita atômica, busca/filtros/contagens, foco e estados das telas) rodam em `polv-factory`/`polv-store` (Rust testado com `cargo test`), em módulos TS puros como `filters.ts`/`search.ts`/`usage.ts` (Vitest) e em Playwright + axe para composição e acessibilidade.

1. `ipc.ts` (exists) — a UI chama `factory_files_list`, `factory_file_read`, `factory_file_write` e `factory_open_folder` por `invoke<T>`; nenhum SQL, FS ou HTML cru no frontend.
2. `factory.rs` (exists) e `polv-dev-server` (exists) — os comandos Tauri/dev-server resolvem `factoryId` no registro de `polv-store` (exists), validam a forma dos argumentos e delegam ao `polv-factory` (exists); nenhum caminho arbitrário vindo da UI é aceito; o dev-server exige Host loopback, Origin local/ausente e `Content-Type: application/json` antes do dispatch e responde 403 ao resto.
3. `polv-factory` (exists) — valida a árvore registrada (inclusive raiz de linha e diretórios conhecidos sem symlink, também no `inspect_factory`/runtime reutilizados), enumera a allowlist OFS, lê UTF-8 até 1 MiB, calcula versão SHA-256 com a dependência direta registrada em Landing (door 1), atravessa a raiz por descritores de diretório com `openat`/`O_NOFOLLOW` (`libc`, door 2) e grava em temporário + `renameat` no diretório verificado, recarregando `inspect_factory` e devolvendo arquivo, versão e diagnósticos.
4. `polv-store` (exists) — permanece a única camada SQLite: guarda apenas o registro `factories` (pasta/nome) e expõe a transação `BEGIN IMMEDIATE` que serializa `factory_file_write` entre cópias do app e o dev-server; nenhuma tabela/coluna nova ou migração é necessária para editar arquivos ou guardar rascunhos.
5. `workspace store` (exists) — Zustand guarda rascunhos, revisão de edição e versões base por `(factoryId, path)` durante a sessão do app (path relativo à raiz da fábrica), atualiza `factoryRegistry` com a projeção devolvida e aplica o novo default de `railCollapsed`; o snapshot de boards/tasks não muda de forma.
6. `FactoryPage` (exists) — renderiza Definição canvas-first, abas Blueprint/Arquivos/Recursos/Métricas, editor em modo foco, árvore, menus, conflito e diagnósticos; `Shell`, `CanvasView`, `FocusDialog`, `TaskRoom`, `FactoryRoom`, `MemoryPage`, `SettingsPage`, `SearchPalette`, `NewSessionWizard` e `Onboarding` aplicam a composição v33 sobre o snapshot real.
7. out: arquivo OFS gravado na pasta registrada, projeção/diagnósticos atualizados no store e próxima ordem relendo a config; `factory_open_folder` entrega a pasta canônica ao gerenciador do SO; as telas renderizam os estados reais do workspace.

```mermaid
flowchart LR
  UI["ipc.ts (exists)"]
  CMD["factory.rs (exists)"]
  DEV["polv-dev-server (exists)"]
  STORE["polv-store (exists)"]
  FAC["polv-factory (exists)"]
  WS["workspace store (exists)"]
  PAGE["FactoryPage (exists)"]
  SCREENS["Shell, CanvasView, FocusDialog, TaskRoom, FactoryRoom, MemoryPage, SettingsPage, SearchPalette, NewSessionWizard, Onboarding"]
  DISK["arquivos OFS na pasta registrada"]
  OS["gerenciador de arquivos do SO"]
  UI --> CMD
  DEV --> CMD
  CMD --> STORE
  CMD --> FAC
  FAC --> WS
  FAC --> DISK
  WS --> PAGE
  WS --> SCREENS
  CMD --> OS
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | “Definição OFS read-only” deixa de significar arquivos imutáveis: a Definição continua sem executar ordens/responder gates, mas a aba Arquivos passa a editar os arquivos canônicos com diagnóstico; quem ramifica hoje é `FactoryPage` (abas), `factory_runtime.rs` (relê a config ao iniciar ordem), `polv-factory::inspect_factory` e os testes/e2e. Nenhum estado de Task/ordem/gate muda. |
| stored data | Nenhuma tabela/coluna/migração nova em SQLite; `preferences.railCollapsed` muda de default (ausente = recolhido) sem backfill; rascunhos são memória de sessão; escreve-se somente nos arquivos OFS existentes da pasta registrada. Leitores: Shell/rail e testes de preferência. |
| readers | Telas v33 (`Shell`, `CanvasView`, `NodeCard`, `Containers`, `FocusDialog`, `TaskRoom`, `FactoryPage`, `FactoryRoom`, `FactoryNode`, `MemoryPage`, `SettingsPage`, `SearchPalette`, `NewSessionWizard`, `Onboarding`) passam a ler a mesma projeção/snapshot e exibir a composição das capturas; `inspect_factory`, `factory_detail` e `factory_metrics` alimentam a Fábrica; `factory_runtime` continua lendo o arquivo no início de cada ordem. |
| shared code | `apps/desktop/src/styles/app.css` (checkbox global/tokens) — callers: todos os formulários e listas (`FocusDialog` critérios 1, 12–20; `TaskRoom` critérios 1, 21–26; `Containers` critérios 18–19; `SettingsPage` critérios 51–52; `NewSessionWizard` critério 54; `AskCard`/`ConfirmDialog` cobertos pela regressão 57). `store/workspace.ts` (novas ações de arquivo/rascunho, revisão em save e default do rail) — callers: `FactoryPage` (39–49) e `Shell` (3–4). `src-tauri/src/lib.rs::dispatch` e `commands.rs` (novos comandos) — callers: `ipc.ts` (39–49), `polv-dev-server` (guarda same-origin/JSON, critério 47). `polv-factory::inspect_factory`/`LineLoader` e `factory_runtime::load_run_line` (recusa de symlink em raiz de linha/diretórios conhecidos e allowlist) — callers: `factory.rs` (27–33, 45), `factory_runtime.rs` (37, 45). `polv-store` (transação imediata para lock de escrita) — callers: `factory_file_write` (43, 46). `i18n/ptBR.ts` — novos rótulos de todas as telas (1–57). |

```mermaid
erDiagram
    FACTORY_REGISTRATION ||--|| OFS_FACTORY_DIR : "aponta"
    OFS_FACTORY_DIR ||--o{ OFS_FILE : "contém"
    OFS_FACTORY_DIR ||--o{ FACTORY_LINE : "define"
    FACTORY_LINE ||--|| FACTORY_YAML : "tem"
    FACTORY_LINE ||--o{ LINE_FILE : "tem"
    FACTORY_LINE ||--o{ FACTORY_RUN : "executa"
    FACTORY_RUN }o--o| TASK : "vincula opcional"
    FACTORY_RUN ||--|| CONFIG_SNAPSHOT : "fixa no início"
    FACTORY_RUN ||--o{ STAGE_RUN : "contém"
    STAGE_RUN ||--o{ GATE : "pausa em"
    TASK ||--o{ CRITERION : "exige"
    TASK ||--o{ TASK_CHAT : "vincula"
    TASK ||--o{ TASK_DOC : "vincula"
```

New: nothing - nenhuma entidade SQLite nova; a escrita altera arquivos OFS existentes e a projeção em memória, com token de versão transitório; o lock de escrita usa a transação SQLite existente sem tabela nova. One-way constraints: nenhuma coluna nova; as dependências diretas `sha2` e `libc` estão em Landing (doors 1–2).

States: none - o gerenciador de arquivos do SO é uma ação sem estado lido; os estados de Task/ordem/gate existentes permanecem com as mesmas transições.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `factory_files_list` | `{ factoryId: string }` | `{ factory: FactoryRegistration, files: FactoryFileEntry[] }` com `path` relativo à raiz da fábrica, `displayPath` relativo à linha, `lineId?`, `linePath?`, `group`, `kind`, `label`, `sizeBytes` | `200`; `400 invalid`; `403 origin_not_allowed` (dev-server); `404 not_found` | app desktop local (`ipc.ts`); em dev-server só Host loopback, Origin local/ausente e JSON |
| `factory_file_read` | `{ factoryId: string, path: string }` (path factory-relativo) | `{ path, displayPath, content, version, sizeBytes }` | `200`; `400 invalid/path_not_allowed`; `403 origin_not_allowed`; `404 not_found`; `413 too_large` | app desktop local (`ipc.ts`); em dev-server só Host loopback, Origin local/ausente e JSON |
| `factory_file_write` | `{ factoryId: string, path: string, content: string, expectedVersion: string }` (path factory-relativo) | `{ path, displayPath, version, detail: FactoryDetail }` | `200`; `400 invalid/path_not_allowed`; `403 origin_not_allowed`; `404 not_found`; `409 conflict`; `413 too_large` | app desktop local (`ipc.ts`); em dev-server só Host loopback, Origin local/ausente e JSON |
| `factory_open_folder` | `{ factoryId: string }` | `{ path: string }` | `200`; `400 invalid`; `403 origin_not_allowed`; `404 not_found`; `500 opener_unavailable` | app desktop local (`ipc.ts`); não aceita caminho externo |

O `path` é sempre relativo à raiz canônica da fábrica (`polv-factory.yaml`/exports na raiz; `factory.yaml` e arquivos da linha sob o caminho da linha, ou na raiz quando a fábrica é OFS avulsa); a UI usa `displayPath` para exibição e o `path` estável como chave de rascunho e alvo de leitura/escrita. Em modo navegador, `/__ipc` só é acessível por loopback com `Content-Type: application/json` e Origin ausente ou de origem local (Vite 1420/dev 4174); outras origens recebem `403`.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| Dependência direta `sha2` em `polv-factory` para o token de versão de conteúdo (`door 1`) | `[workspace.dependencies] sha2 = "0.11"` e `sha2.workspace = true` em `crates/polv-factory/Cargo.toml`; token `sha256:<hex>` | FNV-1a 64-bit/SipHash caseiro ou `mtime+tamanho`; rejeitado porque colisão ou baixa entropia permitiria sobrescrever uma alteração externa silenciosamente (Must never 2) |
| Dependência direta `libc` em `polv-factory` para travessia/renomeação por descritor de diretório no Unix (`door 2`) | `[workspace.dependencies] libc = "0.2"` e `libc.workspace = true` (cfg unix) em `crates/polv-factory/Cargo.toml`; `openat`/`renameat` com `O_NOFOLLOW` a partir da raiz canônica | `canonicalize` + `symlink_metadata` + `rename` por caminho; rejeitado porque trocar um diretório pai por symlink entre a checagem e a escrita grava fora da raiz (Must never 1) |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Fundação visual v0.5, rail compacto e Visão global priorizada (P1)

Tokens e checkbox do DS v0.5, rail recolhido por padrão, Visão global como panorama de prioridade, barra de filtros e legenda como popovers de apoio.

**Acceptance Criteria**

1. The system SHALL define and use the semantic success tokens `--lq-success-text: #1B5E4A`, `--lq-success-solid: #1B5E4A`, `--lq-success-bg: #E4F2EB`, `--lq-success-border: #2E8069`, `--lq-success-solid-hover: #154A3A`, `--lq-success-disabled: #6E8A81` and `--lq-node-done-border: var(--lq-success-border)` for checked items, done rows, success badges and done seals, with no checkbox `accent-color` rule remaining in the app CSS.
2. The system SHALL render every `input[type="checkbox"]` as the Polv checkbox: 18×18 px by default (20×20 px in criteria/list rows), 2 px border `--lq-border-control`, 5 px radius (6 px in 20 px rows), `--lq-success-solid` fill with a cream check when checked, hover border `#5E5068` unchecked and `--lq-success-solid-hover` checked, disabled `--lq-success-solid` unchecked-only/`--lq-success-disabled` checked, `2px solid --lq-focus` focus ring and native appearance under `forced-colors: active`.
3. WHEN the workspace opens at 1440×900 with `railCollapsed` absent THEN the system SHALL render the rail collapsed to 72 px with logo mark and icon-only navigation, expand it to 248 px with visible labels when the toggle is activated, persist `railCollapsed` as `"1"`/`"0"` through `workspace_set_preference`, and at 390×844 or 320×720 SHALL keep the rail as an overlay opened by the floating 40×40 px "Abrir navegação" button without reserving horizontal space for it.
4. WHEN the workspace has boards and the view is `global` at 1440×900 THEN the system SHALL show `captures/global-1440.png` (`captures/global-1440.aria.yml`): heading "Visão global", subtitle with real board/node/attention counts, primary "Nova sessão", a "Precisa de você" list with one row per attention task/approval carrying its reason and board name and opening its node, and "Seus boards" cards with real counts, progress bar, percentage and "Abrir board" (no board miniatures); at 390×844 and 320×720 SHALL show `captures/global-390.png` (`captures/global-390.aria.yml`) and `captures/global-320.png` with stacked cards, board label hidden in attention rows and `scrollWidth <= innerWidth`.
5. WHEN a board is open at 1440×900 THEN the system SHALL show `captures/board-checkout-1440.png` (`captures/board-checkout-1440.aria.yml`): board content directly on the canvas without a white wrapper, collapsed rail, floating "Filtros" button at top-right, "Relações" at bottom-left, tools and zoom controls at bottom, and board deletion as a 36×36 px icon button; at 390×844 and 320×720 it SHALL show `captures/board-checkout-390.png` and `captures/board-checkout-320.png` with readable board content, floating navigation and no horizontal overflow.
6. WHEN the person activates "Filtros" at 1440×900 on a board THEN the system SHALL show `captures/board-filters-1440.png` (`captures/board-filters-1440.aria.yml`) with quick chips "Tudo", "Precisa de você", "Impedidos", "Em andamento" and "Concluídos" with counts, tag chips, type select, phase select on roadmap, "Limpar" and the real filtered node count; changing any filter SHALL update the canvas and the badge count on the collapsed "Filtros" button, and outside click or Escape SHALL close the panel and restore focus to the "Filtros" button.
7. WHEN the person opens "Relações" at 1440×900 on a non-roadmap board THEN the system SHALL show `captures/board-legend-1440.png` (`captures/board-legend-1440.aria.yml`) with the six relation toggles (`contexto`, `referência`, `depende de`, `produz`, `avalia`, `relacionado`); toggling SHALL show or hide matching edges, and outside click or Escape SHALL close the popover and restore focus to the "Relações" button.
8. WHEN the Roadmap board is opened at 1440×900 THEN the system SHALL show `captures/board-roadmap-1440.png` (`captures/board-roadmap-1440.aria.yml`) with phase columns, goals, progress, deliverable cards and phase-note previews from real nodes, keeping "Relações" absent and "Filtros" available.

### S2: Onboarding e primeiro board priorizados (P1)

A primeira execução e a criação do primeiro board colocam a ação dominante primeiro, com a ilustração como apoio e o diálogo adaptado a 390 px.

**Acceptance Criteria**

9. WHEN onboarding opens at 1440×900 THEN the system SHALL show `captures/onboarding-1440.png` (`captures/onboarding-1440.aria.yml`): logo and workspace rename at top, title "Comece pelo seu próximo objetivo.", paragraph "O Polv organiza notas, contexto, sessões de agente e entregas em um canvas só seu. Tudo fica neste dispositivo.", primary "Criar meu primeiro board" with arrow, secondary "Carregar workspace de exemplo", underlined "Pular por agora", local note "Sem conta, sem nuvem. Seus dados ficam neste dispositivo." and illustration at right, without vertical scroll at 900 px.
10. WHEN onboarding opens at 390×844 or 320×720 THEN the system SHALL show `captures/onboarding-390.png` and `captures/onboarding-320.png` with full-width stacked actions, illustration hidden at ≤560 px, and `scrollWidth <= innerWidth`.
11. WHEN the person activates "Criar meu primeiro board" at 1440×900 THEN the system SHALL show `captures/onboarding-board-dialog-1440.png` (`captures/onboarding-board-dialog-1440.aria.yml`) titled "Crie seu primeiro board", with selected name "Meu primeiro board", note "Você pode renomear depois, sem perder o conteúdo.", template radio cards "Canvas livre", "Kanban" and "Lista de itens", validation error "Dê um nome ao board para continuar." on empty name, and "Voltar"/"Criar board" actions; submitting SHALL call `workspace_create_board` with the real name/template, mark onboarding complete and open the created board.
12. WHEN the first-board dialog opens at 390×844 THEN the system SHALL show `captures/onboarding-board-dialog-390.png` (`captures/onboarding-board-dialog-390.aria.yml`) fitting the viewport without horizontal overflow; an onboarded workspace with zero boards SHALL show the real empty state with "Criar meu primeiro board" and "Carregar workspace de exemplo".

### S3: Focos de nodes com identidade própria e containers dominantes (P1)

Nota, Documento, Contexto, Sessão, Aprovação, Artefato, Kanban e Lista passam a ter hierarquia própria sem mudar edição, snapshot ou undo.

**Acceptance Criteria**

13. WHEN the person opens the Note focus "Pesquisa de checkout" at 1440×900 THEN the system SHALL show `captures/focus-note-1440.png` (`captures/focus-note-1440.aria.yml`) with a discreet header (type/label, delete icon, close), serifed editable title at 1.6rem with counter visible only while the title field is focused, Markdown text area, tags and metadata line, and the helper note hidden.
14. WHEN the person opens the Document focus "PRD · Checkout em uma etapa" at 1440×900 THEN the system SHALL show `captures/focus-document-1440.png` (`captures/focus-document-1440.aria.yml`) as a single surface without a card border, title at 1.65rem, sections "Problema", "Resultado esperado" and "Fora do escopo", tags footer and the existing edit-on-blur behavior.
15. WHEN the person opens the Context focus "Contexto · Redesenho do checkout" at 1440×900 THEN the system SHALL show `captures/focus-context-1440.png` (`captures/focus-context-1440.aria.yml`) with title, stacked source cards ("2 fontes", "≈ 960 tokens"), help text "Referências, não cópias. Selecione este Context no canvas para levá-lo inteiro a uma sessão; cada envio fixa as versões.", source rows with version/tokens, hover remove and the informative estimate footer.
16. WHEN the person opens the Session focus "Sessão · Ideação de checkout" at 1440×900 THEN the system SHALL show `captures/focus-session-1440.png` (`captures/focus-session-1440.aria.yml`) with conversation and composer occupying the width, context collapsed behind a "Contexto · 2 fontes" toggle; activating the toggle SHALL show `captures/focus-session-context-1440.png` with the context side panel, snapshot box and dirty box, while preserving role="log", cancel, retry and send behavior.
17. WHEN the person opens the Approval focus "Publicar em 5% dos usuários" at 1440×900 THEN the system SHALL show `captures/focus-approval-1440.png` (`captures/focus-approval-1440.aria.yml`) with the "Aguardando decisão" kicker, title, description, requester, inline tags, "Pedir ajustes" and "Aprovar" buttons, human-decision note, and delete button named "Excluir aprovação: Publicar em 5% dos usuários"; approved/rejected states SHALL show their registered decision.
18. WHEN the person opens the Artifact focus "Prévia · Resumo do pedido" at 1440×900 THEN the system SHALL show `captures/focus-artifact-1440.png` (`captures/focus-artifact-1440.aria.yml`) with a large preview hero at left, facts at right, inline tags, a lavender "Abrir aprovação vinculada" action and the existing delete behavior.
19. WHEN the person opens the Kanban focus "Fluxo de entregas" at 1440×900 or 390×844 THEN the system SHALL show `captures/focus-kanban-1440.png` (`captures/focus-kanban-1440.aria.yml`) and `captures/focus-kanban-390.png` with the modal filled by columns/cards, title/tags header, Task refs carrying the flag icon, remove controls only on hover/focus, add-card affordance and horizontal column scrolling on mobile; opening the Organização board SHALL show `captures/board-organizacao-1440.png` with the real Kanban and List containers.
20. WHEN the person opens the List focus "Checklist de revisão" at 1440×900 THEN the system SHALL show `captures/focus-list-1440.png` (`captures/focus-list-1440.aria.yml`) with header, progress "1 de 4 itens", rows with 20 px custom checkboxes, checked row using `--lq-success-bg`/line-through, flag icon for Task refs, add-item input "+ Item" and "Vincular node"; any focus SHALL apply edits via the existing IPC, keep undo/remove/open behaviors, start focus on the panel (not delete) and return focus to the opener when closed.

### S4: Sala da Task como Dossiê de decisão (P1)

A Sala coloca resultado, critérios e decisão em primeiro plano, com evidências e conversas como apoio sob demanda.

**Acceptance Criteria**

21. WHEN the person opens the Sala of "Resumo do pedido com frete" at 1440×900 THEN the system SHALL show `captures/task-room-1440.png` (`captures/task-room-1440.aria.yml`): header with task title, state, "Precisa de você", "Conversas 2", "Editar", delete, fullscreen and close; verdict card with "Resultado esperado", goal, tags/local meta and ring "0/3" plus agent line; callout "Precisa de você"; "Prova de conclusão" card with progress bar and three criteria rows showing "falta conferir"; "Apoio" card with real evidence groups; and fixed decision bar with reason and disabled "Aceitar entrega".
22. WHEN the person marks criteria in the Sala THEN the system SHALL update the ring, progress bar, "conferido" labels and count immediately; "Aceitar entrega" SHALL become enabled only when task state is `review`, every criterion is checked and there is no impediment; accepting SHALL persist `state: "done"` through the existing update path, while completing an order in the Fábrica SHALL NOT change task state and an impediment SHALL keep accept disabled with its reason visible.
23. WHEN the person activates "Conversas 2" in the Sala at 1440×900 THEN the system SHALL show `captures/task-room-chats-1440.png` (`captures/task-room-chats-1440.aria.yml`) as a right drawer with tabs, messages, context tray, snapshot/dirty boxes and composer; sending, retry, cancel, snapshot update and context removal SHALL work via existing IPC; at 390×844 and 320×720 the Sala SHALL be full-screen (`captures/task-room-390.png`, `captures/task-room-320.png`) with no horizontal overflow.
24. WHEN the person uses the "Apoio" card THEN the system SHALL list the task's real approvals, artifacts, documents/notes and conversation preview; opening one SHALL open its focus/document reader, "Documento" and "Vincular conversa" pickers SHALL link real nodes, unlink SHALL update the task and show undo, and "Editar" / "Resolver impedimento" / delete with confirmation SHALL keep their existing persistence.
25. WHEN the task has zero criteria THEN the proof card SHALL show "Nenhum critério definido. Adicione o primeiro critério abaixo." with the add-criterion form open; adding or removing a criterion SHALL persist and update the ring/bar; delete buttons SHALL appear on hover but remain reachable by keyboard.
26. WHEN the Sala opens or closes THEN focus SHALL move to the panel/return to the opener, Tab SHALL traverse header, proof, support and decision controls without leaving the dialog, and the axe scan SHALL report no serious or critical violations.

### S5: Fábrica — Definição canvas-first com recursos, métricas e registro reais (P1)

A Definição OFS mostra o blueprint desenhado, recursos/métricas reais e os diálogos de nova fábrica/abrir pasta sem virar superfície de execução.

**Acceptance Criteria**

27. WHEN the Fábrica is open at 1440×900 with real registrations THEN the system SHALL show the "Fábrica" heading, factory switch summary and actions from `captures/factory-menu-1440.png` (`captures/factory-menu-1440.aria.yml`) listing only registered factories with real name/path/line summary, and `captures/factory-more-1440.png` with "Nova fábrica", "Abrir pasta", "Execuções simultâneas (global)" and "Remover vínculo"; with zero registrations it SHALL show a real empty state without any demo factory.
28. WHEN a line is shown on the Blueprint tab THEN the system SHALL show `captures/factory-blueprint-1440.png` (`captures/factory-blueprint-1440.aria.yml`) with line tabs, view tabs Blueprint/Arquivos/Recursos/Métricas, the stage map ("Início", stages, gates, conditional/loop/fork markers, "Fim") and stage inspector with prompt, worker, transitions, gates, "Ver arquivo OFS" and "Abrir este estágio no arquivo OFS"; blockers SHALL render in a visible "Não executável localmente" banner; at 390×844 and 320×720 the mobile layout SHALL show `captures/factory-blueprint-390.png` and `captures/factory-blueprint-320.png` without horizontal overflow.
29. WHEN the Recursos tab is active THEN the system SHALL show `captures/factory-resources-1440.png` (`captures/factory-resources-1440.aria.yml`) with real workers (name, role, model, body preview), real automations (name, schedule/trigger summary, status, preview) and non-blocking notices from the line diagnostics.
30. WHEN the Métricas tab is active THEN the system SHALL show `captures/factory-metrics-1440.png` (`captures/factory-metrics-1440.aria.yml`) with line/date filters and "Atualizar métricas" calling `factory_metrics`, summary counts/success rate/gate wait/retries, daily table and per-stage table from real runs; when tokens/cost are not exposed it SHALL show "Indisponível — o OpenCode não expõe tokens/custo por sessão nesta integração. Nada é estimado." and with zero runs SHALL show zero/empty real values.
31. WHEN the person activates "Nova fábrica" THEN the system SHALL show `captures/factory-new-dialog-1440.png` (`captures/factory-new-dialog-1440.aria.yml`) with required name, path hint "~/.local/share/polv/factories/", validation and "Criar fábrica" calling `factory_create`, selecting the created factory; "Abrir pasta" SHALL show `captures/factory-open-dialog-1440.png` (`captures/factory-open-dialog-1440.aria.yml`) with required path, hint "A pasta precisa conter factory.yaml ou polv-factory.yaml." and "Vincular pasta" calling `factory_register`, surfacing folder/validation errors.
32. WHEN the person confirms "Remover vínculo" THEN the system SHALL call `factory_unregister` and keep the files on disk; saving the global concurrency field with an integer 1–8 SHALL persist `factoryMaxConcurrentRuns` via `workspace_set_preference` and invalid values SHALL be rejected visibly.
33. The Definição OFS SHALL NOT render order creation, gate answer, cancel/retry or "Iniciar execução" controls; its instance summary SHALL show the real count of board instances ("usada por N instâncias" / "Nenhuma instância em board") and open the linked instance room when selected.

### S6: Fábrica em prática — node no board e Sala com gate em primeiro plano (P1)

A instância prática continua no board e abre uma Sala que prioriza gate/ordem, sem minimapa duplicado nem dados demo.

**Acceptance Criteria**

34. WHEN the Operação board is open at 1440×900 THEN the system SHALL show `captures/board-operacao-1440.png` (`captures/board-operacao-1440.aria.yml`) with the real factory node showing its title, line/factory link, config hash, "Abrir Sala", queue and stage columns (up to 3 orders per column plus "+N na Sala"), terminal counts and real linked Task indicator; activating "Abrir Sala" or expanding SHALL open the room for that instance.
35. WHEN the factory room opens at 1440×900 THEN the system SHALL show `captures/factory-room-1440.png` (`captures/factory-room-1440.aria.yml`) without the duplicated minimap: header with title, line link, factory name, config hash, active count, "Nova ordem" and close; tabs "Estações" and "Ajustes da instância"; station board with Fila and stage columns; selected-order inspector with status/hero, "Responder gate" answer form when a gate is open, "Cancelar ordem"/"Repetir estágio" as applicable and collapsed "Detalhes da ordem" (vínculo, config, percurso); at 390×844 SHALL show `captures/factory-room-390.png` with stacked layout and no horizontal overflow.
36. WHEN "Ajustes da instância" is active THEN the system SHALL show `captures/factory-room-config-1440.png` (`captures/factory-room-config-1440.aria.yml`) with instance name, line select, default prompt, initial context checkboxes and line automations checkboxes; "Salvar ajustes" SHALL persist the node config, update the displayed config hash and affect only new orders, keeping active orders' stored snapshot unchanged.
37. WHEN the person creates an order or answers a gate/cancels/retries in the room THEN the system SHALL call the existing real commands (`factory_run_start`, `factory_gate_answer`, `factory_run_cancel`, `factory_run_retry`) and update from `factory_reconcile`; no response, stage result or order status may be fabricated locally, and the S11 OpenCode flow SHALL continue to show a real completed order and linked task backlink.
38. WHEN the room has no orders or its instance has no line THEN the system SHALL show real empty states ("Nenhuma ordem", queue/stage columns empty) and keep "Nova ordem" unavailable with a visible reason; opening the linked Task, line definition or closing the room SHALL navigate to the real target with focus management.

### S7: Arquivos OFS — leitura/escrita real, modo foco e proteção de dados (P1)

A aba Arquivos vira uma superfície de edição dominante, com árvore sob demanda, gravação real e diagnósticos sem perder o texto.

**Acceptance Criteria**

39. WHEN the Arquivos tab is active at 1440×900 THEN the system SHALL show `captures/factory-files-1440.png` (`captures/factory-files-1440.aria.yml`) in focus mode: 48 px bar with back "Fábrica", file picker path, project/line label, save-state text, "Descartar"/"Salvar" buttons, "Mais ações do editor", and an editor with synced monospace line gutter occupying the remaining screen; global tabs/footer SHALL be absent; at 390×844 and 320×720 SHALL show `captures/factory-files-390.png` and `captures/factory-files-320.png` with the compact bar and editor dominating without horizontal overflow.
40. WHEN the person opens the file picker THEN the system SHALL show `captures/factory-files-tree-1440.png` (`captures/factory-files-tree-1440.aria.yml`) as an overlay tree with the active file, dirty dots, footer path and groups for polv-factory.yaml, warp-factory-component-exports.yaml, the active line's factory.yaml, workers/, automations/, scorers/, runners/, webhooks/, benchmarks/, imports/ and settings/; each entry SHALL carry a stable factory-relative `path` and a line-relative `displayPath`, selecting a file SHALL call `factory_file_read` with the factory-relative path and show its real UTF-8 content, and on mobile the tree SHALL become a 300 px/88vw drawer with visible groups.
41. WHEN the person opens the editor "⋯" menu THEN the system SHALL show `captures/factory-files-more-1440.png` (`captures/factory-files-more-1440.aria.yml`) with "Abrir pasta no gerenciador", "Ver blueprint" and "Como a edição funciona"; the help dialog SHALL show `captures/factory-files-help-1440.png` (`captures/factory-files-help-1440.aria.yml`), "Abrir pasta no gerenciador" SHALL call `factory_open_folder` for the active factory and show success/error feedback, and no editor or arbitrary command may be launched.
42. WHEN the editor content differs from the disk content THEN the system SHALL show "Alterações não salvas", a dirty dot on the file tree, enabled "Salvar"/"Descartar" and `captures/factory-files-dirty-1440.png` (`captures/factory-files-dirty-1440.aria.yml`); Ctrl+S/Cmd+S SHALL save; "Descartar" SHALL restore the disk content and disable both buttons; switching file/line/tab and returning SHALL restore the draft and dirty state as in `captures/factory-files-draft-return-1440.png` for the app session keyed by `(factoryId, factoryRelativePath)`, and closing the app SHALL discard memory drafts without altering disk; while a save is in flight the editor SHALL ignore duplicate Save/Discard triggers and track a draft revision so text typed during the request is never marked clean or discarded.
43. WHEN the person saves with an unchanged disk version THEN `factory_file_write` SHALL acquire the cross-process write lock (`BEGIN IMMEDIATE` in `polv-store`), re-read the current version under the lock, write the exact UTF-8 content atomically through the verified parent directory descriptor, return the new SHA-256 `version` and reloaded `FactoryDetail`, and the UI SHALL clear dirty state only if the draft content/revision is still the saved one, update the base version, toast the saved path, and reflect the new projection in Blueprint/Recursos/Métricas; if newer text was typed during the request the editor SHALL keep it dirty against the returned version.
44. WHEN saving produces invalid YAML or an OFS schema error THEN the system SHALL keep the exact saved bytes on disk, return diagnostics with the reloaded projection, show the errors in the UI and clear the draft only if its revision still equals the written content; active orders SHALL keep their snapshot, new orders SHALL be blocked with the diagnostic reason, and no rollback of the user's text may occur.
45. IF a `factory_register`, `factory_detail`/`inspect_factory`, `factory_files_list`, `factory_file_read`, `factory_file_write` or `run_start` reaches a symlinked root, a manifest line path or known OFS directory/file (`workers`, `automations`, `scorers`, `runners`, `webhooks`, `benchmarks`, `imports`, `settings`) that is a symlink or resolves outside the canonical factory root, OR a request names an absolute path, `..`, hidden segment, NUL, non-allowlisted file or alias like a changed manifest line mapping THEN the system SHALL reject/handle it as `400 path_not_allowed`/`404 not_found` (or a blocking diagnostic when listing/inspecting) without reading, writing or executing outside the registered folder; Unix traversal SHALL use `openat`/`renameat` with `O_NOFOLLOW` from the canonical root directory descriptor so swapping an intermediate directory for a symlink during the call cannot escape, and changing a manifest line path between read and write SHALL never redirect a draft to another line's file.
46. IF the file changed externally after the read version, OR two app copies/dev-server requests write the same file/version concurrently THEN `factory_file_write` SHALL leave the external bytes untouched, return `409 conflict` for the stale/concurrent writer (exactly one concurrent writer may return `200`), and the UI SHALL keep the draft and show the conflict banner with "Recarregar do disco" (confirmation discards draft) and "Salvar por cima" (an explicit second action that re-reads the current version under the lock and writes the draft); after explicit overwrite the new version SHALL be stored and a further save with the old version SHALL conflict again, and a deleted target SHALL return `404 not_found`.
47. WHEN `factory_open_folder` is called THEN it SHALL accept only a `factoryId` present in the `factories` registration, resolve its canonical existing non-symlink directory, invoke the fixed platform opener (`xdg-open`/`open`/`explorer`) with the path as a single argument and no shell, and return `404 not_found`/`400 invalid` for unregistered, missing or non-directory paths; it SHALL not perform network access or accept an arbitrary path from the UI; in browser/dev mode, `polv-dev-server` `/__ipc/*` SHALL reject requests whose Host is not loopback, whose Origin is present and not a local dev origin (127.0.0.1:1420/4174 ou localhost:1420/4174) or whose `Content-Type` is not `application/json` with `403` without dispatching, while same-origin JSON loopback requests pass.
48. WHEN the person activates "Ver arquivo OFS" or "Abrir este estágio no arquivo OFS" on the Blueprint THEN the system SHALL switch to the Arquivos focus, select the file's factory-relative path (factory.yaml of the active line or the relevant worker/automation/scorer file) and place the cursor/scroll on the selected stage block while preserving any existing draft.
49. WHEN a worker, automation, runner, webhook, benchmark, import or settings file is saved THEN the system SHALL re-list and re-inspect the factory so only real contents/diagnostics from those files appear in the tree, Recursos/Blueprint and overview; no hardcoded catalog content from the prototype may be displayed.

### S8: Memória, Configurações, Busca e Nova sessão priorizadas (P1)

As telas de apoio passam a ter cabeçalho compacto, abas/seções focadas e o conteúdo principal dominando.

**Acceptance Criteria**

50. WHEN Memória opens at 1440×900 THEN the system SHALL show `captures/memory-1440.png` (`captures/memory-1440.aria.yml`) with compact header stats (contexts, sessions, sessions with snapshot), filter row (search, board select, "Só sessões com snapshot", "Limpar filtros"), tab pills "Tudo"/"Contextos"/"Sessões" with real counts and list sections/actions; selecting "Sessões" SHALL show `captures/memory-sessions-1440.png` (`captures/memory-sessions-1440.aria.yml`); at 390×844 SHALL show `captures/memory-390.png` without horizontal overflow and preserve real empty/filter states.
51. WHEN Configurações opens at 1440×900 THEN the system SHALL show `captures/settings-1440.png` (`captures/settings-1440.aria.yml`) with header "Configurações", "Voltar ao workspace" and tab pills "Integrações", "Idioma", "Dados locais", "Atalhos" and "Sobre" showing exactly one active section at a time; "Integrações" SHALL show real OpenCode/Claude Code/Codex status and real usage bars/errors; selecting "Dados locais" SHALL show `captures/settings-data-1440.png` (`captures/settings-data-1440.aria.yml`) with export/import/reset; at 390×844 SHALL show `captures/settings-390.png` with no horizontal overflow.
52. WHEN a Settings tab changes or the person rechecks integrations/export/imports/resets THEN the system SHALL preserve status/errors, call the existing commands, confirm resets, and "Sobre" SHALL display the real app version `0.1.0` and "Design System Polv v0.5" with real audit/status labels rather than the prototype version or demo usage.
53. WHEN Busca opens at 1440×900 THEN the system SHALL show `captures/search-1440.png` (`captures/search-1440.aria.yml`) as a top-anchored 56rem dialog with a 72 px input, close button, filter row (type/board), result count, recent searches, result rows and keyboard hints; filtering/navigating SHALL use real `workspace_search` results, loading/error/empty states SHALL remain real, and at 390×844 SHALL show `captures/search-390.png` full-screen without horizontal overflow.
54. WHEN Nova sessão opens at 1440×900 THEN the system SHALL show `captures/new-session-1440.png` (`captures/new-session-1440.aria.yml`) single-screen with destination select and context section first, "Modelo e nome" as a collapsed `<details>` with runtime summary, and "Cancelar"/"Criar sessão" actions; expanding the advanced section SHALL show `captures/new-session-advanced-1440.png` (`captures/new-session-advanced-1440.aria.yml`); at 390×844 SHALL show `captures/new-session-390.png` without horizontal overflow; validation, real runtime status and `workspace_create_session` with the fixed snapshot SHALL work.

### S9: Dados reais, WIP incorporado e regressão completa (P1)

Nenhum dado demo substitui o estado real, e o pacote termina verificado em todas as larguras e comandos do repositório.

**Acceptance Criteria**

55. The system SHALL NOT render prototype demo data (`Fábrica de Produto`, `Fábrica de Suporte`, demo orders/metrics/usage or demo counts) unless those records exist in the workspace/OpenCode; every Fábrica/global/memory/settings value SHALL come from `workspace_load`, `factory_list`, `factory_detail`, `factory_metrics`, `factory_events_since` or integrations check, and empty/error/offline states SHALL show real messages.
56. WHEN the feature is delivered THEN all pre-existing design-fidelity working-tree modifications (`FirstBoardDialog.tsx`, `Canvas.module.css`, `FocusDialog.module.css`, `Onboarding.module.css`, `NewSessionWizard*`, `SettingsPage*`, `usage*`, `styles/app.css`, `styles/nodes.css`, e2e `s10`/`s2`/`s3`/`s7`/`s9`) SHALL be included in the feature's commits with the v33 adjustments, and no unrelated untracked or generated test artifact may be committed.
57. The system SHALL preserve real loading/error/offline/empty states and keyboard/focus behavior on every touched screen, keep `scrollWidth <= innerWidth` at 1440×900, 390×844 and 320×720, keep axe serious/critical violations at zero in the changed flows, and pass `bash scripts/check.sh` (fmt, clippy, cargo test, typecheck, Biome, Vitest, Playwright/e2e including the existing S11 factory flow and S1–S10 regressions).

## Out of scope

| Excluded | Why |
| --- | --- |
| Criar/apagar arquivos OFS pela árvore ou editor estrutural de formulários | A entrega cobre a edição dos arquivos OFS conhecidos já existentes; criação de nova fábrica e vínculo de pasta continuam as ações estruturais. |
| Persistir rascunhos do editor entre reinícios do app ou sincronizar com nuvem | Decisão do usuário: rascunho vive na sessão do app; arquivo em disco é a fonte de verdade; nada é enviado à nuvem. |
| Executar scorers/benchmarks, webhooks, triggers externos, runners declarativos, shared components, hooks, MCP, secrets ou checkout de repositórios | Continua o subconjunto declarado da Fábrica local (v27/spec original) e permanece explicitamente rejeitado com diagnóstico. |
| Novo runtime, nova biblioteca de UI, novo router ou novas tabelas SQLite | Reutiliza Tauri/React/Radix/Zustand/React Flow e o store v3 existentes. |
| Trocar a semântica de aceite de Task, de conclusão de ordem ou de snapshot por ordem | AD-020 e os critérios existentes permanecem; o design apenas reorganiza a apresentação. |
| UI de idiomas além de pt-BR, tema escuro ou editor de código com syntax highlighting | Design v33 é tema claro único e catálogo pt-BR; editor é textarea monoespaçado com gutter. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Alterações design-fidelity já presentes no working tree | Incorporadas e commitadas junto com a feature, nas fatias correspondentes | Resposta do usuário à pergunta sobre o WIP não commitado | y |
| Rascunhos do editor OFS ao fechar o app | Descartados da memória; o arquivo em disco permanece no último salvamento | Decisão do usuário "Manter rascunho na sessão (Recommended)" | y |
| Conflito externo ao salvar | Salvamento bloqueado; “Recarregar do disco” (com confirmação) ou “Salvar por cima” explícito | Decisão do usuário "Recarregar ou sobrescrever explícito (Recommended)" | y |
| Rótulo do item de abrir pasta | "Abrir pasta no gerenciador", abrindo o gerenciador de arquivos do SO | Decisão do usuário "“Abrir pasta no gerenciador” (Recommended)" | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 (gravar arquivos OFS): "Gravar e diagnosticar (Recommended)" - criteria 43, 44; AD-021.
- Q2 (escopo dos arquivos): "Todos os arquivos OFS conhecidos (Recommended)" - criteria 40, 45, 49; AD-021.
- Q3 (abrir pasta): "Abrir no gerenciador de arquivos (Recommended)" - criteria 41, 47; AD-023.
- Q4 (WIP não commitado): "Incorporar e commitar junto" - Assumptions (WIP incorporado) e criterion 56.
- Q5 (o que nunca pode acontecer): "Aceito a lista (Recommended)" - Must never e criteria 43, 44, 45, 47, 55, 57.
- Q6 (rascunho ao sair): "Manter rascunho na sessão (Recommended)" - criterion 42; AD-022.
- Q7 (conflito ao salvar): "Recarregar ou sobrescrever explícito (Recommended)" - criteria 43, 46; AD-022.
- Q8 (rótulo abrir pasta): "“Abrir pasta no gerenciador” (Recommended)" - criterion 41; AD-023; Differences from the source.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| Fábricas de exemplo “Fábrica de Produto” e “Fábrica de Suporte”, ordens, recursos, métricas e uso estáticos | Somente fábricas registradas, ordens/métricas/recursos reais do workspace e do OpenCode, sem semear demo; estados vazios reais | y - AD-024 |
| Botão “Estados do sistema (demonstração)” no rail | Botão omitido; apenas estados reais (loading, offline, erro, vazio) | y - AD-008 |
| Árvore de Arquivos OFS limitada a factory.yaml, workers, automations e scorers da linha | Árvore inclui também polv-factory.yaml, warp-factory-component-exports.yaml, runners, webhooks, benchmarks, imports e settings da fábrica/linha | y - AD-021 |
| Editor OFS do protótipo só atualiza estado local, sem conflito nem diagnósticos | Leitura/gravação real em disco com versão SHA-256, escrita atômica, conflito explícito e diagnósticos após salvar (YAML inválido é gravado) | y - AD-021 |
| Item “Abrir pasta no editor” | Item “Abrir pasta no gerenciador”, abrindo a pasta registrada no gerenciador de arquivos do SO | y - AD-023 |
| Sobre mostra “Versão v24” e “Design System Polv v0.4” | Sobre mostra a versão real do app (0.1.0) e “Design System Polv v0.5” | y - AD-025 |
| Legenda de Relações lista cinco relações (sem “relacionado”) | Legenda mantém a sexta relação “relacionado” já aprovada no MVP | y - AD-019 |

## Sources

- OpenDesign project `Polv · Design do produto` (`c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3`), arquivo `Workspace.html` versão 33 (`http://127.0.0.1:7456/api/projects/c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3/raw/Workspace.html`, consultado em 2026-12-22) - binding - fonte visual mais atual de todas as telas e estados abaixo.
- ![onboarding-1440](captures/onboarding-1440.png) (`captures/onboarding-1440.aria.yml`) - binding - onboarding desktop 1440×900.
- ![onboarding-390](captures/onboarding-390.png) (`captures/onboarding-390.aria.yml`) - binding - onboarding mobile 390×844.
- ![onboarding-320](captures/onboarding-320.png) (`captures/onboarding-320.aria.yml`) - binding - onboarding compacto 320×720.
- ![onboarding-board-dialog-1440](captures/onboarding-board-dialog-1440.png) (`captures/onboarding-board-dialog-1440.aria.yml`) - binding - diálogo do primeiro board 1440×900.
- ![onboarding-board-dialog-390](captures/onboarding-board-dialog-390.png) (`captures/onboarding-board-dialog-390.aria.yml`) - binding - diálogo do primeiro board 390×844.
- ![global-1440](captures/global-1440.png) (`captures/global-1440.aria.yml`) - binding - Visão global 1440×900.
- ![global-390](captures/global-390.png) (`captures/global-390.aria.yml`) - binding - Visão global 390×844.
- ![global-320](captures/global-320.png) (`captures/global-320.aria.yml`) - binding - Visão global 320×720.
- ![board-checkout-1440](captures/board-checkout-1440.png) (`captures/board-checkout-1440.aria.yml`) - binding - board Checkout 1440×900.
- ![board-checkout-390](captures/board-checkout-390.png) (`captures/board-checkout-390.aria.yml`) - binding - board Checkout 390×844.
- ![board-checkout-320](captures/board-checkout-320.png) (`captures/board-checkout-320.aria.yml`) - binding - board Checkout 320×720.
- ![board-filters-1440](captures/board-filters-1440.png) (`captures/board-filters-1440.aria.yml`) - binding - popover de Filtros 1440×900.
- ![board-legend-1440](captures/board-legend-1440.png) (`captures/board-legend-1440.aria.yml`) - binding - popover de Relações 1440×900.
- ![board-roadmap-1440](captures/board-roadmap-1440.png) (`captures/board-roadmap-1440.aria.yml`) - binding - board Roadmap 1440×900.
- ![board-organizacao-1440](captures/board-organizacao-1440.png) (`captures/board-organizacao-1440.aria.yml`) - binding - board Organização com Kanban e Lista 1440×900.
- ![board-operacao-1440](captures/board-operacao-1440.png) (`captures/board-operacao-1440.aria.yml`) - binding - board Operação com node Fábrica 1440×900.
- ![focus-note-1440](captures/focus-note-1440.png) (`captures/focus-note-1440.aria.yml`) - binding - foco Nota 1440×900.
- ![focus-document-1440](captures/focus-document-1440.png) (`captures/focus-document-1440.aria.yml`) - binding - foco Documento 1440×900.
- ![focus-context-1440](captures/focus-context-1440.png) (`captures/focus-context-1440.aria.yml`) - binding - foco Contexto 1440×900.
- ![focus-session-1440](captures/focus-session-1440.png) (`captures/focus-session-1440.aria.yml`) - binding - foco Sessão 1440×900.
- ![focus-session-context-1440](captures/focus-session-context-1440.png) (`captures/focus-session-context-1440.aria.yml`) - binding - foco Sessão com contexto aberto 1440×900.
- ![focus-approval-1440](captures/focus-approval-1440.png) (`captures/focus-approval-1440.aria.yml`) - binding - foco Aprovação 1440×900.
- ![focus-artifact-1440](captures/focus-artifact-1440.png) (`captures/focus-artifact-1440.aria.yml`) - binding - foco Artefato 1440×900.
- ![focus-kanban-1440](captures/focus-kanban-1440.png) (`captures/focus-kanban-1440.aria.yml`) - binding - foco Kanban 1440×900.
- ![focus-kanban-390](captures/focus-kanban-390.png) (`captures/focus-kanban-390.aria.yml`) - binding - foco Kanban 390×844.
- ![focus-list-1440](captures/focus-list-1440.png) (`captures/focus-list-1440.aria.yml`) - binding - foco Lista 1440×900.
- ![task-room-1440](captures/task-room-1440.png) (`captures/task-room-1440.aria.yml`) - binding - Sala da Task 1440×900.
- ![task-room-chats-1440](captures/task-room-chats-1440.png) (`captures/task-room-chats-1440.aria.yml`) - binding - Sala da Task com drawer de conversas 1440×900.
- ![task-room-390](captures/task-room-390.png) (`captures/task-room-390.aria.yml`) - binding - Sala da Task 390×844.
- ![task-room-320](captures/task-room-320.png) (`captures/task-room-320.aria.yml`) - binding - Sala da Task 320×720.
- ![factory-menu-1440](captures/factory-menu-1440.png) (`captures/factory-menu-1440.aria.yml`) - binding - menu de fábricas 1440×900.
- ![factory-more-1440](captures/factory-more-1440.png) (`captures/factory-more-1440.aria.yml`) - binding - menu de ações da Fábrica 1440×900.
- ![factory-blueprint-1440](captures/factory-blueprint-1440.png) (`captures/factory-blueprint-1440.aria.yml`) - binding - Definição OFS Blueprint 1440×900.
- ![factory-blueprint-390](captures/factory-blueprint-390.png) (`captures/factory-blueprint-390.aria.yml`) - binding - Definição OFS Blueprint 390×844.
- ![factory-blueprint-320](captures/factory-blueprint-320.png) (`captures/factory-blueprint-320.aria.yml`) - binding - Definição OFS Blueprint 320×720.
- ![factory-resources-1440](captures/factory-resources-1440.png) (`captures/factory-resources-1440.aria.yml`) - binding - Recursos da linha 1440×900.
- ![factory-metrics-1440](captures/factory-metrics-1440.png) (`captures/factory-metrics-1440.aria.yml`) - binding - Métricas 1440×900.
- ![factory-new-dialog-1440](captures/factory-new-dialog-1440.png) (`captures/factory-new-dialog-1440.aria.yml`) - binding - diálogo Nova fábrica 1440×900.
- ![factory-open-dialog-1440](captures/factory-open-dialog-1440.png) (`captures/factory-open-dialog-1440.aria.yml`) - binding - diálogo Abrir pasta 1440×900.
- ![factory-files-1440](captures/factory-files-1440.png) (`captures/factory-files-1440.aria.yml`) - binding - Arquivos OFS em modo foco 1440×900.
- ![factory-files-tree-1440](captures/factory-files-tree-1440.png) (`captures/factory-files-tree-1440.aria.yml`) - binding - árvore de Arquivos OFS 1440×900.
- ![factory-files-more-1440](captures/factory-files-more-1440.png) (`captures/factory-files-more-1440.aria.yml`) - binding - menu do editor 1440×900.
- ![factory-files-help-1440](captures/factory-files-help-1440.png) (`captures/factory-files-help-1440.aria.yml`) - binding - diálogo Como a edição funciona 1440×900.
- ![factory-files-dirty-1440](captures/factory-files-dirty-1440.png) (`captures/factory-files-dirty-1440.aria.yml`) - binding - editor com alterações não salvas 1440×900.
- ![factory-files-draft-return-1440](captures/factory-files-draft-return-1440.png) (`captures/factory-files-draft-return-1440.aria.yml`) - binding - rascunho preservado ao voltar para Arquivos 1440×900.
- ![factory-files-390](captures/factory-files-390.png) (`captures/factory-files-390.aria.yml`) - binding - Arquivos OFS 390×844.
- ![factory-files-320](captures/factory-files-320.png) (`captures/factory-files-320.aria.yml`) - binding - Arquivos OFS 320×720.
- ![factory-room-1440](captures/factory-room-1440.png) (`captures/factory-room-1440.aria.yml`) - binding - Sala da Fábrica 1440×900.
- ![factory-room-config-1440](captures/factory-room-config-1440.png) (`captures/factory-room-config-1440.aria.yml`) - binding - Ajustes da instância 1440×900.
- ![factory-room-390](captures/factory-room-390.png) (`captures/factory-room-390.aria.yml`) - binding - Sala da Fábrica 390×844.
- ![memory-1440](captures/memory-1440.png) (`captures/memory-1440.aria.yml`) - binding - Memória 1440×900.
- ![memory-sessions-1440](captures/memory-sessions-1440.png) (`captures/memory-sessions-1440.aria.yml`) - binding - Memória aba Sessões 1440×900.
- ![memory-390](captures/memory-390.png) (`captures/memory-390.aria.yml`) - binding - Memória 390×844.
- ![settings-1440](captures/settings-1440.png) (`captures/settings-1440.aria.yml`) - binding - Configurações 1440×900.
- ![settings-data-1440](captures/settings-data-1440.png) (`captures/settings-data-1440.aria.yml`) - binding - Configurações Dados locais 1440×900.
- ![settings-390](captures/settings-390.png) (`captures/settings-390.aria.yml`) - binding - Configurações 390×844.
- ![search-1440](captures/search-1440.png) (`captures/search-1440.aria.yml`) - binding - Busca 1440×900.
- ![search-390](captures/search-390.png) (`captures/search-390.aria.yml`) - binding - Busca 390×844.
- ![new-session-1440](captures/new-session-1440.png) (`captures/new-session-1440.aria.yml`) - binding - Nova sessão 1440×900.
- ![new-session-advanced-1440](captures/new-session-advanced-1440.png) (`captures/new-session-advanced-1440.aria.yml`) - binding - Nova sessão com Modelo e nome abertos 1440×900.
- ![new-session-390](captures/new-session-390.png) (`captures/new-session-390.aria.yml`) - binding - Nova sessão 390×844.
