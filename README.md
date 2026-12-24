# Polv

**Workspace espacial AI-native, local-first, para organizar contexto, inteligência e resultados.**

A Polv reúne notas, documentos, sessões de agentes, tarefas, aprovações, artefatos e
containers em um canvas espacial. O trabalho vive em um SQLite local, sem conta, sem nuvem e
sem servidor remoto. A **Fábrica** integrada permite definir, versionar e executar linhas de
produção baseadas em **OFS (Open Factory Spec)** com ordens, gates humanos e métricas reais.

> **Versão atual:** `0.2.0` (MVP desktop para **Linux x86-64**).

## Download e instalação

Baixe os pacotes da versão mais recente em
[github.com/jnta/polv/releases/latest](https://github.com/jnta/polv/releases/latest).

Cada release publica:

| Arquivo | Uso |
| --- | --- |
| `Polv_0.2.0_amd64.deb` | Instalação em distribuições Debian/Ubuntu e derivadas; instala também a CLI `polv` em `/usr/bin/polv` |
| `Polv_0.2.0_amd64.AppImage` | Execução direta em Linux x86-64 sem instalação; inclui o app e a CLI `polv` |
| `SHA256SUMS` | Checksums para conferir a integridade dos arquivos baixados |

### Requisitos

- **Linux x86-64** com sessão gráfica Wayland ou X11. Outros sistemas (macOS, Windows, ARM)
  ainda não fazem parte desta versão.
- **`.deb`:** o pacote declara as dependências `libwebkit2gtk-4.1-0` e `libgtk-3-0`; um
  gerenciador de pacotes compatível com Debian resolve o restante.
- **AppImage:** requer suporte a FUSE. Sem FUSE, execute com
  `./Polv_0.2.0_amd64.AppImage --appimage-extract-and-run`.
- **OpenCode local** é opcional para explorar o workspace, mas necessário para sessões de
  agente reais, recursos da Fábrica em execução e dados de uso em Configurações › Integrações.

### Instalar via `.deb`

```bash
sudo apt install ./Polv_0.2.0_amd64.deb
```

Depois, abra **Polv** pelo menu de aplicativos ou execute `polv-desktop` no terminal.

### Executar via AppImage

```bash
chmod +x Polv_0.2.0_amd64.AppImage
./Polv_0.2.0_amd64.AppImage
```

### Conferir integridade

```bash
sha256sum -c SHA256SUMS
```

## Primeiros passos

1. Ao abrir pela primeira vez, a Polv mostra o onboarding. Crie seu primeiro board ou use
   **Carregar workspace de exemplo** para explorar um workspace pronto.
2. Navegue pela **Visão global** para ver o que pede atenção e abrir boards. Use o rail para
   acessar **Fábrica**, **Memória de contextos**, **Busca** (`Ctrl/Cmd+K` ou `/`) e
   **Configurações**.
3. No canvas de um board, use o menu **+** para criar **Nota**, **Task**, **Lista**, **Kanban**,
   **Nova sessão** ou **Instanciar fábrica**. Atalhos: `V` seleciona, `H` alterna a mão de
   arrastar o canvas, `N` cria nota e `T` cria task.
4. Para conectar o OpenCode local, mantenha o serviço local do OpenCode disponível. A Polv o
   descobre pelo registro local (`~/.local/state/opencode/service.json`), por uma unidade
   systemd de usuário (`opencode.service`) ou pelas variáveis `POLV_OPENCODE_URL` e
   `POLV_OPENCODE_PASSWORD`. Confira o estado em **Configurações › Integrações**.
5. Abra **Configurações › Dados locais** para exportar/importar um backup JSON do workspace ou
   apagar os dados locais.

## O que vem na Polv

### Workspace espacial

- Boards em canvas infinito com zoom, pan, seleção múltipla, filtros por atenção/tipo/tag/fase
  e relações semânticas entre nodes. Todo board novo nasce como canvas livre e pode receber
  ícone e cor próprios, exibidos no rail, nos cards, na visão global e nas pendências.
- Nodes: **Nota**, **Documento**, **Contexto**, **Sessão**, **Task**, **Aprovação**,
  **Artefato**, **Kanban**, **Lista** e **Fábrica**.
- **Visão global** priorizada pelo que precisa de decisão.
- **Sala da Task** com contexto, conversas, prova de conclusão, critérios e aceite humano.
- **Memória** de contextos e sessões, **Busca** full-text (SQLite FTS5) e **Configurações**
  com uso real do OpenCode, atalhos e dados locais.

### Sessões com agentes

- Integração real com o **OpenCode local** via API v2.
- Contexto explícito por sessão: apenas os nodes selecionados/linkados são enviados, com
  snapshot de versões e fingerprint de escopo.
- Execução em sandbox de agente com política restritiva; permissões e formulários pendentes
  aparecem como cartões de decisão humana.
- No `0.2.0`, **OpenCode** é o adaptador real. **Claude Code** e **Codex** aparecem na lista de
  provedores como não encontrados até existir um adaptador.

### Fábrica (OFS)

- Definição **OFS v0.2.0**: blueprint em canvas, inspeção de estágios, workers, automações,
  recursos, diagnósticos e métricas.
- Leitura e edição dos arquivos OFS conhecidos direto no app, com allowlist de caminhos,
  escrita atômica, controle de versão SHA-256 e resolução explícita de conflitos.
- Instâncias práticas nos boards, com **Sala da Fábrica** para criar ordens, acompanhar fila e
  estágios, responder gates e cancelar/repetir execuções.
- Motor local no Rust com fila por linha, limite global de execuções, decisões condicionais e
  métricas derivadas apenas de execuções reais.
- Subconjunto executável local claramente declarado; recursos não suportados (hooks, MCP,
  secrets, webhooks, runners declarativos, escopos importados/aninhados etc.) são validados e
  exibidos como bloqueios explícitos.

### CLI `polv`

Os pacotes Linux incluem o binário `polv`, que compartilha o mesmo SQLite e o mesmo serviço
de aplicação do app (`polv-service`). Ela cobre o fluxo completo do workspace, tasks, sessões
de agente e Fábrica, com saída JSON estável e erros estruturados para agentes e skills.

```bash
polv --help
polv status
polv schema --pretty
polv workspace info
polv workspace search "idempotência" --type task
polv board create --name "Checkout" --color forest --icon flag
polv node create --board <id> --type task --title "Entregar" --goal "Resultado"
polv task criteria add <task> "Critério de aceite"
polv task criteria check <task> 1
polv task accept <task> --yes
polv session create --board <id> --title "Sessão" --task <task> --context <node>
polv session send <session> "Mensagem" --task <task> --wait
polv approval decide <approval> --decision approved --yes
polv artifact add --task <task> --title "Relatório" --file ./relatorio.pdf
polv factory list
polv factory files write <factory> factory.yaml --expected-version <sha> --file factory.yaml
polv factory run start <factory> --prompt "Executar" --wait
polv factory gate answer <gate> --answer "Aprovado" --yes
polv events --since 0
polv mcp       # servidor MCP (JSON-RPC stdio)
polv serve     # API HTTP local em 127.0.0.1:7457
```

Comandos principais: `workspace`, `board`, `node`, `edge`, `task`, `approval`, `artifact`,
`session`, `factory`, `context`, `events`, `watch`, `apply --ops` (lote JSON em ordem, com
`--dry-run` validado em cópia e `--idempotency-key`), `status`, `doctor` e `schema`. Os comandos legados do POC
(`context` com `POLV_SESSION` antigo, `apply` de seções, `attach`, `evidence`, `export`,
`templates`, `demo`) continuam aceitos por compatibilidade.

Variáveis e flags úteis:

- `POLV_DB` ou `--db <path>`: caminho alternativo para o banco SQLite.
- `POLV_ACTOR` ou `--actor <nome>`: ator registrado no log de eventos/auditoria.
- `POLV_SCOPE` ou `--scope <board-id>`: limita leitura/escrita ao board autorizado
  (`out_of_scope` fora dele).
- `POLV_READ_ONLY` ou `--read-only`: bloqueia qualquer escrita.
- `--yes`: confirma operações sensíveis/destrutivas (aceite de task, aprovação, gates,
  exclusões, reset/import).
- `--dry-run`: simula escritas; em `apply --ops` valida o lote em uma cópia temporária.
- `POLV_TASK` e `POLV_SESSION`: apontam para a task/sessão real do app no comando `context`.
- `polv mcp` e `polv serve` expõem as mesmas operações para agentes via MCP (stdio) e HTTP
  local (loopback; `--token` obrigatório fora do loopback).

## Dados e privacidade

- **Local-first:** o workspace fica em `~/.local/share/polv/polv.sqlite` (ou
  `$XDG_DATA_HOME/polv/polv.sqlite`).
- Fábricas criadas pelo app ficam em `~/.local/share/polv/factories/`; pastas externas podem
  ser vinculadas sem cópia.
- Sessões remotas do OpenCode usam diretórios sandbox próprios sob o diretório de dados do
  app.
- Nenhum dado é enviado para nuvem pela Polv. O único tráfego de rede é com o serviço local
  do OpenCode configurado na sua máquina.
- Use **Configurações › Dados locais** para exportar um backup JSON antes de atualizações ou
  mudanças de máquina.

## Desenvolvimento

### Pré-requisitos

- Rust estável (`rustup`, `cargo`) com suporte a edição 2021.
- Node.js 20+ e npm.
- Linux: dependências de build do Tauri 2 (Debian/Ubuntu):
  `build-essential curl wget file libssl-dev libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev patchelf`.
- Chromium em `/usr/bin/chromium` (ou defina `CHROMIUM_PATH`) para os testes E2E.

### Rodar em desenvolvimento

```bash
npm --prefix apps/desktop ci
npm --prefix apps/desktop run tauri -- dev
```

Para navegar apenas no frontend com o servidor de desenvolvimento local:

```bash
bash scripts/dev-server-e2e.sh   # dev-server em 127.0.0.1:4174 + OpenCode mock em 4199
npm --prefix apps/desktop run dev # Vite em 127.0.0.1:1420
```

### Testes e verificação

```bash
bash scripts/check.sh
```

O script roda `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`, typecheck,
Biome, Vitest e Playwright E2E (incluindo verificação de acessibilidade com axe).

### Gerar os pacotes

```bash
npm --prefix apps/desktop run tauri -- build
```

Os artefatos são gerados em `target/release/bundle/` (`deb/` e `appimage/`). O build também
compila a CLI `polv` em release e a inclui nos dois pacotes.

### Estrutura do repositório

```text
apps/desktop/            App Tauri 2 + React 19 + TypeScript/Vite
apps/desktop/src-tauri/  Adaptador Tauri, sessões OpenCode e runtime da Fábrica
crates/polv-core/        Domínio, validações, templates e export/import
crates/polv-store/       Persistência SQLite/FTS5 e migrações
crates/polv-agents/      Adaptador OpenCode local
crates/polv-factory/     OFS v0.2.0: parsing, validação, arquivos e plano de execução
crates/polv-service/     Aplicação compartilhada: dispatch, sessões e runtime da Fábrica
crates/polv-cli/         CLI `polv` (workspace, tasks, sessões, Fábrica, MCP e HTTP local)
docs/architecture.md     Arquitetura e contratos
.specs/                  Planos, decisões (ADRs) e estado do projeto
scripts/check.sh         Verificação completa local
```

## Documentação

- [`docs/architecture.md`](docs/architecture.md) — arquitetura, persistência, sessões, CLI e Fábrica.
- [`PRD.md`](PRD.md) — PRD do MVP e escopo do produto.
- [`.specs/STATE.md`](.specs/STATE.md) — decisões registradas (ADRs).
- [`AGENTS.md`](AGENTS.md) — convenções para contribuir com código e testes.
- [`RELEASING.md`](RELEASING.md) — checklist de publicação de versões.

## Status e limitações do MVP

- Alvo atual: **Linux x86-64**; macOS e Windows ainda não têm pacote nem verificação.
- Aplicativo local-first de uso individual; sem sincronização entre máquinas, colaboração em
  tempo real ou conta remota.
- Integração real apenas com **OpenCode local**; Claude Code e Codex são exibidos como não
  encontrados.
- A Fábrica executa um subconjunto declarado da OFS localmente; hooks, MCP, secrets, webhooks,
  imports e runners declarativos são rejeitados com diagnóstico.
- Os pacotes da primeira versão não têm assinatura de código nem atualização automática;
  baixe sempre da página oficial de releases e confira o `SHA256SUMS`.

## Contribuição

Contribuições são bem-vindas. Antes de abrir uma issue ou pull request:

1. Leia [`AGENTS.md`](AGENTS.md) e [`docs/architecture.md`](docs/architecture.md).
2. Rode `bash scripts/check.sh` e mantenha o padrão de commits do repositório.
3. Descreva o comportamento encontrado, o comportamento esperado e, se possível, inclua um
   teste de regressão.

## Licença

Distribuído sob a licença **MIT**. Consulte [`LICENSE`](LICENSE).
