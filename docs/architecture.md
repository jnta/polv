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
                                    ┌─────────┴─────────┐
                                    │ polv-cli (polv)   │
                                    │ context/apply/    │
                                    │ attach/evidence/  │
                                    │ export/templates  │
                                    └───────────────────┘
```

## Dependências

- `React (views/componentes)` → `store` → `invoke` (IPC tipado) → `Tauri dispatch`.
- `polv-desktop` → `polv-core` + `polv-store` + `polv-agents`.
- `polv-cli` → `polv-core` + `polv-store` (mesmo banco via `POLV_DB` ou padrão).
- `polv-core` não conhece React/Tauri/SQLite; concentra invariantes, validações (título, tags,
  criação de node/board/sessão, export/import `polv-workspace` v1, templates, seções de
  contexto da CLI).
- `polv-store` é a única camada que abre SQLite. Escritas substituem o snapshot em transação
  (`boards`, `nodes`, `edges`, `nodes_fts`, `meta`) e mantêm tabelas de agentes/CLI.
- `polv-agents` é o adaptador de contrato do OpenCode local (não contém regra de UI).

## Persistência

- Arquivo padrão: `XDG_DATA_HOME/polv/polv.sqlite` (ou `$HOME/.local/share/polv/polv.sqlite`).
  `POLV_DB` sobrescreve tanto no app quanto na CLI.
- `PRAGMA user_version=1`, WAL, `foreign_keys=ON`, `busy_timeout`.
- Tabelas principais: `meta` (nome/onboarded/preferências), `boards`, `nodes`, `edges`,
  `nodes_fts` (FTS5 `unicode61 remove_diacritics 2`), `cli_tasks`, `cli_bindings`,
  `cli_sections`, `cli_evidence`, `agent_remote_sessions`, `agent_runs`,
  `agent_remote_messages`, `agent_pending_asks`.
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

- Binário `polv` (`crates/polv-cli`) instalado pelo pacote Linux junto ao app.
- `POLV_DB` opcional (padrão: banco do app); `POLV_SESSION` identifica a tarefa vinculada.
- Comandos: `context`, `apply` (lote JSON no stdin, atômico, até 100 seções, conflito = exit 1
  sem gravar nada), `attach <seção> <arquivo>` (arquivo regular ≤16 MiB), `evidence`,
  `export` (tarefa + seções, sem anexos), `templates list|show` (catálogo de `polv-core`),
  `demo` (workspace de exemplo + tarefa vinculada em caminho novo).
- Exit codes: 0 sucesso; 1 erro de domínio/validação/conflito/IO; 2 uso inválido (clap).
- O schema de contexto preserva o POC (`task {id, project, title, goal}`, seções
  `{id,title,checks,note?}`, evidência binária com bytes/source). Alterações externas no
  SQLite aparecem no app na próxima leitura/foco (`window focus`/`visibilitychange` recarrega
  o snapshot).

## Frontend

- Sem router: vista atual em Zustand (`global`, board/fase, `memory`, `settings`).
- Filtros, busca, uso e parsing de documento são módulos TS puros com testes Vitest.
- Design System: tokens em `styles/tokens.css` (tema claro único); componentes usam CSS
  Modules e Radix UI quando há primitiva acessível. Ícones SVG próprios do DS.
- Acessibilidade: HTML semântico, foco gerenciado/retorno, `aria-current`, status ao vivo,
  contraste dos tokens, layouts responsivos 1440/390/320, `prefers-reduced-motion`.
- Markdown é renderizado com `react-markdown`/`remark-gfm` sem HTML cru.

## Qualidade e empacotamento

- `scripts/check.sh`: `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`,
  `tsc --noEmit`, Biome, Vitest, Playwright (1440/390/320 + axe).
- Empacotamento: `tauri build` gera `.deb` e AppImage incluindo o app e o binário `polv`
  (`/usr/bin/polv` no `.deb` e disponível no `PATH`/AppRun do AppImage), com CSP restritiva
  e janela mínima 320 px.
