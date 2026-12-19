# Polv — regras para agentes

Leia `docs/architecture.md` antes de mudar código. O plano vigente e as decisões
estão em `.specs/features/workspace-mvp/plan.md` e `.specs/STATE.md`.

## Comandos

- Verificação completa: `bash scripts/check.sh`.
- Rust: `export PATH="$HOME/.cargo/bin:$PATH"` e depois `cargo fmt --all -- --check`,
  `cargo clippy -j 2 --workspace --all-targets -- -D warnings`, `cargo test -j 2 --workspace`.
- Frontend: `npm --prefix apps/desktop run typecheck`, `npm --prefix apps/desktop run lint`,
  `npm --prefix apps/desktop run test`, `npm --prefix apps/desktop run test:e2e`.
- E2E usa `scripts/dev-server-e2e.sh` (mock OpenCode em `127.0.0.1:4199`, banco
  `/tmp/polv-e2e.sqlite`) e portas 1420/4174/4199 livres.

## Arquitetura em uma tela

`React (views/componentes/store) → IPC Tauri (commands.rs/lib.rs) → polv-core/session
→ polv-store (SQLite/FTS5) + polv-agents (OpenCode)`. `polv-cli` fica sobre
`polv-core`/`polv-store`, no mesmo SQLite do app. Não coloque regra de domínio em
views, componentes, CSS ou comandos Tauri; valide em `polv-core` ou no orquestrador
Rust testável. Detalhes em `docs/architecture.md`.

## Convenções

- Não use HTML cru em Markdown; não simule runtime, uso ou respostas de agente.
- Cores, espaçamento, raios e tipografia vêm dos tokens do DS (`apps/desktop/src/styles`).
- Textos visíveis ficam no catálogo `pt-BR` tipado (`apps/desktop/src/i18n/ptBR.ts`).
- Testes de comportamento ficam em `crates/*` (Rust), `apps/desktop/src/**/*.test.ts(x)`
  (Vitest) e `apps/desktop/tests/e2e/*.spec.ts` (Playwright + axe).
- Não deixe artefatos de build, `test-results/`, `playwright-report/` ou bancos
  temporários no commit.
- Commits pequenos por fatia, com prefixo convencional (`feat(desktop):`, `feat(cli):`,
  `docs:`, `test:`) e descrição em minúsculas; valide com
  `python3 /home/jnta/.config/opencode/skills/tlc-spec-lean/scripts/check_commit.py --message "<msg>" --root /home/jnta/Code/polv`.
