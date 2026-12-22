# Software Factory (OFS) — plano aprovado

**Status:** aprovado por rodadas de grilling em 2026-12-22 (usuário: “concordo com tudo, pode segui”).

## Problema

A Polv organiza contexto, tasks e sessões, mas ainda não oferece um módulo de Fábrica de
Software baseado na Open Factory Spec (OFS) da Warp: múltiplas linhas de produção,
execução real dos estágios, gates humanos, métricas e integração com os boards.

## Decisões fechadas no grilling

1. Feature fatiada em (1) modelagem/validação/visualização OFS, (2) execução local real via
   OpenCode, (3) métricas/scorers/benchmarks. Métricas só derivam de execuções reais.
2. Arquivos OFS v0.2.0 são a fonte de verdade; SQLite projeta registro e guarda execução/métricas.
3. Cada linha é uma Factory OFS v0.2.0 independente e válida; a Fábrica agrupa N linhas via
   `polv-factory.yaml` (`schemaVersion: 1`, `name`, `lines: [{id, name, path}]`). Pasta OFS
   avulsa também é aceita como fábrica de uma linha.
4. Área dedicada “Fábrica” no rail com grafo próprio (React Flow) + painel de linhas, execuções,
   gates e métricas. Na iteração seguinte o node `factory` virou instância prática (ver
   “Iteração 2 — Definição × Prática”).
5. Motor no Rust testável, porta de runtime plugável e primeiro adaptador real no OpenCode
   (`polv-agents`); execuções externas poderão ser importadas depois.
6. Modelo próprio de execução no SQLite: `factory_runs` → `factory_stage_runs` →
   `factory_attempts`, `factory_gates`, `factory_events` append-only, status
   `queued | running | waiting_gate | succeeded | failed | cancelled`.
7. Validar e armazenar o schema OFS v0.2.0 completo; o motor executa um subconjunto declarado
   e rejeita o resto com diagnóstico explícito (nunca ignora silenciosamente).
8. Pasta padrão `$XDG_DATA_HOME/polv/factories/<slug>/` ou vincular qualquer pasta existente;
   registro em `factories` no SQLite; projeção recarrega dos arquivos.
9. Node `factory` guarda `factoryId`; export `polv-workspace` v1 inalterado; import sem
   registro mostra “não vinculada” com ação de vincular pasta.
10. Fatia 1 inclui registro, criação por template OFS mínimo, validação, visualização e
    diagnósticos; edição estrutural fina pela UI fica para depois (editar YAML em arquivo).
11. Novo crate `crates/polv-factory` (parse YAML/frontmatter, schemas OFS embutidos + validador
    2020-12 subset, invariantes, cron, decisão estruturada); `polv-store` migra para
    `user_version=2`; runtime em `apps/desktop/src-tauri/src/factory_runtime.rs`.
12. Decisão de transição: contrato JSON validado (`{"next":"<estágio|end>","reason":"..."}`),
    até 2 retentativas e falha explícita.
13. Workers/estágios → sessões OpenCode: worker do escopo/foreman tem sessão própria; mesmo
    worker compartilha sessão entre estágios; estágio de outro worker usa sessão do worker.
    Concorrência: 1 execução ativa por linha (fila FIFO) e limite global configurável
    (`pref:factoryMaxConcurrentRuns`, default 1). Retry manual cria novo attempt; cancelar
    interrompe sessões.
14. Gatilhos locais: início manual pela UI (início do blueprint ou estágio específico) e
    `schedule` cron UTC (`@hourly`, etc. e `@every`). Webhook/providers externos são rejeitados
    com diagnóstico.
15. Gates humanos param o estágio e aparecem como cartão na área Fábrica; resposta fica no run
    e alimenta a decisão de transição. Não cria node Approval automaticamente.
16. Métricas definidas: fila, duração, espera em gate, sucesso/falha/cancelamento,
    attempts/retries, throughput por dia, tokens/custo somente se o OpenCode expuser por
    sessão (senão “indisponível”, sem estimativa), métricas por estágio e scorers/benchmarks
    quando executados.
17. AD-020 em `.specs/STATE.md` e atualização de PRD/arquitetura.

## Design no OpenDesign

- Fonte visual do módulo integrada ao **`Workspace.html`** do projeto `Polv · Design do produto`
  (`c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3`), salvo como versão 27 do arquivo (histórico preservado).
- A Fábrica é uma view navegável pelo rail do próprio Workspace (item “Fábrica”), com dados
  estáticos de exemplo, troca de linha de produção, abas Execuções/Métricas funcionais e resposta
  visual de gate; reaproveita shell, tokens, fontes, `.setSheet`, `.setSection`, `.badge` e `.btn`
  do próprio arquivo, sem arquivo de design separado nem CSS/JS duplicado.
- A versão 27 adiciona o board **“Operação”** com uma instância prática da Fábrica (~1040×440),
  Task vinculada e cenários (gate aberto, execução ativa, loop/retry), mantendo os três boards
  originais; o canvas da instância usa estações com trilho (colunas = estágios, cards = ordens),
  fita de percurso, forquilha `?`, barra de gate e modo bolso em 320 px/visão global.
- Verificado renderizado em 1440×900, 390×844 e 320×720 sem overflow horizontal, sem erros de
  console, com navegação entre canvas/memória/configurações/fábrica preservada.

## Subconjunto executável localmente (fatia 2)

- Factory sem `extends`, sem imports/shared components, sem `hooks`, `mcpServers`, `secrets`,
  `networkPolicy`, `cloudProviders`, `integrations`, `repositories` (checkout local), skills,
  runners declarativos.
- Blueprint inline no escopo raiz, estágios-folha (`worker` + `prompt`), transições
  incondicionais ou condicionais julgadas pelo worker do escopo, gates incondicionais.
- Escopos aninhados, estágios importados e gates com `when` são validados e marcados como
  não suportados localmente (bloqueiam a execução da linha).
- Worker válido local com `model` opcional no formato `provider/model`; corpo Markdown do
  worker é o prompt de sistema enviado na primeira mensagem da sessão do worker.
- Automations: somente `schedule`/`cron_fired`; `worker` alvo deve ser o foreman do blueprint.
- Scorers/benchmarks são validados e listados; execução automática permanece não suportada
  localmente com aviso não bloqueante (fatia futura).

## Critérios de aceite

- S1: criar fábrica gera pasta com manifesto + linha OFS v0.2.0 mínima válida e executável;
  registro aparece em `factory_list`/`factory_detail`; arquivos externos alterados atualizam a
  projeção; remover vínculo não apaga arquivos.
- S2: validação reporta erros de schema OFS (chaves desconhecidas, campos obrigatórios),
  invariantes cross-file (foreman único, estágios/transições/reachability, prompts, arquivos
  de benchmark) e limitações locais como bloqueios; erros não são mascarados.
- S3: área Fábrica renderiza lista de fábricas/linhas, diagnóstico, grafo do blueprint,
  workers, automations, scorers/benchmarks e estados vazios; acessível por teclado e layout
  responsivo até 320 px; textos no catálogo pt-BR.
- S4: node `factory` fixado em board abre a área Fábrica da fábrica vinculada; remover o nó
  não remove fábrica/execuções; export/import v1 preservado.
- S5: execução manual de linha válida roda estágios reais do OpenCode na ordem do blueprint,
  persiste eventos/estágios/attempts e conclui com sucesso; falha do OpenCode/estado inválido
  encerra o run com erro visível.
- S6: transições condicionais exigem JSON válido; resposta inválida gera até 2 retentativas e
  depois falha documentada; gates pausam em `waiting_gate` e retomam após resposta humana.
- S7: 1 execução ativa por linha e limite global respeitado; cancelamento interrompe sessões e
  marca status; retry manual de estágio falho cria novo attempt no mesmo `stage_run`.
- S8: `schedule` UTC cria execuções enfileiradas nos minutos/intervalos corretos; gatilhos
  externos e recursos não suportados são rejeitados/bloqueados com diagnóstico.
- S9: métricas derivadas dos dados reais por período/linha: contagens, taxas, tempos médios,
  attempts/retries, throughput diário e tabela por estágio; tokens/custo exibidos só quando
  disponíveis, caso contrário “indisponível”.

## Fora de escopo desta entrega

- Edição estrutural completa do OFS pela UI (formulários de estágios/workers).
- Execução de scorers/benchmarks, webhooks/assinaturas, triggers externos, runners
  docker/macOS/Windows, shared components, hooks, MCP, secrets e checkout de repos.
- Importação de runs de runtimes externos.


## Iteração 2 — Definição × Prática

**Status:** implementada em 2026-12-22 (design `Workspace.html` v27; backend/store v3; UI e e2e S11).

- **Definição OFS** é read-only: arquivos canônicos v0.2.0, escopo por linha, blueprint em
  canvas com ramos/loops/gates, inspetor de estágio, diagnósticos, workers/automações/
  scorers/benchmarks e métricas; mostra “usada por N instâncias”. A Definição não executa,
  não responde gate e não mantém lista operacional.
- **Fábrica em prática** é a instância: node-container `factory` no board com configuração
  própria (`factoryId`, `lineId`, `defaultPrompt`, `contextNodeIds`, `startStage`,
  `automations`). Múltiplas instâncias da mesma linha são permitidas. O node só mostra
  (Fila, colunas de estágio limitadas a ~3 cards com “+N na Sala”, contagem terminal
  Concluídas/Encerradas e hash da config); clicar/expandir abre a **Sala da Fábrica**
  (estação + inspetor, nova ordem, gate, cancelar/retry, ajustes da instância) ou a
  Definição da linha. Em 320 px/visão global o node vira resumo de bolso e a Sala é
  full-screen.
- **Ordem**: renomeada de execução para Ordem de produção; é um `factory_run` com ID
  estável. Retry, attempts, loops e visitas permanecem na mesma ordem; “execuções” fica
  restrito a auditoria/métricas. A ordem pode referenciar opcionalmente uma Task/node
  (N ordens por Task); a Task mostra backlink neutro (“Na fábrica · linha › estágio” +
  “Abrir ordem”). A Fábrica nunca altera estado, `needs`, critérios ou aceite da Task,
  concluir a ordem não conclui a Task e excluir a Task deixa tombstone na ordem.
- **Snapshot por ordem**: no início da ordem grava-se o snapshot efetivo/expandido do
  blueprint + `config_hash`. Ordens ativas não são afetadas por mudanças de arquivo;
  novas ordens usam a config atual. A UI mostra o hash atual da instância e sinaliza
  `config anterior` em ordens antigas. Definição inválida/removida bloqueia novas ordens
  com motivo visível.
- **Fidelidade OFS**: `transition_taken` persistido em toda transição (inclusive
  incondicional/start/entrada direta, com regra/motivo/decisionId), decisões com
  tentativas/resposta crua/erro/`rule_index`, escopos/visitas e gates ordenados. `RunPosition`
  é calculado no Rust (`queued` com motivo fila/linha/limite global, `stage_running`,
  `decision_pending`, `gate_open`, `finished`); a UI não interpreta `state_json`.
  “No estágio” só com execução ativa; entre `stage_succeeded` e decisão condicional fica
  forquilha aguardando decisão; gate aberto é barra após estágio; loop é nova visita;
  retry ≠ loop; falha de decisão aparece no fork.
- **Persistência (`polv-store`, `user_version=3`)**: colunas novas em `factory_runs`
  (config hash/snapshot, instância, board, Task, contexto) e `factory_stage_runs`
  (`scope_path`, `visit`, `entry_kind`), além de `factory_decisions`, `factory_transitions`
  e `factory_scopes`; leitura incremental de eventos (`list_factory_events_since` +
  comando `factory_events_since`). `delete_factory`/`reset_snapshot` limpam as tabelas.
- **Motor**: thread de fundo em Rust (`ensure_engine`/`engine_tick`) avança runs e
  schedules independentemente do polling da UI; `factory_reconcile` virou leitura pura
  e retorna `RunPosition`/transitions/decisions/scopes. Eventos SQLite com cursor
  incremental e push Tauri são desejáveis; polling adaptativo segue como fallback.
