# Changelog

## 0.3.1 — 2026-12-26

### Exclusão e acessibilidade
- Exclusão de nodes não depende mais de um único ícone no cabeçalho.
- Barra de seleção do canvas ganhou **Excluir** para um ou vários nodes selecionados, com
  confirmação e feedback de contagem.
- Menu de contexto no node (clique direito) com **Abrir** e **Excluir**.
- Atalho **Delete/Backspace** no canvas, na Sala da Task e no Foco expandido, sempre com
  diálogo de confirmação.
- Ações **Excluir** rotuladas na Sala da Task e no Foco expandido (ícone em telas estreitas).
- Cards da visão global ganharam exclusão de board com confirmação.
- Atalho `Delete` documentado em Configurações › Atalhos.

## 0.3.0 — 2026-12-24

### Boards
- 12 novos ícones temáticos além dos 12 existentes (24 no total): PET (pata), Saúde, Comércio,
  Tecnologia, Produto, Negócios, Casa, Alimentação, Fitness, Educação, Conteúdo e
  Sustentabilidade.
- Nova opção **Sem ícone** na criação e edição: o board passa a exibir a primeira letra do nome
  em todos os lugares (rail, canvas, cards e pendências). Boards antigos sem ícone também usam
  a inicial.
- CLI aceita `--icon none` (ou vazio) para remover o ícone.

### CLI e agentes
- Novo crate `polv-service` compartilhado pelo app Tauri e pela CLI, sem duplicação de regra.
- CLI completa para o fluxo real: `workspace`, `board`, `node`, `edge`, `task`, `approval`,
  `artifact`, `session`, `factory`, `context` vinculado a `POLV_TASK`/`POLV_SESSION`,
  `events`, `watch`, `status`, `doctor` e `schema`.
- Sessões reais: criar, contextualizar, enviar, retomar, cancelar, reconciliar, responder
  permissões/formulários.
- Fábrica: registro, arquivos OFS versionados, execuções, gates, métricas e eventos.
- Operação segura para agentes: saída JSON estável e erros estruturados, `--db`, `--actor`,
  `--pretty`, `--scope`/`POLV_SCOPE`, `--read-only`, `--yes`, `--dry-run`,
  `--expected-version`, auditoria em `audit_events` (`user_version=4`) e lotes
  `apply --ops` com idempotência e validação prévia.
- Integrações para agentes: `polv mcp` (JSON-RPC via stdio) e `polv serve` (HTTP loopback com
  token opcional/obrigatório fora do loopback).
- Comandos legados do POC preservados como compatibilidade oculta.

## 0.2.0 — 2026-12-23

### Boards
- A criação de board não oferece mais ponto de partida/templates: todo board novo nasce como
  canvas livre, pronto para receber notas, contexto, sessões, tasks e containers.
- Boards agora têm identidade visual personalizável: 7 cores acessíveis e 12 ícones do Design
  System, com seleção no momento da criação e edição posterior pelo cabeçalho do board ou
  pelos cards da visão global.
- A identidade visual do board aparece no rail, no canvas, nos cards da visão global, na lista
  “Precisa de você” e na Sala da task. Boards antigos sem ícone continuam exibindo a inicial.
- Novo comando `workspace_update_board` para atualizar nome, cor e ícone; criação valida cor e
  ícone no núcleo Rust.

## 0.1.0 — 2026-12-23

Primeira versão pública do MVP desktop da Polv para Linux x86-64.

### Workspace
- Workspace espacial local-first com canvas (React Flow), visão global priorizada e boards
  com nodes de Nota, Documento, Contexto, Sessão, Task, Aprovação, Artefato, Kanban, Lista e
  Fábrica.
- Busca full-text, Memória de contextos e sessões, foco expandido por tipo de node, criação de
  contexto/relações, filtros, undo em toasts e persistência SQLite transacional.
- Sala da Task com dossiê de decisão, critérios de aceite, aprovação humana, documentos e
  conversas.

### Sessões e OpenCode
- Integração real com OpenCode local via API v2, com contexto explícito por sessão, sandbox
  restritivo, snapshot de versões e reconciliação por `wait`/`message`.
- Cartões humanos para permissões e formulários pendentes, cancelamento, retry idempotente e
  uso real em Configurações › Integrações.
- Wizard de Nova sessão centralizado em provedores (OpenCode, Claude Code e Codex), deixando a
  escolha de modelo para a configuração de cada provedor.

### Fábrica (OFS)
- Definição OFS v0.2.0 com blueprint em canvas, recursos, diagnósticos e métricas reais.
- Editor de arquivos OFS com allowlist, escrita atômica, controle de versão SHA-256, rascunhos
  em sessão e resolução de conflitos.
- Instâncias da Fábrica nos boards, Sala da Fábrica com ordens, fila, estágios, gates humanos,
  cancelamento/retry, ajustes e métricas por linha/período.

### UI, acessibilidade e performance
- Design System Polv v0.5, selects padronizados, seletor de período por calendário, motion
  consistente e layouts responsivos até 320 px.
- Comandos Tauri executados fora da thread principal, polling pausado com janela oculta e
  redução de custo de troca de telas.
- Cobertura de testes Rust, Vitest e Playwright E2E com axe.

### Pacotes e CLI
- Pacotes `.deb` e AppImage Linux x86-64 com o binário `polv` incluído.
- CLI local com comandos `context`, `apply`, `attach`, `evidence`, `export`, `templates` e
  `demo`.
