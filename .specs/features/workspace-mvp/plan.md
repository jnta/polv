# Polv — Workspace MVP

**Approved**: 2026-12-19 - user: "aprovado"
**Settled mid-build**: none
**Review**: sent at 4da0944
**Fix pass:** done - corrected the review findings in core/store/agent/session and UI (Kanban refs, Task acceptance invariant, phase bounds/clamp, required boolean forms, usage stats error, stale preferences/agent state and remote reset cleanup, token estimates, related relations, roadmap filters, confirm focus, room return, permission decision validation) with regression tests and rebuilt Linux packages
**Break the plan**: round 1 - critical: 2 - (1) histórico remoto do OpenCode retinha contexto excluído/cruzado → sessão remota por escopo/fingerprint de contexto, nova sessão ao mudar contexto/versão/Task e remoção da anterior; (2) ferramentas do OpenCode podiam ler/escrever fora do contexto e no SQLite → location em sandbox + permissions deny-all exceto question (door 6); altos: SSE volátil → reconciliação wait/message + idempotência; permission/form sem tratamento → cartão humano + reply endpoints; CLI fora do pacote → `polv` instalado no PATH pelo pacote Linux.

## Problem

Hoje a Polv existe apenas como especificação de produto (`PRD.md` v2.3), Design System `ds-liquen` v0.4 e protótipo navegável `Workspace.html` v23 no OpenDesign. A pessoa consegue visualizar os fluxos no protótipo, mas não consegue usar a Polv: o protótipo guarda só preferências em `localStorage` e simula agente, respostas, versões e snapshots; a prova em `poc/` é apenas um diagnóstico Electrobun/Bun que testa OpenCode e um CLI experimental com banco temporário. Nenhum board, node, relação, contexto, sessão ou aprovação sobrevive a um recarregamento, e não existe app instalável nem CLI integrada ao workspace real.

O custo é que as decisões de produto e design já validadas (onboarding, 9 tipos de node, relações, Sala da task, contexto explícito, snapshot, aprovação humana, busca, Memória, templates, Kanban/Lista, configurações e acessibilidade) não podem ser usadas, testadas com dados reais nem exercitadas por agentes/skills. Cada iteração continua sendo uma simulação manual no HTML, sem persistência local, sem integração real com OpenCode e sem superfície compartilhada entre app e CLI.

Quando esta entrega existir, uma pessoa em Linux x86-64 abre a Polv instalada, conclui o onboarding ou carrega o workspace de exemplo, organiza boards/nodes/relações em um canvas persistente, usa Kanban/Lista e a Sala da task, conversa com uma sessão real do OpenCode usando somente o contexto explícito e seus snapshots, registra aprovações/aceites humanos, busca no histórico local, gerencia Configurações e exporta/importa o workspace; o CLI `polv` opera o mesmo workspace para agentes e skills.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Perder ou corromper dados locais em falha de save, import, reset, exclusão ou lote da CLI | SQLite com transações e rollback em `polv-store`; validação de schema antes de substituir dados; confirmação para ações irreversíveis; testes de falha | 5, 12, 30, 48, 49 |
| Agente ler conteúdo fora do contexto ativo/snapshot, contexto removido/antigo ou misturar o contexto de outra Task | `polv-core` resolve IDs ativos e fingerprint `(sessão, escopo Task/standalone, id:versão)`; `polv-agents` só reutiliza sessão remota com fingerprint idêntico, cria nova sessão isolada ao mudar contexto/versão/escopo e encerra a anterior; payload e histórico remoto testados entre duas Tasks e após exclusão/versão | 44, 45, 45b |
| Agente aprovar em nome da pessoa, concluir Task com impedimento/critério pendente ou mexer no SQLite da Polv | Sessão remota criada em diretório sandbox próprio com `permissions` deny-all exceto `question` (sem shell/read/edit/web/subagent), fora do diretório do banco; invariantes em `polv-core` + ações desabilitadas com motivo na UI; aprovação/aceite só por ação explícita humana; testes de policy e tentativa inválida | 24, 39, 45a |
| Remover card, item, coluna, referência, vínculo ou unlink apagando o node referenciado | Operações de remoção só alteram referências/vínculos; testes cobrem cada tipo de remoção e undo | 22, 26, 31, 40, 41 |
| Executar HTML/script vindo de Markdown ou do agente, ou vazar credenciais/segredos em log/export | Renderização Markdown sem HTML cru (`react-markdown` sem `rehype-raw`), CSP do Tauri restringindo conteúdo remoto, logs sem senha/token, export só com dados do workspace | 49, 52 |
| Mostrar dados fictícios como se fossem reais (uso de exemplo, disponibilidade falsa, gatilhos de demo em produção) | Integrações leem OpenCode real; `HARNESS_USAGE`/simulação removidos; botão de demo removido (AD-004, AD-008); exemplo só carrega por ação explícita | 4, 32, 47 |
| Ação destrutiva sem confirmação ou reversível sem undo; estado dependente só de cor; perda de foco/teclado | Diálogo de confirmação com foco seguro, toast de undo 7 s, tokens/ícone+texto, foco visível e testes de teclado | 30, 31, 34 |
| Conteúdo crítico cortado ou rolagem horizontal da página em 320 px | Regras de wrap/scroll interno, regiões focáveis rotuladas e verificação em 320/390 px | 6, 10, 33, 34, 38, 46 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| OpenCode local service pode estar parado; quando iniciado em `opencode serve --hostname 127.0.0.1 --port N`, imprime URL e senha, exige Basic auth `opencode:<password>` e responde `/api/info` com versão/pid/urls | sandbox | 2026-12-19: `opencode service status` = `stopped`; `opencode serve --port 41235` retornou senha; `/api/info` sem auth = 401 `UnauthorizedError`; com Basic auth = 200 `{"version":"2.6.4","pid":…}`; `opencode --version` = 2.6.4 |
| OpenCode v2 expõe sessões, modelos e uso: `GET /api/session`, `GET /api/model`, `GET /api/experimental/session/stats`, `GET /api/experimental/usage/limits` | sandbox | 2026-12-19: `/openapi.json` listou as rotas; `GET /api/experimental/usage/limits` retornou `go.rolling/weekly/monthly` (percent, limited, resetsAt), `budgets` e `workspace`; `GET /api/model` retornou modelos; `GET /api/session` retornou sessões com tokens/custo/modelo |
| OpenCode aceita `POST /api/session` com `id` idempotente, `location` (diretório de trabalho) e `permissions` (`[{action,resource,effect}]`), devolve a sessão com location/permissions e `DELETE /api/session/{id}` remove a sessão | sandbox | 2026-12-19: `POST /api/session` com `location:/tmp/oc-probe/sandbox` e `permissions:[{"action":"*","resource":"*","effect":"deny"}]` retornou 200 com a sessão, location e permissions; `DELETE /api/session/{id}` = 204; sessão de teste removida |
| `POST /api/session/{id}/prompt` só enfileira e retorna antes do agente terminar; `GET /api/event` é volátil (overflows e perde eventos em desconexão); conclusão vem de `POST /api/experimental/session/{id}/wait` + `GET /api/session/{id}/message`; `prompt.id` repetido retorna o item original (retry-safe) | doc | 2026-12-19: descrições e schemas no `/openapi.json` local e na API v2 (https://opencode.ai/v2/docs/api); `wait`/`message` verificados em sandbox: `POST .../wait` = 204 ocioso, `GET .../message` = `{"data":[],"cursor":...}`; prompt real não enviado para não gastar tokens |
| Pedidos de permissão e formulários do OpenCode (`permission.asked`, `form.created`, `permission.replied`, `form.replied/cancelled`) são listados por `GET /api/session/{id}/permission` e `/form`, respondidos por `POST /api/session/{id}/permission/{requestID}/reply` (decisão `once`, `always` ou `reject`) e `POST /api/session/{id}/form/{formID}/reply` (`{answer}`) | sandbox | 2026-12-19: `GET /api/session/{id}/permission` e `/form` retornaram `{"data":[]}` na sessão de teste; rotas/schemas de reply e eventos no `/openapi.json` local e docs (https://opencode.ai/docs/permissions) |
| Tauri 2 executa o app desktop em Linux x86-64 com WebKitGTK 4.1 e empacota `.deb`/AppImage | sandbox | 2026-12-19: ambiente tem `rustc 1.100.1`, `cargo 1.100.1`, `node 26.13.1`, `webkit2gtk-4.1 2.54.1`, `gtk+-3.0 3.24.52`, `libsoup-3.0 3.8.0`, `libxkbcommon`, `libwayland-client`, `libvulkan` e display Wayland/X11 ativo |

## Shape

Reutiliza bibliotecas existentes em vez de recriar: `@xyflow/react` para canvas/pan/zoom/arestas/resize, Radix UI para primitivas acessíveis (dialog, popover, listbox, menu, tooltip, tabs, checkbox), `react-markdown` + `remark-gfm` para leitura/streaming Markdown, Zustand para estado de UI, `rusqlite` (SQLite embutido com FTS5) para persistência/busca, Tauri 2 para shell desktop/IPC, e o serviço OpenCode local para agentes e uso. As regras que mudam resultado rodam em camadas alcançadas pelos testes: invariantes/transições/snapshot/export em `polv-core` (`cargo test`), SQLite/FTS5/transações em `polv-store` (`cargo test` com banco temporário), integração OpenCode em `polv-agents` (`cargo test` com servidor local/mocks de contrato), filtros/contagens/visibilidade em módulos TS puros (`vitest`) e UI em Testing Library + Playwright nas larguras dos captures; o JSX não contém regra de domínio.

1. `apps/desktop/src` (new) — UI React (views por feature, Radix + CSS Modules + tokens do DS); gesto do usuário chama o cliente IPC tipado em `apps/desktop/src/lib/ipc.ts`; nada de SQL no frontend.
2. `apps/desktop/src-tauri` (door 2) — camada Tauri 2 fina: comandos tipados, eventos para streaming, janela 320 px mínimo, CSP; valida envelope e delega a `polv-core` ou `polv-agents`.
3. `polv-core` (new) — domínio e invariantes (Workspace/Board/Node/Edge/Task/Room/snapshot/export/import), regras de filtro/ordenação/contexto, máquinas de estado; chama `polv-store` em transação e devolve DTO.
4. `polv-store` (door 1) — SQLite (`rusqlite` bundled) + FTS5, migrações, repositórios, artefatos, export/import, mapeamento de sessões remotas/execuções e perguntas pendentes; persiste a operação e devolve o snapshot atualizado.
5. `polv-agents` (door 6) — adaptador OpenCode: descobre registro/senha do serviço local, Basic auth, `/api/info`, `/api/model`, `/api/session`, `/api/event` (SSE), prompt/interrupt, `wait` + `/api/session/{id}/message`, `/permission` e `/form`, `/api/experimental/usage/limits` e `/api/experimental/session/stats`; cria cada sessão remota em sandbox com policy deny-all (exceto `question`) e chave de escopo/fingerprint de contexto; reconcilia execuções e entrega status/eventos Tauri; não conhece regra de UI.
6. `polv-cli` (door 5) — binário `polv` (context/apply/attach/evidence/export/templates) que abre o mesmo banco via `polv-core`/`polv-store`, com `POLV_DB` opcional; instalado pelo pacote Linux junto ao app.
7. out: DTO/snapshot volta ao cliente IPC e o Zustand atualiza a tela; o CLI lê/escreve o mesmo SQLite e a UI reflete na próxima leitura/foco.

```mermaid
sequenceDiagram
    participant UI as apps/desktop/src
    participant IPC as apps/desktop/src-tauri
    participant Core as polv-core
    participant Store as polv-store
    participant Agents as polv-agents
    participant CLI as polv-cli
    UI->>IPC: 1. invoke('workspace_*' / 'session_*')
    IPC->>Core: 2. validate + domain operation
    Core->>Store: 3. SQLite transaction + FTS5
    Store-->>Core: 4. snapshot / DTO
    Core-->>UI: 4. snapshot / DTO via IPC
    UI->>IPC: 5. session_send / session_cancel
    IPC->>Agents: 5. prompt/interrupt + context snapshot
    Agents-->>UI: 6. SSE deltas + reconciled wait/message status
    Agents->>Core: 6. persist message/snapshot/execution/ask
    Core->>Store: 6. SQLite transaction
    CLI->>Core: 7. polv context/apply/attach/evidence/export
    Core->>Store: 7. same SQLite DB
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | No existing code; new domain follows PRD/design terms (`Board` is the top-level container; the prototype's "Projeto" is a Board kind/preset, not a new entity) |
| stored data | New SQLite DB at app data dir created by migration v1; no prior app data to backfill; import accepts `polv-workspace` v1 from the prototype and ignores legacy `theme` |
| readers | Global/board/phase views, Task Room, Search, Memory, Settings, Integrations and CLI read the new tables; covered by criteria 7–52 |
| shared code | none - nothing existing changes; `poc/` remains historical and untouched |

```mermaid
erDiagram
    WORKSPACE ||--o{ BOARD : contains
    BOARD ||--o{ PHASE : groups
    BOARD ||--o{ NODE : holds
    PHASE ||--o{ NODE : contains
    NODE ||--o{ EDGE : from
    NODE ||--o{ EDGE : to
    NODE ||--o{ NODE_REF : references
    TASK ||--o{ CRITERION : has
    TASK }o--o{ NODE : links_docs_chats
    SESSION ||--o{ SNAPSHOT : pins
    SESSION ||--o{ REMOTE_SESSION : maps
    REMOTE_SESSION ||--o{ EXECUTION : runs
    REMOTE_SESSION ||--o{ PENDING_ASK : surfaces
    KANBAN_COLUMN ||--o{ KANBAN_CARD : references
    LIST ||--o{ LIST_ITEM : has
    LIST_ITEM }o--o| NODE : links
    WORKSPACE ||--o{ PREFERENCE : stores
```

New: boards, phases, nodes (shared columns + `data_json` per type), edges, node references/links, task criteria, session snapshots/messages, remote session mappings by scope/context fingerprint, pending executions and asks, kanban columns/cards, list items, preferences, and FTS5 index. One-way constraints: SQLite `user_version` migration v1, node `type` discriminator values (`note`, `document`, `context`, `session`, `task`, `approval`, `artifact`, `kanban`, `list`), relation types (`context`, `reference`, `depends`, `produces`, `evaluates`, `related`), export `polv-workspace` v1 shape, remote-session isolation policy (door 6).

```mermaid
stateDiagram-v2
    [*] --> EmPlanejamento
    EmPlanejamento --> EmExecucao: iniciar task
    EmExecucao --> EmRevisao: enviar para revisão sem impedimento
    EmRevisao --> Concluida: aceite humano com critérios completos e sem impedimento
    EmPlanejamento --> EmPlanejamento: impedimento manual/automático bloqueia aceite
    EmExecucao --> EmExecucao: impedimento manual/automático bloqueia aceite
    EmRevisao --> EmRevisao: impedimento manual/automático bloqueia aceite
    state "Aprovação" as Aprovacao {
      [*] --> Pendente
      Pendente --> Aprovada: Aprovar (humano)
      Pendente --> Recusada: Pedir ajustes (humano)
    }
    state "Sessão OpenCode" as Sessao {
      [*] --> Ativa
      Ativa --> Respondendo: prompt enviado
      Respondendo --> AguardandoUsuario: permissão/form/pergunta pendente
      AguardandoUsuario --> Respondendo: humano responde (once/reject/answer)
      Respondendo --> Ativa: resposta concluída/reconciliada
      Respondendo --> Cancelada: Cancelar/interrupt
      Respondendo --> Erro: falha/offline
      Erro --> Respondendo: Tentar de novo
      Cancelada --> Respondendo: Tentar de novo
    }
```

## Surface

None - no HTTP/network route is exposed by Polv; the desktop UI uses in-process Tauri IPC and the local `polv` CLI is a process surface whose contract is in Landing and criteria 49.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| SQLite workspace schema + FTS5 (door 1) | `PRAGMA user_version=1; boards(id, workspace_id, kind, name, layout, data_json); nodes(id, board_id, phase_id, type, title, x, y, w, h, version, tokens, tags_json, data_json); edges(id, board_id, phase_id, from_node, to_node, type); nodes_fts(title, body, tags); remote_sessions(local_session_id, scope_key, context_fingerprint, remote_session_id, sandbox_dir, created_at); executions(local_message_id, remote_session_id, remote_message_id, status, updated_at); pending_asks(id, remote_session_id, kind, payload_json, status)` + `PRAGMA foreign_keys=ON` + WAL | Single JSON file or localStorage (no transactional writes, no FTS5 BM25, no concurrent CLI/app access) |
| Tauri IPC command/DTO contract (door 2) | `invoke('workspace_load') -> WorkspaceSnapshot`; mutations via named commands returning updated `WorkspaceSnapshot`; camelCase DTOs in TS, snake_case Rust with serde rename; errors `{ code, message }`; streaming via Tauri events `session:delta`, `session:status`, `system:state`, `session:ask` | Direct `tauri-plugin-sql` queries from React (bypasses tested domain/invariants and leaks database schema into views) |
| React Flow canvas contract + node/relation IDs (door 3) | React Flow node `{ id, type: note ou document ou context ou session ou task ou approval ou artifact ou kanban ou list, position, data, width, height, parentId? }` and custom edge `{ id, source, target, type: 'polvRelation', data: { relation: context ou reference ou depends ou produces ou evaluates ou related } }`; `NodeResizer` for containers | Absolute HTML/div canvas or custom graph engine (reimplements pan/zoom/selection/edges/accessibility); tldraw rejected for production license/watermark and freeform model |
| Export/import `polv-workspace` v1 (door 4) | `{ "format": "polv-workspace", "version": 1, "exportedAt": ISO-8601, "workspaceName": string, "boards": {...}, "nodes": [...], "edges": [...] }`; import requires `boards` object + `nodes` array and ignores `theme` | Raw SQLite dump (not portable/inspectable, version-bound, unsafe for agents/skills) |
| Local CLI `polv` command contract (door 5) | `polv context` (JSON task for `POLV_SESSION`), `polv apply` (JSON stdin, atomic), `polv attach <section> <file>` (≤16 MiB), `polv evidence`, `polv export`, `polv templates list` e `polv templates show`; DB via `POLV_DB` override or default app data dir; exit 0 success, 1 domain/validation, 2 usage; binary installed on PATH by the Linux package (`/usr/bin/polv` `.deb`, AppRun AppImage) | UI/HTTP-only surface (agents/skills have no stable local tool; POC CLI behavior would be lost); manual build/install outside package (fails after install) |
| OpenCode remote session isolation policy (door 6) | `POST /api/session { id: <stable-idempotency-id>, title, model, location: { directory: <app-data>/agent-sandboxes/<hash> }, permissions: [{action:'*',resource:'*',effect:'deny'},{action:'question',resource:'*',effect:'allow'}] }`; mapping key `hash(local_session_id, scope_task_or_standalone, sorted(active_context id:version))`; new remote session on key change, old removed best-effort; completion reconciled by `wait` + `GET /api/session/{id}/message` (SSE only live feedback); pending `permission`/`form` answered only by human | Prompt-only filtering on a shared OpenCode session (OpenCode retains transcript and tools can read/write outside context or the Polv SQLite); relying on volatile `/api/event` for persistence (lost replies on disconnect); model-specific trust assumptions |

- Nothing else in this change is hard to reverse.

## Criteria

### S1: Base executável, onboarding e primeiro board/nota (P1)

Abre o app instalável, conclui a primeira execução e cria o primeiro board/nota persistidos.

**Acceptance Criteria**

1. WHEN o app inicia sem onboarding concluído no banco local THEN o sistema SHALL mostrar o onboarding em `captures/onboarding-welcome.png` (`captures/onboarding-welcome.aria.yml`) com foco inicial em “Criar meu primeiro board”, ações “Carregar workspace de exemplo” e “Pular por agora” e a promessa local first visível.
2. WHEN a pessoa ativa “Criar meu primeiro board” THEN o sistema SHALL abrir o diálogo “Crie seu primeiro board” em `captures/onboarding-board-dialog.png` (`captures/onboarding-board-dialog.aria.yml`) com nome “Meu primeiro board”, opção Canvas livre marcada e foco no campo de nome com texto selecionado; IF o nome estiver vazio no envio THEN o sistema SHALL mostrar “Dê um nome ao board para continuar.” inline com `aria-invalid="true"` e preservar o valor digitado; WHEN o envio for válido THEN o sistema SHALL criar o board 1160×720 em `x:0, y:0` cor malva e mostrar o board vazio “Seu board está pronto”.
3. WHEN a pessoa cria o primeiro board com Kanban ou Lista de itens THEN o sistema SHALL criar o board já com o container do template selecionado (Kanban com 3 colunas; Lista com itens de exemplo) e anunciar o board criado em toast; WHEN a pessoa ativa “Criar primeira nota” no board vazio THEN o sistema SHALL criar uma Nota 240×180 no centro horizontal do board, selecionada e focada, com toast “Primeira nota criada. Arraste para organizar ou abra para editar.”, e `Enter` abre o foco.
4. WHEN a pessoa ativa “Pular por agora” THEN o sistema SHALL mostrar o workspace vazio com 0 boards, “Nova sessão” desabilitada com motivo acessível, prompt “Seu workspace está pronto” e “Carregar workspace de exemplo”; WHEN a pessoa ativa “Carregar workspace de exemplo” THEN o sistema SHALL semear os 3 boards, 24 nodes e 10 edges do design (`Workspace.html?demo=1`), mostrar o toast “Workspace de exemplo carregado.” e focar “Visão global”.
5. WHEN a pessoa edita o nome do workspace para vazio THEN o sistema SHALL restaurar “Workspace local”; nome não vazio (até 40 caracteres) SHALL persistir no SQLite e aparecer na rail/onboarding após reiniciar; o estado do workspace (boards, nodes, edges, versões, tags, preferências) SHALL persistir entre execuções; IF uma gravação falhar THEN a transação SHALL reverter e o estado anterior SHALL continuar carregando.
6. WHEN o onboarding ou workspace vazio é exibido em 390 px e 320 px de largura THEN o sistema SHALL mostrar o layout empilhado de `captures/onboarding-welcome-390.png` e `captures/onboarding-welcome-320.png`, com ações de largura total e sem rolagem horizontal da página (`scrollWidth <= innerWidth`).

### S2: Shell, rail, boards e canvas global (P1)

Navega entre boards, vê o workspace de exemplo no canvas global e alterna o rail.

**Acceptance Criteria**

7. WHEN o onboarding é concluído ou o exemplo é carregado THEN o sistema SHALL mostrar o shell de `captures/workspace-global.png` (`captures/workspace-global.aria.yml`) com rail ameixa (logo, Visão global, Buscar nodes, Memória de contextos, lista de boards, Novo board, Nova sessão, nome do workspace, Configurações), canvas global com os boards lado a lado, barra de filtros e rodapé de legenda/ferramentas/zoom.
8. WHEN a pessoa ativa “Recolher menu lateral” THEN o rail desktop SHALL recolher para trilho de 72 px com rótulos acessíveis e estado persistido; WHEN a viewport for ≤640 px THEN o rail SHALL virar drawer com botão de fechar/backdrop, fechando por Escape, backdrop ou navegação, sem overflow horizontal em 320 px.
9. WHEN a pessoa ativa “Checkout”, “Roadmap de integrações” ou “Organização” THEN o sistema SHALL mostrar as vistas de `captures/board-checkout.png` (`captures/board-checkout.aria.yml`), `captures/board-roadmap.png` (`captures/board-roadmap.aria.yml`) e `captures/board-organizacao.png` (`captures/board-organizacao.aria.yml`), com textos, hierarquia, nodes e arestas desenhados; “Visão global”/voltar SHALL retornar à visão global; duplo clique no título do board SHALL abri-lo.
10. WHEN uma vista de board é exibida em 390 px ou 320 px THEN o layout SHALL corresponder a `captures/board-checkout-390.png` e `captures/board-checkout-320.png`, sem rolagem horizontal da página, com barra de filtros e legenda/ferramentas alcançáveis por rolagem interna/quebra e nodes alcançáveis por pan/zoom.
11. The system SHALL renderizar os 9 tipos de node com silhuetas e tokens do DS (Nota, Documento, Contexto, Sessão de agente, Task, Aprovação, Artefato, Kanban, Lista), registro de tipo com rótulo/ícone/tamanho/capacidades, e as 6 relações (`contexto`, `referência`, `depende de`, `produz`, `avalia`, `relacionado`) com traço/tracejado/seta/rótulo próprios; a legenda SHALL filtrar relações por `aria-pressed` e preservar posições.
12. WHEN a pessoa abre “Novo board” THEN o sistema SHALL pedir nome e um dos 3 modelos (Canvas livre, Kanban, Lista de itens), validar nome vazio inline e criar um board independente com os nodes do modelo; WHEN pede excluir board THEN o diálogo SHALL nomear o board e a quantidade de nodes, e a confirmação SHALL remover board, nodes, edges, fases e relações externas, voltando à visão global.

### S3: Canvas interativo, nodes, relações e filtros (P1)

Move, cria, relaciona, filtra e persiste nodes no canvas.

**Acceptance Criteria**

13. WHEN a pessoa arrasta um node no board ou na visão global THEN o node SHALL acompanhar o ponteiro, confirmar a posição ao soltar e persistir após recarregar, respeitando os limites do board/fase; seleção múltipla com Shift/Ctrl SHALL mostrar a barra de seleção com contagem e ações “Nova sessão”, “Criar contexto”, “Relacionar” e “Limpar”.
14. WHEN a pessoa usa ferramentas/atalhos (V selecionar, H mão, +/− zoom, 0 reset, enquadrar; arrastar com mão/espaço) THEN o sistema SHALL alterar câmera/zoom ancorado no ponteiro/centro, exibir a porcentagem de zoom e estado `aria-pressed` das ferramentas, com posições relativas estáveis e limites de zoom do design.
15. WHEN a pessoa cria um node pelo menu “+” (Nota, Lista, Kanban) THEN o sistema SHALL posicioná-lo no centro da viewport com anti-colisão (margem 16 px, anéis de 32 px) dentro do board/fase, selecionado e persistido; “Nova sessão” pela rail/seleção/Memória SHALL abrir o wizard com os preenchimentos corretos (critérios 42–45).
16. WHEN a pessoa abre um node por clique no corpo, Enter ou botão expandir THEN Task SHALL abrir a Sala da task e os demais tipos SHALL abrir o diálogo de foco; Escape SHALL fechar o foco e devolver o foco ao node/canvas preservando a câmera; duplo clique SHALL ter o mesmo efeito.
17. WHEN com nodes selecionados a pessoa ativa “Criar contexto” THEN o sistema SHALL criar um node Contexto referenciando os nodes selecionados (sem cópia) posicionado próximo ao centro/seleção e selecionado; “Relacionar” SHALL criar a relação escolhida entre dois nodes, permitir trocar a direção e persistir; remover o node/referência SHALL manter os nodes referenciados.
18. WHEN filtros são aplicados (rápidos Precisa de você/Impedidos/Em andamento/Concluídos, tipo, tag, fase, board) THEN o sistema SHALL ocultar nodes/arestas que não satisfazem a interseção, atualizar contagens e preservar posições; “Limpar” SHALL restaurar exatamente o conjunto visível anterior; cada canvas SHALL ter filtro próprio, clicar em tag/estado no node SHALL aplicar o filtro correspondente e filtros recentes SHALL ficar disponíveis.
19. WHEN um node é editado (título/texto/tags/versão) THEN as dependências SHALL atualizar: versão incrementa, detecção de snapshot desatualizado (“fonte mudou”), estimativa de tokens e índice de busca; o sistema SHALL impor título ≤120 caracteres, tags ≤12 únicas (case-insensitive) de ≤24 caracteres, prévia com 3 tags + “+N” e lista completa em `title`/`aria-label`/foco.

### S4: Telas de foco, edição e containers Kanban/Lista (P1)

Abre cada tipo de node, edita Nota/Documento e opera Kanban/Lista sem duplicar entidades.

**Acceptance Criteria**

20. WHEN a pessoa abre o foco de Nota THEN o sistema SHALL mostrar `captures/focus-note.png` (`captures/focus-note.aria.yml`) com título editável (contador n/120, vazio bloqueia commit com erro inline e foco), texto Markdown editável, tags, tokens/versão/fonte; commit ao sair/alteração SHALL incrementar versão e persistir.
21. WHEN a pessoa abre o foco de Documento THEN o sistema SHALL mostrar `captures/focus-document.png` (`captures/focus-document.aria.yml`) com título, metadados, seções Markdown renderizadas (títulos/parágrafos), tags, tokens/versão; IF editado pela Sala Então título/corpo Markdown, excerpt/seções e versão SHALL ser atualizados.
22. WHEN a pessoa abre o foco de Contexto THEN o sistema SHALL mostrar `captures/focus-context.png` (`captures/focus-context.aria.yml`) com contagem de fontes, tokens estimados, texto explicativo, referências removíveis (com undo 7 s), tags e nota de estimativa; remover referência SHALL nunca excluir o node referenciado.
23. WHEN a pessoa abre o foco de Sessão THEN o sistema SHALL mostrar `captures/focus-session.png` (`captures/focus-session.aria.yml`) com log da conversa (`role="log"`, `tabindex="0"`), estado, tags, composer, coluna de contexto com fontes/tokens, caixa de snapshot e aviso de fonte alterada quando aplicável; comportamentos de agente seguem S9.
24. WHEN a pessoa abre o foco de Aprovação THEN o sistema SHALL mostrar `captures/focus-approval.png` (`captures/focus-approval.aria.yml`) com kicker/título/descrição/solicitante/tags e ações “Pedir ajustes”/“Aprovar”; acionar uma delas SHALL registrar a decisão (`approved`/`rejected`), substituir ações pela caixa de decisão registrada, incrementar versão e mostrar toast; nenhum caminho de agente SHALL alterar o estado de aprovação.
25. WHEN a pessoa abre o foco de Artefato THEN o sistema SHALL mostrar `captures/focus-artifact.png` (`captures/focus-artifact.aria.yml`) com prévia, título, fatos Arquivo/Contexto/Tags e botão “Abrir aprovação vinculada” quando houver relação `evaluates`; acionar o botão SHALL abrir a aprovação vinculada e oferecer “Voltar à Sala” quando aplicável.
26. WHEN a pessoa abre o foco de Kanban/Lista THEN o sistema SHALL mostrar `captures/focus-kanban.png` e `captures/focus-list.png` (`captures/focus-kanban.aria.yml`, `captures/focus-list.aria.yml`); Kanban SHALL permitir adicionar/renomear/remover colunas, adicionar/remover cards referenciando nodes existentes, abrir card, mover card com ←/→ e manter os nodes no board ao remover card/coluna; Lista SHALL permitir item de texto livre ou linkado, checkbox local que nunca muda estado da Task, abrir node linkado pelo título, remover item mantendo o node e contador “N de M itens”; títulos SHALL ser editáveis até 120 caracteres e tamanhos persistidos.
27. WHEN Kanban/Lista são usados no canvas THEN as mesmas ações de adicionar/remover/marcar/abrir SHALL funcionar, os containers SHALL ser redimensionáveis por alças com tamanho persistido, arrastar card entre colunas SHALL atualizar apenas referências e remoções reversíveis SHALL oferecer undo (critério 31).

### S5: Roadmap, fases e templates (P1)

Organiza entregáveis por fase e cria boards independentes a partir de templates.

**Acceptance Criteria**

28. WHEN o board “Roadmap de integrações” é aberto THEN o sistema SHALL mostrar as 3 fases ordenadas com nome/objetivo, progresso `aceitas/total`, contagem de impedimentos e lista compacta de entregáveis como em `captures/board-roadmap.png`; “Abrir canvas da fase” SHALL abrir o sub-canvas da fase com seus nodes/edges e “Adicionar entregável” SHALL criar uma Task naquela fase.
29. WHEN um entregável (Task) é arrastado entre fases THEN o sistema SHALL atualizar sua fase em uma transação, sem duplicar o node, recalculando progresso/impedimentos; Task sem fase SHALL ser permitida; instâncias criadas a partir de templates SHALL ser independentes e nunca alterar o template original.

### S6: Estados, confirmação/undo, formulários e acessibilidade base (P1)

Protege ações destrutivas, dá undo, mostra estados reais e garante formulários/acessibilidade básicos.

**Acceptance Criteria**

30. WHEN uma ação irreversível é pedida (excluir node, excluir board, resetar dados) THEN o sistema SHALL abrir o diálogo de confirmação de `captures/confirm-delete-node.png` (`captures/confirm-delete-node.aria.yml`) com título objeto+ação, consequência, aviso “Esta ação não pode ser desfeita.”, botão seguro nomeado (foco inicial) e ação destrutiva; Escape/backdrop/cancelar SHALL manter dados e restaurar foco; confirmar SHALL fechar, executar e anunciar o resultado; excluir node SHALL limpar relações/vínculos/referências e converter itens de Lista vinculados em texto livre.
31. WHEN uma remoção reversível ocorre (card/coluna Kanban, item de Lista, critério, item/referência de contexto, unlink de chat/documento) THEN o sistema SHALL executar imediatamente e mostrar o toast de undo de `captures/undo-toast.png` (`captures/undo-toast.aria.yml`) por 7000 ms com botão “Desfazer”, `role="status"`, sem roubar foco, um undo pendente por vez; acionar “Desfazer” SHALL restaurar o estado exato e anunciar “Ação desfeita.”; nova ação reversível SHALL substituir o undo anterior.
32. The system SHALL implementar os estados reais sem gatilhos de demonstração: skeleton inicial com `aria-busy="true"` e “Carregando workspace local…”, banner offline `role="status"` “Você está offline.” mantendo edição local e erro inline com retry para envio de agente, banner de erro de save local `role="alert"` “Não foi possível salvar a última alteração.” com foco em “Tentar de novo”, diálogo bloqueante com foco em retry, toast de 6500 ms um por vez `role="status"`, estados de busca carregando/vazio/erro e estados de streaming (S9); o botão e os gatilhos “Estados do sistema” do protótipo SHALL estar ausentes (AD-008).
33. The system SHALL implementar os estados de campo (padrão/hover/foco/preenchido/desabilitado/erro/enviando/sucesso), resumo de erros em formulário longo com foco e âncoras, editor de tags (Enter/vírgula adiciona, Backspace no vazio remove última, duplicata/limite inline, botão “Remover tag {x}”), título autoexpansível até 320 px antes de rolar e regiões de conteúdo extremo com rolagem interna focável/rotulada (50 itens de Lista, 22 cards × 3 colunas, 12 seções de documento, 52 mensagens) e quebra de palavras/URLs longas, sem overflow horizontal em 320 px.
34. The system SHALL atender à base de acessibilidade do DS: HTML semântico + papéis/nomes/estados WAI-ARIA via Radix, foco visível de 2 px com offset 2 px, operação completa por teclado sem armadilhas, diálogos/menus com trap e retorno de foco, alvos ≥24 px (44 px preferidos; 36 px em controles densos), landmarks/títulos coerentes/skip link, `prefers-reduced-motion` removendo animação não essencial, estado nunca só por cor, sem verde para sucesso, zoom 200% e reflow em 320 px.

### S7: Busca e Memória (P1)

Encontra nodes por texto/filtros e gerencia contextos/snapshots na página de Memória.

**Acceptance Criteria**

35. WHEN a pessoa pressiona Ctrl/Cmd+K, `/` no canvas ou ativa “Buscar nodes” THEN o sistema SHALL abrir a paleta de `captures/search-palette.png` (`captures/search-palette.aria.yml`) com foco no campo `combobox`, buscar no FTS5 em título/texto/tags/corpos sem diferenciar acento/maiúsculas, filtrar por tipo e board/fase em interseção, anunciar contagem, mostrar trecho com `<mark>` e indicador de snapshot, navegar com ↑/↓/Enter/Esc/Tab, guardar até 5 recentes e cobrir estados carregando/vazio/sem resultado/erro com “Tentar de novo” e “Limpar filtros”.
36. WHEN a pessoa abre a Memória pela rail THEN o sistema SHALL mostrar `captures/memory-page.png` (`captures/memory-page.aria.yml`), marcar a rail com `aria-current="page"`, ocultar canvas/barra de filtros, focar o `h1`, filtrar por texto/board/fase/“Só sessões com snapshot” sem perder foco, listar contextos com “Abrir contexto” e “Nova sessão com contexto” e sessões com “Snapshot ativo (N)”/“Sem snapshot” e “Abrir sessão”; estados vazios/filtrados/sem snapshot SHALL existir; “Nova sessão com contexto” SHALL abrir o wizard no passo 2 pré-preenchido e fechar a Memória ao criar; atualizações de dados SHALL reconstruir a lista, streaming em segundo plano SHALL não roubar foco.
37. WHEN nodes/boards/contextos mudam pelo app, CLI ou import THEN o índice FTS5 SHALL atualizar na mesma transação da mudança; após reset/import a busca SHALL retornar apenas dados atuais.

### S8: Sala da task (P1)

Abre a Task em duas colunas redimensionáveis com contexto, leitor/editor e conversas vinculadas.

**Acceptance Criteria**

38. WHEN a pessoa abre uma Task THEN o sistema SHALL mostrar a Sala em `captures/task-room.png` (`captures/task-room.aria.yml`) (e em larguras estreitas `captures/task-room-390.png` / `captures/task-room-320.png`) com cabeçalho (título, estado, Precisa de você, impedimento, Excluir, tela cheia, Fechar), corpo `Contexto | Conversas` com divisor de 11 px, divisão inicial 46/54, limites 30–70%, ajuste por ponteiro e setas do separador, rolagem independente por painel; em larguras estreitas SHALL alternar Contexto/Conversas por abas; Escape SHALL fechar, devolver foco à Task e preservar a câmera.
39. WHEN a Task é editada/transicionada THEN a Sala SHALL permitir editar título/resultado esperado/tags, iniciar `plan→run`, enviar `run→review` sem impedimento, aceitar somente em `review` com impedimento ausente e todos os critérios marcados (mostrando motivo quando bloqueado), resolver impedimento manualmente e registrar o aceite humano (`done`), incrementando versão e persistindo; critérios SHALL ser adicionados/marcados/removidos com versão e undo.
40. WHEN a pessoa abre um documento/nota pelo painel Contexto THEN o sistema SHALL mostrar o leitor de `captures/task-room-reader.png` (`captures/task-room-reader.aria.yml`) mantendo a coluna/aba de Conversas ativa; “Editar” SHALL abrir o editor, salvar SHALL atualizar título/corpo Markdown/excerpt/versão e recarregar o leitor, “Voltar ao Contexto” SHALL retornar; “+ Documento” SHALL criar um Documento no board/fase de origem da Task já vinculado e aberto para edição, e o picker SHALL vincular documento existente sem duplicar; desvincular SHALL manter o node no board e oferecer undo.
41. WHEN a pessoa gerencia conversas na Sala THEN abas SHALL mostrar chats vinculados com estado e sublinhado ativo, “+ Conversa” SHALL criar uma Sessão vinculada no board/fase de origem ou escolher existente, desvincular SHALL manter o node no board com undo; a bandeja “Contexto desta conversa” SHALL iniciar recolhida (`aria-expanded="false"`), expandir mostrando chips Da task/Da conversa, tokens, remover item (excludedContext) com undo, snapshot e aviso “N fontes mudaram” com “Enviar atualização ao agente”; o mesmo chat em duas Tasks SHALL receber somente o contexto da Task aberta; criar/editar/remover docs, chats e critérios SHALL refletir no canvas e na Sala.

### S9: Sessões com agente OpenCode real e wizard (P1)

Cria sessões pelo wizard, conecta ao OpenCode local e conversa com contexto explícito e snapshot.

**Acceptance Criteria**

42. WHEN “Nova sessão” é aberta pela rail, seleção ou Memória THEN o sistema SHALL mostrar o wizard de `captures/new-session-wizard.png` (`captures/new-session-wizard.aria.yml`) nos passos Destino → Contexto → Agente e nome, com foco gerenciado e Esc/cancelar devolvendo foco à origem; destino SHALL listar boards e fases do roadmap; contexto SHALL permitir adicionar nodes/expandir Contextos, remover chips, mostrar contagem/tokens e estado vazio; runtime SHALL listar modelos reais do OpenCode disponível e “não encontrado” para Claude Code/Codex sem adaptador; título ≤120 obrigatório com erro inline; criar SHALL persistir a Sessão no centro da viewport com anti-colisão, versão 1, snapshot inicial (mesmo vazio), tags `ia` + tag do primeiro contexto, abrir a sessão em foco e mostrar toast com a contagem de fontes.
43. WHEN o runtime é verificado THEN o adaptador Rust SHALL ler o registro/senha do serviço OpenCode local, autenticar com Basic `opencode:<password>` e chamar `/api/info`, `/api/model` e `/api/session`; serviço ausente/parado/versão inválida SHALL resultar em “não encontrado” com retry, e o retry SHALL reconsultar, atualizar disponibilidade e focar “Criar sessão”; nenhuma disponibilidade SHALL ser simulada; Configurações › Integrações SHALL usar a mesma fonte de verdade.
44. WHEN a pessoa envia mensagem numa Sessão (foco ou Sala) THEN o sistema SHALL salvar a mensagem do usuário e fixar snapshot das versões do contexto ativo, calcular o fingerprint `(sessão local, escopo Task/standalone, pares id:versão ativos)` e só reutilizar a sessão remota mapeada para o mesmo fingerprint/escopo (senão criar nova sessão OpenCode no sandbox com a policy do critério 45a), enviar `POST /api/session/{id}/prompt` com `id` idempotente e texto contendo somente os itens ativos (contexto da Task + próprio chat − excluídos; nunca outro board/Task/node não selecionado), mostrar status “OpenCode está respondendo…” e Cancelar; a conclusão SHALL ser reconciliada por `wait`/`/api/session/{id}/message` (45b) com SSE apenas como feedback ao vivo; Cancelar SHALL chamar `/api/session/{id}/interrupt` e reconciliar preservando a mensagem e mostrando “Resposta cancelada.” + “Tentar de novo”; falha SHALL mostrar erro inline `role="alert"` + retry preservando rascunho/estado; offline SHALL salvar a mensagem e mostrar erro inline/retry sem requisição; retry SHALL não duplicar sessão, mensagem ou execução e o histórico local SHALL persistir após recarregar.
45. WHEN a versão de um node do contexto ativo difere do snapshot do chat THEN o sistema SHALL mostrar “N fontes mudaram”, listar os títulos e oferecer “Enviar atualização ao agente”; acionar SHALL enviar ao OpenCode o contexto/versões atuais usando uma nova sessão remota para o novo fingerprint (a sessão remota anterior não é reutilizada e é removida best-effort), atualizar o snapshot e manter o histórico local visível com aviso “Contexto atualizado; nova sessão do agente iniciada”; uma Sessão fora da Sala SHALL usar somente o próprio contexto (escopo standalone); o mesmo chat aberto em outra Task SHALL ter escopo/fingerprint diferentes e nunca compartilhar sessão remota; testes SHALL provar que payload, histórico remoto e banco não contêm itens excluídos, versões antigas nem conteúdo de outra Task.
45a. The system SHALL criar toda sessão remota do OpenCode em diretório sandbox próprio (`<app-data>/agent-sandboxes/<hash>` fora do diretório do SQLite da Polv) e com `permissions` explícito `deny` para `*` (incluindo read/edit/shell/glob/grep/subagent/webfetch/websearch/external_directory) e `allow` apenas para `question`; o adaptador SHALL recusar sessão sem essa policy; testes com servidor OpenCode/mocks SHALL confirmar o corpo de criação e que nenhum recurso do workspace/SQLite é exposto ao agente, impedindo leitura/escrita fora do contexto e alteração direta de aprovações/tasks.
45b. The system SHALL reconciliar cada execução de agente por `POST /api/session/{id}/prompt` com `id` idempotente + `POST /api/experimental/session/{id}/wait` + `GET /api/session/{id}/message` (upsert pelo id da mensagem remota) e, em abertura/recarga/reconexão do app, reconciliar execuções pendentes/respondendo com o OpenCode; IF o SSE cair, a janela recarregar ou o serviço reconectar THEN a resposta final SHALL ser recuperada sem duplicar mensagem na UI nem deixar bolha parcial como histórico; Cancelar SHALL interromper e reconciliar; retry SHALL reutilizar a mensagem local sem criar segunda sessão/mensagem remota.
45c. WHEN o OpenCode tiver permissão ou formulário pendente (`permission.asked`/`form.created` ou listagem em `/api/session/{id}/permission` e `/form`) THEN o sistema SHALL mostrar um cartão de decisão humana no log da Sessão/Sala com ação, recursos/descrição e campos do formulário, estado “Aguardando sua resposta”/“Precisa de você”, e responder somente por ação humana via `/permission/{requestID}/reply` (`once` ou `reject`) ou `/form/{formID}/reply` (`{answer}`); a resposta SHALL atualizar o cartão, retomar o estado “Respondendo” e reconciliar; pedido expirado/404/409 SHALL remover o cartão e reconciliar sem aprovar automaticamente.
52. WHEN o build Linux x86-64 é executado THEN `tauri build` + build release de `polv-cli` SHALL gerar pacote instalável (`.deb`/AppImage) que instala o app e o executável `polv` no PATH (`/usr/bin/polv` no `.deb`; acessível no AppRun do AppImage), de modo que `polv --version` e `polv context` funcionam após a instalação; o binário do app SHALL abrir offline no onboarding, carregar fontes/assets e persistir no SQLite; a janela SHALL ter largura mínima 320 px; logs e export SHALL não conter segredos; CSP SHALL restringir conteúdo remoto e Markdown/agente SHALL ser renderizado sem HTML cru/execução de script.

### S10: Configurações, dados locais, uso real do OpenCode e CLI (P1)

Gerencia preferências, backup/reset, integrações/uso reais e a CLI compartilhada.

**Acceptance Criteria**

46. WHEN a pessoa abre Configurações pela engrenagem da rail THEN o sistema SHALL mostrar a página de `captures/settings-page.png` (`captures/settings-page.aria.yml`), marcar a rail com `aria-current="page"`, ocultar canvas/barra de filtros, exibir índice + folha única com Integrações, Idioma, Dados locais, Atalhos e Sobre; o índice SHALL acompanhar a rolagem com `aria-current="location"`, pular para a seção movendo foco ao `h2` (suave; imediato em reduced motion), “Voltar ao workspace” SHALL devolver foco; não SHALL existir controle de tema escuro; Sobre SHALL mostrar “Polv · Workspace espacial”, versão real do app `0.1.0` (AD-009), descrição local first e “Design System Polv v0.4 · tema claro único”; layout SHALL funcionar em ≥1180 px, 640–1179 px e 320 px sem overflow.
47. WHEN Integrações carrega ou “Verificar novamente” é acionado THEN o sistema SHALL consultar o OpenCode real em `GET /api/experimental/usage/limits` (workspace, `go.rolling/weekly/monthly` com percent/limited/resetsAt e `budgets` com limit/spent/resetsAt) e `GET /api/experimental/session/stats` no ciclo atual (tokens/custo), mostrar datas reais de ciclo/renovação, tokens usados, limites/percentuais/veredito/frase de consequência e marcador de ponto ideal calculado pela fração decorrida da janela mensal; `data: null` (sem login) SHALL mostrar explicação de indisponível; falha de API SHALL mostrar erro inline + retry; “Verificar novamente” SHALL reconsultar, anunciar em `role="status"` e mostrar toast; nenhum valor de `HARNESS_USAGE` fictício SHALL aparecer (AD-004).
48. WHEN a pessoa exporta dados THEN o sistema SHALL gerar `polv-workspace.json` com `{format:"polv-workspace", version:1, exportedAt, workspaceName, boards, nodes, edges}`; WHEN importa JSON válido com `boards` objeto + `nodes` array THEN SHALL substituir o workspace em uma transação, ignorar `theme` legado, mostrar toast e voltar à visão global; JSON inválido SHALL manter os dados e mostrar erro inline; resetar SHALL abrir confirmação, limpar dados/preferências locais e reabrir o onboarding; alterações feitas pela CLI SHALL aparecer no app na próxima leitura/foco.
49. WHEN a pessoa/agente executa a CLI local `polv` THEN `context`, `apply`, `attach`, `evidence`, `export` e `templates list|show` SHALL compartilhar `polv-core`/`polv-store` com o app, aceitar `POLV_DB` ou usar o banco padrão do app, validar seções/limites (ex.: anexo ≤16 MiB), aplicar lotes atomicamente (conflito retorna exit 1 e nada é gravado), retornar exit 2 para uso inválido e exit 0 no sucesso; o schema de contexto do POC SHALL ser preservado e o app/CLI SHALL ler o mesmo workspace.

### S11: Qualidade estática, documentação e entrega (P1)

Fecha com verificadores leves, regras de arquitetura, i18n preparada e pacote Linux.

**Acceptance Criteria**

50. The repository SHALL definir e passar os comandos de qualidade `cargo fmt --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `tsc --noEmit`, `biome check`, `vitest run`, `playwright test` (1440/390/320) e um script agregado único, sem erros.
51. The repository SHALL manter regras claras em `AGENTS.md` e `docs/architecture.md` (direção de dependências React → IPC Tauri → `polv-core` → `polv-store`/`polv-agents`; `polv-cli` sobre core/store; nenhuma regra de domínio em views/comandos Tauri; tokens do DS como única fonte de cor/espaço; convenções de pastas, testes, commits e comandos), e `PRD.md`/`DEV-PLAN.md` SHALL registrar a stack ativa Tauri/React (AD-001) e o status da decisão sobre Rune.
52. WHEN o build Linux x86-64 é executado THEN `tauri build` SHALL gerar pacote instalável (`.deb`/AppImage) cujo binário abre offline no onboarding, carrega fontes/assets e persiste no SQLite; a janela SHALL ter largura mínima 320 px; logs e export SHALL não conter segredos; CSP SHALL restringir conteúdo remoto e Markdown/agente SHALL ser renderizado sem HTML cru/execução de script.
53. The system SHALL manter todas as strings visíveis em um catálogo `pt-BR` tipado com chaves estáveis (sem string visível solta em componentes), exibindo pt-BR no MVP e permitindo adicionar outro idioma apenas com novo catálogo, sem mudar layout.

## Out of scope

| Excluded | Why |
| --- | --- |
| App mobile nativo, web público e sincronização multi-dispositivo/multi-team | AD-005: MVP é desktop local-first em Linux x86-64; banco/IDs deixam evolução futura |
| Tema escuro e seletor de tema | D-09 do design: tema claro único decidido em 19/12/2026 |
| Rune, Electrobun/Bun como runtime do produto | AD-001: stack escolhida é Tauri 2 + React/Rust; `poc/` fica histórico |
| Terminal, Browser, Repository, Factory, Integration SDK, editor de código próprio, CRM, workflow builder | Cortes do MVP no PRD v2.3 |
| Adaptadores reais para Claude Code e Codex | AD-003: somente OpenCode é integrado no MVP; os demais aparecem como não encontrados |
| Upload/geração real de artefatos binários e aprovação automática por agente | Fora do recorte do design v23; Artefato exibe prévia/metadados e aprovação é sempre humana |
| Gatilhos de demonstração “Estados do sistema” na UI | AD-008: removidos; estados reais permanecem |
| Biblioteca de templates com edição visual de schema e migração não aditiva | MVP cobre modelos iniciais e roadmap; schema aditivo via CLI fica para evolução posterior |
| Auditoria certificada WCAG ou teste em leitor de tela de todas as plataformas | Meta AA do DS verificada com axe/teclado/árvore acessível; certificação não é declarada |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Biblioteca de UI e estilo | Radix UI + CSS Modules + tokens/fontes do DS; sem Tailwind/shadcn | user delegated: “reuse libs, KISS... deixe regras claras de arquiteture e organização”; Radix dá comportamento acessível e o DS já tem CSS/tokens | y |
| Verificadores estáticos e testes | Biome (lint+format JS/TS), `tsc --noEmit` strict, `cargo fmt --check`, `cargo clippy -D warnings`, Vitest + Testing Library, Playwright + axe-core | user delegated: “coloque verificadores estaticos de código se não for pesado”; Biome é leve e evita ESLint/Prettier/stylelint | y |
| Editor de Nota/Documento | Markdown canônico em `text`/`body`, textarea estilizada + `react-markdown`/`remark-gfm` sem HTML cru; sem Tiptap | user delegated: “reuse libs, KISS”; o design v23 usa textarea/Markdown e não tem barra rich-text; Markdown é portável para contexto/export | y |
| Camada de estado e navegação | Zustand para estado de UI + IPC tipado; vista atual em estado (sem React Router) | user delegated: “KISS/reuse libs”; app desktop de janela única não precisa de URLs | y |
| i18n | Catálogo tipado `pt-BR` em `src/i18n`, sem troca de idioma no MVP | design exige pt-BR com i18n preparada; catálogo simples evita dependência pesada | y |
| Dados de exemplo | Só semeados ao acionar “Carregar workspace de exemplo”; nunca ao abrir o app | resposta Q5 e D-02 do design | y |
| Manifestação de conteúdo longo | Rolagem interna em regiões focáveis, sem truncar informação crítica | D-13 do design e checklist de overflow | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q0 Direção e diretrizes: "vamos seguir com a recomendação então, @tlc-spec-lean a partir do design lá no opendesign, nosso trabalho é transpor as funcionalidades da aplicação para código, seguindo as boas práticas para trabalhar com rust, tauri e react, reuse libs, KISS (keep it Simple, stupid), coloque verificadores estaticos de código se não for pesado, deixe regras claras de arquiteture e organização" - AD-001, AD-010, AD-011, AD-012, AD-013, AD-014, AD-015, Assumptions
- Q1 Canvas: "React Flow (@xyflow/react) (Recommended)" - AD-002, criteria 13, 14, 15, 16, 17
- Q2 Agente real: "OpenCode real no MVP (Recommended)" - AD-003, criteria 42, 43, 44, 45
- Q3 Uso do OpenCode: "tem que mostrar tudo ué, uma vez que tem integração com o opencode, dá para pegar esses valores, só olhar na doc do opencode" - AD-004, criterion 47, Differences from the source
- Q4 Plataforma: "Linux x86-64 primeiro (Recommended)" - AD-005, criterion 52
- Q5 Dados iniciais: "Onboarding vazio + exemplo sob demanda (Recommended)" - AD-006, criteria 1, 4
- Q6 CLI local: "Incluir CLI local no MVP (Recommended)" - AD-007, criterion 49
- Q7 Botão de demo: "Remover o gatilho" - AD-008, criterion 32, Differences from the source
- Q8 Versão no Sobre: "Versão real do app + DS v0.4 (Recommended)" - AD-009, criterion 46, Differences from the source

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| Botão e painel “Estados do sistema” na rail com 8 gatilhos de demonstração | Sem botão/painel de demonstração; somente estados reais (loading, offline, erro, streaming, toasts) | y - AD-008 |
| Painel de uso em Configurações com dados de exemplo (`5,40 mi de 8,00 mi`, ciclo 1–31 dez 2026, `HARNESS_USAGE` estático) | Painel com dados reais do OpenCode (`usage/limits` + `session/stats`): janelas rolling/weekly/monthly, budgets, tokens/custo do ciclo, datas reais, ponto ideal e estados indisponível/erro | y - AD-004 |
| Sobre exibe “v22” (versão do Workspace.html) | Sobre exibe a versão real do app `0.1.0` e “Design System Polv v0.4 · tema claro único” | y - AD-009 |

## Sources

- OpenDesign `Polv · Design do produto` (`c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3`) — `Workspace.html` v23 — binding - especificação visual e comportamental do Workspace (OpenDesign local `http://127.0.0.1:7456/projects/c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3/files/Workspace.html`, lido em 2026-12-19)
- OpenDesign `ds-liquen` v0.4 — `DESIGN.md`, `assets/tokens.*`, `colors_and_type.css`, `fonts/`, `ui_kits/workspace/` — binding - tokens, tipografia, componentes, regras de acessibilidade e fluxos (lidos em 2026-12-19)
- `PRD.md` v2.3 (deste repo) — binding - escopo, invariantes, templates, permissões, cortes e critérios de validação do MVP
- `DESIGN-PLAN.md` (deste repo) — binding - blocos #1–#8 concluídos e decisões D-01–D-14
- `poc/` (deste repo) — non-binding para UI, binding apenas para o schema do contexto/CLI experimental a preservar (PRD/CLI)
- ![onboarding-welcome](captures/onboarding-welcome.png) — binding - estado zero do onboarding em 1440 px (estrutura em `captures/onboarding-welcome.aria.yml`)
- ![onboarding-board-dialog](captures/onboarding-board-dialog.png) — binding - diálogo “Crie seu primeiro board” em 1440 px (`captures/onboarding-board-dialog.aria.yml`)
- ![onboarding-welcome-390](captures/onboarding-welcome-390.png) — binding - onboarding em 390 px (`captures/onboarding-welcome-390.aria.yml`)
- ![onboarding-welcome-320](captures/onboarding-welcome-320.png) — binding - onboarding em 320 px (`captures/onboarding-welcome-320.aria.yml`)
- ![workspace-global](captures/workspace-global.png) — binding - visão global com exemplo em 1440 px (`captures/workspace-global.aria.yml`)
- ![board-checkout](captures/board-checkout.png) — binding - board Checkout em 1440 px (`captures/board-checkout.aria.yml`)
- ![board-roadmap](captures/board-roadmap.png) — binding - board Roadmap de integrações em 1440 px (`captures/board-roadmap.aria.yml`)
- ![board-organizacao](captures/board-organizacao.png) — binding - board Organização (Kanban + Lista) em 1440 px (`captures/board-organizacao.aria.yml`)
- ![board-checkout-390](captures/board-checkout-390.png) — binding - board Checkout em 390 px (`captures/board-checkout-390.aria.yml`)
- ![board-checkout-320](captures/board-checkout-320.png) — binding - board Checkout em 320 px (`captures/board-checkout-320.aria.yml`)
- ![focus-note](captures/focus-note.png) — binding - foco de Nota (`captures/focus-note.aria.yml`)
- ![focus-document](captures/focus-document.png) — binding - foco de Documento (`captures/focus-document.aria.yml`)
- ![focus-context](captures/focus-context.png) — binding - foco de Contexto (`captures/focus-context.aria.yml`)
- ![focus-session](captures/focus-session.png) — binding - foco de Sessão de agente (`captures/focus-session.aria.yml`)
- ![focus-approval](captures/focus-approval.png) — binding - foco de Aprovação (`captures/focus-approval.aria.yml`)
- ![focus-artifact](captures/focus-artifact.png) — binding - foco de Artefato (`captures/focus-artifact.aria.yml`)
- ![focus-kanban](captures/focus-kanban.png) — binding - foco de Kanban (`captures/focus-kanban.aria.yml`)
- ![focus-list](captures/focus-list.png) — binding - foco de Lista (`captures/focus-list.aria.yml`)
- ![task-room](captures/task-room.png) — binding - Sala da task com Contexto e Conversas (`captures/task-room.aria.yml`)
- ![task-room-reader](captures/task-room-reader.png) — binding - leitor dentro da Sala (`captures/task-room-reader.aria.yml`)
- ![task-room-390](captures/task-room-390.png) — binding - Sala da task em 390 px (`captures/task-room-390.aria.yml`)
- ![task-room-320](captures/task-room-320.png) — binding - Sala da task em 320 px (`captures/task-room-320.aria.yml`)
- ![confirm-delete-node](captures/confirm-delete-node.png) — binding - diálogo de confirmação de exclusão de node (`captures/confirm-delete-node.aria.yml`)
- ![undo-toast](captures/undo-toast.png) — binding - toast de undo de 7 s (`captures/undo-toast.aria.yml`)
- ![search-palette](captures/search-palette.png) — binding - paleta de busca Ctrl/Cmd+K (`captures/search-palette.aria.yml`)
- ![memory-page](captures/memory-page.png) — binding - página Memória (`captures/memory-page.aria.yml`)
- ![new-session-wizard](captures/new-session-wizard.png) — binding - wizard de Nova sessão (`captures/new-session-wizard.aria.yml`)
- ![settings-page](captures/settings-page.png) — binding - página de Configurações (`captures/settings-page.aria.yml`)
