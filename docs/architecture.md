# Arquitetura da Polv

## Visão geral

A Polv é um app desktop local-first em **Tauri 2** com UI **React 19 + TypeScript/Vite** e
núcleo em **Rust** (`polv-core`, `polv-store`, `polv-agents`, `polv-cli`). Não há servidor
remoto nem nuvem no MVP: o workspace, histórico, preferências e execuções vivem em um SQLite
local e em arquivos sob o diretório de dados do usuário.

```text
┌──────────────────────────── apps/desktop (React + CSS Modules + tokens DS) ───────────────────────────┐
│ Shell / Onboarding / Canvas (React Flow) / Foco / Sala / Memória / Busca / Wizard / Configurações    │
│ Zustand (store/workspace.ts)                                                                          │
└──────────────────────────────────────────────┬────────────────────────────────────────────────────────┘
                                               │ invoke<T>(command, args) — Tauri IPC ou /__ipc no dev
┌──────────────────────────────────────────────▼────────────────────────────────────────────────────────┐
│ apps/desktop/src-tauri — commands.rs (adaptador Tauri) + lib.rs::dispatch + session.rs                │
│ Validação de forma, orquestração de sessão remota (fingerprint, sandbox, reconcile), DTO/snapshot     │
└───────────────┬───────────────────────────────┬───────────────────────────────┬───────────────────────┘
                │                               │                               │
      ┌─────────▼─────────┐           ┌─────────▼─────────┐           ┌─────────▼─────────┐
      │ polv-core         │           │ polv-store        │           │ polv-agents       │
      │ domínio, Nodes,   │           │ SQLite + FTS5,    │◄──────────│ OpenCode local    │
      │ Boards, sessions, │           │ migrações, save   │           │ HTTP/Basic, usage │
      │ export/import,    │           │ transacional,     │           │ sandbox policy,   │
      │ templates, CLI    │           │ sessões/execuções │           │ prompts/asks      │
      │ section schema    │           │ e cli_*           │           └───────────────────┘
      └───────────────────┘           └─────────▲─────────┘
                                              │
                     ┌─────────────────┴─────────────────┐
                     │ polv-service                      │
                     │ dispatch de aplicação, sessões,   │
                     │ Fábrica, validação e comandos     │
                     └───────┬───────────────────┬───────┘
                             │                   │
                  ┌──────────▼────────┐  ┌───────▼──────────┐
                  │ polv-cli (polv)   │  │ MCP/HTTP (polv)  │
                  │ workspace/task/   │  │ mesmas operações │
                  │ session/factory   │  └──────────────────┘
                  └───────────────────┘
```

## Dependências

- `React (views/componentes)` → `store` → `invoke` (IPC tipado) → `Tauri dispatch`.
- `polv-desktop` → `polv-service` (que reúne `polv-core` + `polv-store` + `polv-agents` +
  `polv-factory`).
- `polv-cli` → `polv-service` (mesmo banco via `POLV_DB` ou padrão, mesmas operações do app).
- `polv-cli` também expõe MCP (JSON-RPC stdio) e HTTP local sobre o mesmo `dispatch_raw` e
  registro de auditoria.
- `polv-core` não conhece React/Tauri/SQLite; concentra invariantes, validações (título, tags,
  criação de node/board/sessão, export/import `polv-workspace` v1, templates, seções de
  contexto da CLI).
- `polv-store` é a única camada que abre SQLite. Escritas substituem o snapshot em transação
  (`boards`, `nodes`, `edges`, `nodes_fts`, `meta`) e mantêm tabelas de agentes/CLI.
- `polv-agents` é o adaptador de contrato do OpenCode local (não contém regra de UI).

## Persistência

- Arquivo padrão: `XDG_DATA_HOME/polv/polv.sqlite` (ou `$HOME/.local/share/polv/polv.sqlite`).
  `POLV_DB` sobrescreve tanto no app quanto na CLI.
- `PRAGMA user_version=4`, WAL, `foreign_keys=ON`, `busy_timeout`.
- Tabelas principais: `meta` (nome/onboarded/preferências), `boards`, `nodes`, `edges`,
  `nodes_fts` (FTS5 `unicode61 remove_diacritics 2`), `cli_tasks`, `cli_bindings`,
  `cli_sections`, `cli_evidence`, `agent_remote_sessions`, `agent_runs`,
  `agent_remote_messages`, `agent_pending_asks`, `audit_events` e `idempotency_keys`.
- `audit_events` registra mutações com ator, comando, alvo, status e detalhe; alimenta
  `polv events`/`polv watch` e a revisão do workspace. `idempotency_keys` guarda resultados
  de lotes `polv apply --ops --idempotency-key`.
- Export/import: `{format:"polv-workspace", version:1, exportedAt, workspaceName, boards,
  nodes, edges}`; import valida antes de substituir em transação e ignora `theme` legado.
  Reset limpa workspace, FTS, preferências, tabelas de agentes e reabre o onboarding.

## Sessões OpenCode

- Descoberta: `POLV_OPENCODE_URL`/`POLV_OPENCODE_PASSWORD` ou registro local
  `~/.local/state/opencode/service.json`; Basic auth `opencode:<password>`.
- Runtime real: `/api/info` + `/api/model`. Sem serviço, OpenCode aparece como não
  encontrado; Claude Code/Codex são fixos como não encontrado no MVP.
- Isolamento: cada sessão remota nasce em sandbox
  `<app-data>/agent-sandboxes/<hash>` (ou `POLV_AGENT_SANDBOX_ROOT`) com
  `permissions: [{action:"*",resource:"*",effect:"deny"}, {action:"question",resource:"*",effect:"allow"}]`.
  O adaptador recusa sessão sem location/policy esperados.
- Chave de reuso: fingerprint FNV-1a de `(sessão local, escopo task:<id>|standalone,
  pares id:versão dos itens ativos)`. Mudança de escopo/versão/exclusão cria nova sessão
  remota e remove a anterior best-effort. Contexto enviado contém apenas itens ativos
  (contexto da Task + próprio chat − excluídos; nunca outro board/Task).
- Execução: `POST /api/session/{id}/prompt` com `id` idempotente; conclusão reconciliada por
  `POST /api/experimental/session/{id}/wait` + `GET /api/session/{id}/message`, upsert por
  id remoto. `session_reconcile` roda na abertura/foco/reconexão e enquanto houver sessão
  respondendo. Cancelar chama `/interrupt` e preserva mensagem/estado; retry reutiliza a
  mesma mensagem local sem duplicar sessão/execução.
- Permissões/formulários pendentes são listados em `/permission` e `/form`, exibidos como
  cartões humanos (`AskCard`) e respondidos só por ação humana; 404/409 (expirado) remove o
  cartão e reconcilia sem aprovar.
- Uso real: `/api/experimental/usage/limits` + `/api/experimental/session/stats` alimentam
  Configurações › Integrações (janelas rolling/weekly/monthly, budgets, tokens/custo,
  datas reais, marcador de ponto ideal pela fração decorrida da janela mensal). `data:null`
  (sem login) mostra indisponibilidade; falha mostra erro inline com retry.

## CLI `polv`

- Binário `polv` (`crates/polv-cli`) instalado pelo pacote Linux junto ao app; compartilha
  `polv-service` com o adaptador Tauri, sem regra duplicada.
- Entrada: `POLV_DB`/`--db`, `POLV_ACTOR`/`--actor`, `POLV_SCOPE`/`--scope`,
  `POLV_READ_ONLY`/`--read-only`, `--yes`, `--dry-run`, `--pretty`.
- Comandos nativos: `status`, `doctor`, `schema`, `events`, `watch`, `workspace`
  (`info/export/import/reset/search/preference/revision`), `board`
  (`list/show/create/update/delete`), `node` (`list/show/create/update/delete/move`), `edge`,
  `task` (`show/update/criteria/impede/resolve-impediment/accept/link-doc/link-chat`),
  `approval` (`list/show/create/decide`), `artifact` (`list/show/add/link/unlink`), `session`
  (`list/show/create/context/set-context/add-context/remove-context/send/messages/cancel/retry/
  reconcile/queue/reply-permission/reply-form`), `factory` (`list/show/register/create/
  unregister/files/run/gate/metrics/events`), `context` real via `POLV_TASK`/`POLV_SESSION`,
  `apply --ops` (lote JSON em ordem, com dry-run validado em cópia e idempotência; para no primeiro erro), `mcp` (stdio) e
  `serve` (HTTP loopback com token opcional/obrigatório fora do loopback).
- Segurança operacional: `--read-only` bloqueia escritas; `--scope` limita leitura/escrita a
  um board (`out_of_scope`); comandos sensíveis exigem `--yes`; mutações registram ator e
  comando em `audit_events`; updates de node aceitam `--expected-version`
  (`version_conflict`); arquivos OFS usam `expectedVersion` SHA-256.
- Saída: JSON no stdout; erros estruturados `{error:{code,message,details?}}` no stderr;
  exit 0 sucesso, 1 domínio/validação/conflito/IO, 2 uso inválido (clap).
- Compatibilidade: comandos legados do POC (`context` sem entidade real, `apply` de seções,
  `attach`, `evidence`, `export`, `templates`, `demo`) permanecem ocultos na ajuda e operam
  sobre as tabelas `cli_*`; o schema legado de seções/evidências é preservado. O `context`
  prioriza a task/sessão real do app quando `POLV_TASK`/`POLV_SESSION` corresponde a um node.
- Alterações externas no SQLite aparecem no app na próxima leitura/foco
  (`window focus`/`visibilitychange` recarrega o snapshot); `polv events`/`watch` expõem o
  log de auditoria para agentes acompanharem mudanças.

## Frontend

- Sem router: vista atual em Zustand (`global`, board/fase, `memory`, `settings`).
- Filtros, busca, uso e parsing de documento são módulos TS puros com testes Vitest.
- Design System: tokens em `styles/tokens.css` (tema claro único); componentes usam CSS
  Modules e Radix UI quando há primitiva acessível. Ícones SVG próprios do DS.
- Acessibilidade: HTML semântico, foco gerenciado/retorno, `aria-current`, status ao vivo,
  contraste dos tokens, layouts responsivos 1440/390/320, `prefers-reduced-motion`.
- Markdown é renderizado com `react-markdown`/`remark-gfm` sem HTML cru.

## Fábrica (OFS)

- **Crate `polv-factory`**: lê árvores OFS v0.2.0 (`factory.yaml`, `workers/`,
  `automations/`, `runners/`, `webhooks/`, `scorers/`, `benchmarks/`, `imports/`,
  `settings/`), valida contra os JSON Schemas 2020-12 embutidos e invariantes
  cross-file (foreman único, estágios/transições/alcançabilidade, prompts, refs,
  tarefas de benchmark, nomes reservados), além de cron UTC e parsing da decisão
  estruturada. Não conhece Tauri/SQLite/React.
- **Fábrica em disco**: pasta com `polv-factory.yaml` (`schemaVersion: 1`, `name`,
  `lines: [{id, name, path}]`) e uma Factory OFS v0.2.0 por linha; pasta OFS avulsa
  é aceita como fábrica de uma linha. Arquivos são a fonte de verdade; SQLite guarda
  o registro (`factories`) e a projeção é recarregada a cada leitura.
- **Persistência (`polv-store`, `user_version=3`)**: `factories`, `factory_runs`
  (com snapshot/hash da config, instância, board, Task e contexto), `factory_stage_runs`
  (`scope_path`, `visit`, `entry_kind`), `factory_attempts`, `factory_gates`,
  `factory_events` (append-only, leitura incremental por cursor), `factory_sessions`,
  `factory_schedules`, `factory_decisions` (tentativas, resposta crua, erro e regra),
  `factory_transitions` (`transition_taken` com origem/destino, tipo, regra e motivo) e
  `factory_scopes` (escopos/visitas preparados para aninhamento).
- **Runtime (`apps/desktop/src-tauri/src/factory_runtime.rs`)**: orquestra ordens com
  OpenCode real (`polv-agents`): worker/estágio → sessão isolada em sandbox,
  mesmo worker compartilha sessão entre estágios, decisões condicionais exigem JSON
  `{"next": "<estágio|end>", "reason": "..."}` válido (até 2 retentativas), gates
  humanos pausam em `waiting_gate`, 1 ordem ativa por linha (fila FIFO) e limite
  global em `pref:factoryMaxConcurrentRuns` (default 1). Uma thread de fundo
  (`ensure_engine`/`engine_tick`) avança ordens e schedules sem depender do polling;
  `factory_reconcile` é leitura pura e devolve `RunPosition` normalizado no Rust
  (`queued` com motivo, `stage_running`, `decision_pending`, `gate_open`, `finished`),
  transições, decisões e escopos. O subconjunto executável local rejeita explicitamente
  hooks, shared components, escopos aninhados/importados, runners declarativos, repos,
  secrets, MCP, webhooks, triggers externos e gates com `when`; scorers/benchmarks são
  validados/listados mas não executados localmente.
- **UI**: a área “Fábrica” no rail é a **Definição OFS read-only** (lista/registro via
  `factory_list`/`factory_register`/`factory_create`/`factory_detail`/`factory_unregister`,
  blueprint em React Flow com ramos/loops/gates, inspetor de estágio, diagnósticos,
  workers/automações/scorers/benchmarks, métricas e “usada por N instâncias”), sem
  formulário de execução/gate/lista operacional. Nos boards, o node type `factory` é a
  **instância prática** de uma linha (config própria; múltiplas por linha; node-container
  resizable com Fila, estações/trilho, cards de Ordem, contagem terminal e hash da config);
  abrir/expandir abre a **Sala da Fábrica** (criar Ordem, gate, cancelar/retry, inspetor,
  ajustes da instância, link para a Definição). A Ordem usa snapshot/hash do blueprint,
  pode vincular uma Task (backlink neutro na Task, sem alterar estado/aceite) e em
  320 px/visão global o node vira resumo de bolso. O desenho vive no próprio
  `Workspace.html` do OpenDesign (`Polv · Design do produto`, versão 27, board “Operação”),
  com a mesma composição, tokens e primitivas do `ds-liquen`. `polv-workspace` v1 não muda.

## Qualidade e empacotamento

- `scripts/check.sh`: `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`,
  `tsc --noEmit`, Biome, Vitest, Playwright (1440/390/320 + axe).
- Empacotamento: `tauri build` gera `.deb` e AppImage incluindo o app e o binário `polv`
  (`/usr/bin/polv` no `.deb` e disponível no `PATH`/AppRun do AppImage), com CSP restritiva
  e janela mínima 320 px.
