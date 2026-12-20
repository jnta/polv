# Polv — Refinamento visual fiel ao OpenDesign

**Approved**: 2026-12-19 - user: "plano aprovado"

> Build this with **tlc-implement**. Every criterion becomes a check with a proof; nothing under
> the open questions is settled while building.

## Problem

O app desktop entrega os fluxos do Workspace MVP, mas a interface visível ainda está longe do
protótipo `Workspace.html` v23 e do Design System `ds-liquen` v0.4. A revisão do MVP registrou
diferenças de composição, escala tipográfica, espaçamento, superfícies, estados visuais e
estrutura em praticamente todas as telas: onboarding com ilustração sem moldura e ações fora do
empilhamento previsto; shell/canvas com boards dentro de painéis brancos, zoom e cards fora de
escala; roadmap sem filtro de fase aplicado, sem bloco de nota de fase e com entregáveis cortados;
diálogos de foco com dimensões, tipografia e organização diferentes; Sala da task com geometria,
abas móveis, cartões e rodapé divergentes; busca, memória, wizard, configurações, confirmação e
toast com medidas e acabamento diferentes das capturas.

Quem usa o app percebe uma implementação funcional, porém visualmente desconectada do design
aprovado; quem revisa precisa comparar tela a tela e ainda encontra deltas de layout mesmo quando
o comportamento está correto. O custo é retrabalho de acabamento, inconsistência entre telas e
perda de fidelidade ao Design System e às capturas que serviram de especificação.

Quando este refinamento existir, cada tela capturada será visualmente reconhecível como a captura
correspondente do OpenDesign em 1440×900, 390×844 e 320×720, mantendo os comportamentos,
contratos de dados e diferenças já aprovadas no plano do Workspace MVP.

## Shape

Reutiliza os componentes React 19, CSS Modules, tokens/fontes do DS e telas existentes; não há
nova biblioteca de UI, novo backend ou nova regra de domínio. As regras visuais que mudam o que a
pessoa vê (dimensões, tipografia, ordem, visibilidade, estados responsivos e rótulos acessíveis)
rodam em JSX/CSS Modules e são verificadas por Vitest quando puras e Playwright + axe na camada de
UI.

1. `apps/desktop/src` (exists) — seleciona a vista/estado existente e entrega o snapshot atual; nenhum contrato de IPC, store ou domínio muda.
2. `apps/desktop/src/styles` (exists) — tokens do DS, tipografia, cores, superfícies, raios, sombras e movimento usados por todas as telas.
3. `apps/desktop/src/features` (exists) — JSX e CSS Modules de onboarding, shell, canvas/boards, foco, containers, Sala, busca, memória, wizard e configurações; apenas composição visual e rótulos.
4. `apps/desktop/src/components` (exists) — primitivas compartilhadas (diálogos, cartões de pergunta, tags, ícones, pickers e avisos) ajustadas aos mesmos tokens e medidas das capturas.
5. `apps/desktop/tests/e2e` (exists) — Playwright + axe verificam composição, dimensões, foco, ausência de overflow e estados nas larguras 1440/390/320.
6. out: a tela renderiza conforme a captura correspondente e `bash scripts/check.sh` confirma que os fluxos existentes continuam passando, sem alterar dados persistidos.

```mermaid
flowchart LR
  SRC["apps/desktop/src (exists)"] --> STY["apps/desktop/src/styles (exists)"]
  STY --> FEAT["apps/desktop/src/features (exists)"]
  FEAT --> COMP["apps/desktop/src/components (exists)"]
  COMP --> TEST["apps/desktop/tests/e2e (exists)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nada - regras de negócio, IDs, estados e transições permanecem intactos |
| stored data | nada a migrar - o refinamento lê o mesmo snapshot e não cria nem altera tabelas, exports ou preferências |
| readers | onboarding, shell/canvas/boards, foco/containers, Sala da task, busca, memória, wizard, configurações, confirmação e toast passam a usar a composição das capturas; o comportamento já testado é preservado |
| shared code | `apps/desktop/src/styles` e CSS Modules/componentes compartilhados alteram tokens já existentes; sem nova dependência |

Data: none - refinamento visual não persiste nem lê novos dados; apenas apresenta o snapshot já carregado.

New: nothing - read only.

## Surface

None - nenhuma rota HTTP, contrato Tauri, comando CLI ou formato de arquivo é alterado; a mudança é interna às telas React/CSS já existentes.

## Landing

None - o refinamento não cria schema persistido, contrato externo, dependência ou padrão irreversível; alterações de JSX/CSS são reversíveis sob as decisões AD-001, AD-010, AD-011 e AD-016.

## Criteria

### S1: Fundação visual e consistência de tokens (P1)

As telas passam a compartilhar a mesma escala, superfícies e primitivas do DS antes dos ajustes por tela.

**Acceptance Criteria**

1. WHEN qualquer tela capturada é renderizada THEN o sistema SHALL usar exclusivamente tokens do DS (`--lq-*`) para cor, tipografia, raio, espaçamento, sombra e movimento definidos em `apps/desktop/src/styles`, sem hex ou tamanho solto novo fora dos tokens existentes.
2. WHEN a mesma primitiva aparece em telas diferentes (botão, campo, chip, tag, badge, diálogo, toast, card de node) THEN o sistema SHALL renderizar a mesma altura, padding, raio, fonte e estados de foco/hover/desabilitado em todas elas, conforme as capturas de referência.

### S2: Onboarding e primeiro board (P1)

A primeira execução corresponde ao onboarding v23 e ao diálogo de criação de board em desktop e nas larguras estreitas.

**Acceptance Criteria**

3. WHEN a pessoa abre o app sem onboarding concluído em 1440×900 THEN o sistema SHALL mostrar `captures/onboarding-welcome.png` (`captures/onboarding-welcome.aria.yml`): logo "polv" no topo esquerdo em 32,22, pill "Workspace local ✎" no topo direito, eyebrow "Seu workspace local", título serifado "Comece pelo seu objetivo." em duas linhas (~48 px), parágrafo em até três linhas (~390 px), ações primária "Criar meu primeiro board →" e secundária "Carregar workspace de exemplo" empilhadas em largura total, link sublinhado "Pular por agora", nota local-first com escudo, ilustração em moldura 436×360 com os três cards de exemplo, link "Ir para o canvas" e região `status` ao vivo; tudo SHALL caber em 900 px sem rolagem.
4. WHEN a pessoa ativa "Criar meu primeiro board" THEN o sistema SHALL abrir o diálogo `captures/onboarding-board-dialog.png` (`captures/onboarding-board-dialog.aria.yml`) com 576 px de largura, ~450 px de altura, ícone de nota em tile roxo no cabeçalho, título "Crie seu primeiro board", descrição, fechar X, campo "Nome do board" pré-preenchido "Meu primeiro board" selecionado e focado com anel roxo, dica, "Ponto de partida" em grade de três cards com ícone/rádio/título/descrição, e rodapé "Voltar"/"Criar board"; o botão primário SHALL renderizar sem ícone de check extra.
5. WHEN o onboarding é exibido em 390×844 ou 320×720 THEN o sistema SHALL mostrar `captures/onboarding-welcome-390.png` e `captures/onboarding-welcome-320.png`: logo e pill no topo, eyebrow, título e corpo com as quebras das capturas, ações de largura total com seta na primária, "Pular por agora" sublinhado, nota local-first e ilustração em moldura com os três cards empilhados; a página SHALL manter `scrollWidth <= innerWidth` e caber sem cortar a ação principal.

### S3: Shell, canvas global e boards (P1)

Rail, canvas global, boards Checkout/Roadmap/Organização e variantes móveis reproduzem a composição e a escala das capturas.

**Acceptance Criteria**

6. WHEN o workspace existe em 1440×900 THEN o sistema SHALL mostrar o shell de `captures/workspace-global.png` (`captures/workspace-global.aria.yml`): rail ameixa de 248 px com logo, itens de navegação, contador "BOARDS 3", botões acessíveis "Abrir board …", "Novo board" tracejado, "Nova sessão", workspace e engrenagem; sem botão "Estados do sistema"; barra de filtros com chips/contagens 3,3,12,2 e "24 nodes", "Limpar" apenas quando há filtro ativo; canvas creme com os três boards desenhados diretamente sobre o canvas sem painel branco ao redor; cabeçalhos/metas das capturas; ações dos boards no global apenas "Abrir board"; cards e conteúdo do roadmap, Kanban e Lista nas dimensões/tipografia das capturas; legenda/docks sem sobreposição; os três boards SHALL caber em 900 px com margem inferior.
7. WHEN a pessoa abre o board Checkout em 1440×900 THEN o sistema SHALL mostrar `captures/board-checkout.png` (`captures/board-checkout.aria.yml`): rail com Checkout ativo, filtros 2,1,4,1 e "10 nodes", "Limpar" ausente sem filtro, canvas creme com board flutuando sem painel branco, zoom 73%, cabeçalho "Projeto · Board 01" + título/descrição + "Excluir board" sem linha de meta extra, cards de Nota/Documento/Contexto/Sessão/Task/Aprovação/Artefato com tipografia, paddings, tags "+N", trechos e rodapés das capturas, e arestas/legendas das relações conforme o exemplo.
8. WHEN a pessoa abre o board "Roadmap de integrações" em 1440×900 THEN o sistema SHALL mostrar `captures/board-roadmap.png` (`captures/board-roadmap.aria.yml`): rail ativo, filtros 1,2,8,1 e "9 nodes", combobox "Todas as fases" presente, filtragem escondendo entregáveis não correspondentes, board flutuante sem painel branco, zoom 85%, kicker "Template · Roadmap · schema v1", ações apenas "Excluir board", três colunas de fase com ícone+rótulo, nome, objetivo, barra de progresso, "1 de 3 aceitas", pill de impedimento e entregáveis com pill de estado, título, tags e linha de impedimento; o bloco "Nota da fase" SHALL aparecer nas três fases; o rodapé SHALL ter "+ Entregável" à esquerda e "Abrir canvas →" à direita; as três fases SHALL caber com margem acima da legenda.
9. WHEN a pessoa abre o board "Organização" em 1440×900 THEN o sistema SHALL mostrar `captures/board-organizacao.png` (`captures/board-organizacao.aria.yml`): filtros 0,0,0,0 e "2 nodes", "Limpar" ausente, board flutuante, zoom 96%, kicker "Template · Board 03" com meta "2 nodes", Kanban com checkbox/tile de card, rótulo "TASK", título, impedimento e "+ Card" tracejado, Lista com barra de progresso "1 de 4 itens", linhas com checkbox/ícone/título tachado quando marcado/tipo abaixo e X, e rodapé com "Adicionar item..." + "+ Item" e "Vincular node" em linha própria.
10. WHEN o board Checkout é exibido em 390×844 ou 320×720 THEN o sistema SHALL mostrar `captures/board-checkout-390.png` e `captures/board-checkout-320.png`: topbar de 48 px com menu, logo e título; barra de filtros em uma linha horizontal rolável com chips recortados à direita e filtro de tag oculto em largura estreita; board e nodes legíveis diretamente sobre o canvas creme em duas colunas, com enquadramento inicial legível em vez de miniatura; legenda/docks acessíveis sem sobrepor o conteúdo; `scrollWidth <= innerWidth`.

### S4: Diálogos de foco e containers (P1)

Os oito focos (Nota, Documento, Contexto, Sessão, Aprovação, Artefato, Kanban, Lista) correspondem às capturas em dimensões, hierarquia, tipografia, ações e estados de edição.

**Acceptance Criteria**

11. WHEN a pessoa abre o foco de Nota a partir de um card THEN o sistema SHALL mostrar `captures/focus-note.png` (`captures/focus-note.aria.yml`) sobre o backdrop com a barra de seleção do canvas ocultada pelo overlay, card creme/marrom com dobra, título serifado editável com contador n/120, texto Markdown, tags com "+N", fonte e metadados nas posições/escala da captura.
12. WHEN a pessoa abre o foco de Documento THEN o sistema SHALL mostrar `captures/focus-document.png` (`captures/focus-document.aria.yml`) com título em serifada, "Documento v2", excerpt, metadados, seções e tags conforme a captura, preservando leitura/edição Markdown.
13. WHEN a pessoa abre o foco de Contexto THEN o sistema SHALL mostrar `captures/focus-context.png` (`captures/focus-context.aria.yml`) com contagem "2 fontes · ≈ 960 tokens", lista de referências com remover, texto explicativo, tags e rodapé de estimativa nas dimensões/tipografia da captura.
14. WHEN a pessoa abre o foco de Sessão THEN o sistema SHALL mostrar `captures/focus-session.png` (`captures/focus-session.aria.yml`) com bolhas/avatares, estados, composer, tags, coluna de contexto, caixa de snapshot e aviso de fonte alterada conforme a captura, mantendo `role="log"`, foco e ações existentes.
15. WHEN a pessoa abre o foco de Aprovação THEN o sistema SHALL mostrar `captures/focus-approval.png` (`captures/focus-approval.aria.yml`) em 544×360, com kicker "Aguardando decisão", selo, título, descrição, solicitante, tags, ações "Pedir ajustes"/"Aprovar", rodapé informativo e botão destrutivo com nome acessível "Excluir aprovação: <título>".
16. WHEN a pessoa abre o foco de Artefato THEN o sistema SHALL mostrar `captures/focus-artifact.png` (`captures/focus-artifact.aria.yml`) em 800×360: painel de prévia creme à esquerda, título/meta/contexto, tags como chips inline lado a lado (não empilhados em largura total), botão escuro de largura total "Abrir aprovação vinculada" e destrutivo "Excluir artefato: <título>".
17. WHEN a pessoa abre o foco de Kanban THEN o sistema SHALL mostrar `captures/focus-kanban.png` (`captures/focus-kanban.aria.yml`) em 960×450 com cabeçalho único (sem título duplicado), barra "1 de 4 itens", tags em chips inline, linhas de card com checkbox, ícone, título tachado quando concluído, tipo abaixo e X, formulário "Adicionar item..." + "+ Item" e "Vincular node" abaixo, preservando mover/abrir/remover/undo.
18. WHEN a pessoa abre o foco de Lista THEN o sistema SHALL mostrar `captures/focus-list.png` (`captures/focus-list.aria.yml`) com progresso, linhas no mesmo padrão da captura, formulário e "Vincular node" na composição esperada, preservando checkbox local, abertura de node vinculado, remoção e undo.

### S5: Sala da task (P1)

A Sala da task corresponde às capturas de desktop, leitor e larguras estreitas sem perder o comportamento de abas, separador e painéis.

**Acceptance Criteria**

19. WHEN a pessoa abre a Sala da task em 1440×900 THEN o sistema SHALL mostrar `captures/task-room.png` (`captures/task-room.aria.yml`) como diálogo de 1280×792 em x=80/y=56: cabeçalho com título, estado com ícone, impedimento, "Excluir task: <título>", tela cheia e fechar; painel "Contexto da task" com objetivo, documentos e critérios em linhas planas (sem cartões brancos extras), formulário de critério e razão/rodapé; painel "Conversas da task" com abas, ações de vínculo/adição, bolhas/avatares e compositor; bandeja de contexto recolhida com "2 fontes · ≈ 960 tokens" e "Expandir"; divisor na proporção e limites existentes.
20. WHEN a pessoa abre um documento/nota da Sala THEN o sistema SHALL mostrar `captures/task-room-reader.png` (`captures/task-room-reader.aria.yml`) com o documento em cartão branco interno com borda/padding, metadados, título, seções e tags; o retorno SHALL exibir "← Voltar ao Contexto" (critério 40 do plano aprovado); o painel de Conversas SHALL permanecer ativo.
21. WHEN a Sala é exibida em 390×844 THEN o sistema SHALL mostrar `captures/task-room-390.png`: corpo branco em tela cheia, cabeçalho compacto com título + pill "Excluir" contornada em roxo + fechar, estado com ícone em linha própria, barra de impedimento, abas sublinhadas com ícone/rótulo/contador, seções planas, rodapé com razão acima dos botões e sem overflow horizontal; o rodapé SHALL permanecer visível em 844 px.
22. WHEN a Sala é exibida em 320×720 THEN o sistema SHALL mostrar `captures/task-room-320.png` com quebras compactas do cabeçalho, abas sublinhadas com badges, formulário de critério empilhado, rodapé com botões/razão na ordem da captura e `scrollWidth <= innerWidth`.

### S6: Busca, Memória, Wizard, Configurações e feedback (P1)

As telas restantes e os componentes de confirmação/undo reproduzem as capturas, preservando dados reais e diferenças aprovadas.

**Acceptance Criteria**

23. WHEN a pessoa abre a paleta de busca THEN o sistema SHALL mostrar `captures/search-palette.png` (`captures/search-palette.aria.yml`) em 660×589 centrada em x=390/y=155, com cabeçalho, campo focado com anel roxo, filtros de tipo/board e contagem "24 nodes", linhas de resultado com ~88 px em cartão com borda, ícone pequeno sem tile, seleção lavanda, meta "Sessão de agente · Checkout · snapshot ativo" com espaço correto e dicas de teclado no rodapé.
24. WHEN a pessoa abre a Memória pela rail THEN o sistema SHALL mostrar `captures/memory-page.png` (`captures/memory-page.aria.yml`): rail com engrenagem/estado ativo e contador de boards, título "Memória" com anel de foco roxo de 2 px, subtítulo e estatísticas "1 contexto 2 sessões 1 com snapshot", barra de filtros de 48 px com input de ~32 px, seções "CONTEXTOS REUTILIZÁVEIS" e "SESSÕES E SNAPSHOTS" com linhas/ações das capturas; tudo SHALL caber em 900 px sem rolagem da página.
25. WHEN a pessoa abre o wizard de Nova sessão THEN o sistema SHALL mostrar `captures/new-session-wizard.png` (`captures/new-session-wizard.aria.yml`) com diálogo de 700 px em y=295, tile roxo de ícone, título/descrição/fechar, chips "1 Destino / 2 Contexto / 3 Agente e nome", select "Board ou fase de destino" com valor "Checkout" e anel de foco roxo, foco inicial no controle do passo 1, dica, ações "Cancelar"/"Continuar" e fundo do board atrás do overlay.
26. WHEN a pessoa abre Configurações THEN o sistema SHALL mostrar `captures/settings-page.png` (`captures/settings-page.aria.yml`): rail com engrenagem ativa, contador "BOARDS 3" e sem demo; aside e folha única na posição/largura da captura, Integrações com OpenCode/Claude Code/Codex e estados reais, painel de uso com dados reais do OpenCode (AD-004/critério 47) no acabamento compacto da captura (cabeçalho/ciclo/tokens/veredito/barra de 8 px com marcador de ponto ideal), "Verificação local"/"Verificar novamente", Idioma e Dados locais alcançáveis até "Exportar backup" em 900 px; Sobre abaixo do fold mantém versão real `0.1.0` e "Design System Polv v0.4 · tema claro único" (AD-009).
27. WHEN uma ação destrutiva abre confirmação THEN o sistema SHALL mostrar `captures/confirm-delete-node.png` (`captures/confirm-delete-node.aria.yml`) com layout compacto, ícone de alerta, título objeto+ação, consequência, aviso irreversível, botão seguro focado e ação destrutiva, mantendo Escape/backdrop/foco de retorno.
28. WHEN uma remoção reversível acontece THEN o sistema SHALL mostrar o toast de `captures/undo-toast.png` (`captures/undo-toast.aria.yml`) com borda/raio/ícone/botão "Desfazer" conforme a captura, duração de 7000 ms, sem roubar foco, mantendo `role="status"` e um undo pendente por vez.

### S7: Regressão visual, responsividade e acessibilidade (P1)

O refinamento fecha com a mesma rede de segurança do MVP e sem regressões de layout ou acessibilidade.

**Acceptance Criteria**

29. WHEN todas as capturas são avaliadas em 1440×900, 390×844 e 320×720 THEN o sistema SHALL manter `scrollWidth <= innerWidth` em todas as telas, sem sobreposição de docks/legendas/toasts sobre conteúdo obrigatório e com todos os controles alcançáveis por teclado.
30. WHEN axe executa nas telas de workspace, foco, Sala, Configurações e 320 px THEN o sistema SHALL permanecer com zero violações sérias ou críticas, com anéis de foco visíveis, rótulos acessíveis explícitos e `prefers-reduced-motion` respeitado.
31. WHEN `bash scripts/check.sh` é executado THEN todos os verificadores existentes SHALL passar (`cargo fmt --check`, `cargo clippy -D warnings`, testes Rust, `tsc --noEmit`, Biome, Vitest e Playwright + axe), mantendo os 48 cenários E2E e adicionando asserções de layout/estado para cada captura citada, sem alterar backend, CLI ou contratos de dados.

## Out of scope

| Excluded | Why |
| --- | --- |
| Alterar domínio, banco SQLite, IPC, CLI, integração OpenCode ou contratos export/import | O refinamento é visual e deve preservar os comportamentos já verificados no plano do Workspace MVP |
| Criar novas telas, fluxos ou funcionalidades ausentes no protótipo v23 | O escopo é paridade com as capturas e o DS v0.4 existentes |
| Editar arquivos no OpenDesign (`Workspace.html`, `ds-liquen`) | O OpenDesign é fonte de design somente leitura; a entrega é no app Polv |
| Copiar HTML/CSS/JS do protótipo ou adicionar dependência de UI/Tailwind | AD-001/AD-010: implementação React + CSS Modules sobre tokens do DS; nada de Rune ou nova lib |
| Tema escuro ou seletor de tema | Tema claro único já decidido (AD-010/DS v0.4) |
| Certificação WCAG ou teste com leitor de tela em todas as plataformas | Meta AA verificada por axe/teclado/árvore acessível; certificação externa não é declarada |
| Reintroduzir gatilhos de demonstração “Estados do sistema” | AD-008 mantém apenas estados reais |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Escopo de fidelidade | Paridade visual com as 28 capturas listadas em `captures/`, mantendo as diferenças já aprovadas (AD-004, AD-008, AD-009 e critérios 11/40 do plano do MVP) | O pedido é alinhar o front ao que foi especificado no OpenDesign; as diferenças de produto já tinham aprovação registrada | n |
| Fonte de verdade do design | Capturas em `captures/` + OpenDesign `Workspace.html` v23 e `ds-liquen` v0.4 em leitura | O plano do Workspace MVP já as declarou binding; o OpenDesign local está disponível em 7456/7457 | y |
| Camada de implementação | React + CSS Modules + tokens do DS, sem nova dependência de UI | AD-001/AD-010 continuam ativos e evitam reescrita de stack | y |
| Comportamento durante o refinamento | Nenhum fluxo, texto funcional, atalho, foco, leitura/escrita ou chamada de agente muda de contrato; apenas composição visual e rótulos acessíveis alinhados às capturas | O objetivo é fechar a distância visual sem regredir o MVP | y |
| Verificação | `scripts/check.sh` continua obrigatório; cada captura ganha asserção estrutural/visual em Playwright nas larguras de referência e axe sem violações novas | O repositório já usa Playwright + axe e Vitest para regras puras | y |

**Open questions:** none - all resolved or logged above.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| Botão e painel “Estados do sistema” na rail com gatilhos de demonstração | Sem botão/painel de demonstração; somente estados reais | y - AD-008 |
| Painel de uso em Configurações com valores estáticos de exemplo (`5,40 mi de 8,00 mi`, `HARNESS_USAGE`) e poucas linhas | Painel com dados reais do OpenCode (`usage/limits` + `session/stats`), janelas, budgets, tokens/custo e estados de indisponibilidade/erro | y - AD-004 e critério 47 do plano do MVP |
| Sobre exibe “v22” (versão do Workspace.html) | Sobre exibe a versão real do app `0.1.0` e “Design System Polv v0.4 · tema claro único” | y - AD-009 |
| Legenda do canvas com cinco relações (sem “relacionado”) | Legenda inclui a sexta relação “relacionado”, filtrável como as demais | y - AD-019 |
| Leitor da Sala mostra “← Contexto da task” | Leitor mostra “← Voltar ao Contexto” | y - AD-019 |
| Configurações exibe “Sobre”/versão do protótipo e painel compacto de exemplo | Versão real e painel de uso real mais alto, mantendo o restante da composição | y - AD-004 e AD-009 |

## Sources

- OpenDesign `Polv · Design do produto` (`c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3`) — `Workspace.html` v23 — binding - especificação visual e comportamental das telas do Workspace (lido em 2026-12-19; disponível em `http://127.0.0.1:7456/projects/c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3/files/Workspace.html`)
- OpenDesign `ds-liquen` v0.4 — `DESIGN.md`, `assets/tokens.*`, `colors_and_type.css`, `fonts/`, `ui_kits/workspace/` — binding - tokens, tipografia, componentes, acessibilidade e medidas do Design System Polv (lido em 2026-12-19)
- `.specs/features/workspace-mvp/plan.md` — binding - comportamentos, critérios 1–53, AD-001–AD-018 e diferenças aprovadas que este refinamento deve preservar
- `.specs/features/workspace-mvp/review.md` — binding - inventário das diferenças visuais observadas entre app e capturas, usado como lista de trabalho
- `DESIGN-PLAN.md` e `DEV-PLAN.md` — binding - histórico de decisões do protótipo e stack Tauri/React
- ![onboarding-welcome](captures/onboarding-welcome.png) — binding - onboarding em 1440 px (`captures/onboarding-welcome.aria.yml`)
- ![onboarding-board-dialog](captures/onboarding-board-dialog.png) — binding - diálogo "Crie seu primeiro board" (`captures/onboarding-board-dialog.aria.yml`)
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
- ![focus-session](captures/focus-session.png) — binding - foco de Sessão (`captures/focus-session.aria.yml`)
- ![focus-approval](captures/focus-approval.png) — binding - foco de Aprovação (`captures/focus-approval.aria.yml`)
- ![focus-artifact](captures/focus-artifact.png) — binding - foco de Artefato (`captures/focus-artifact.aria.yml`)
- ![focus-kanban](captures/focus-kanban.png) — binding - foco de Kanban (`captures/focus-kanban.aria.yml`)
- ![focus-list](captures/focus-list.png) — binding - foco de Lista (`captures/focus-list.aria.yml`)
- ![task-room](captures/task-room.png) — binding - Sala da task em 1440 px (`captures/task-room.aria.yml`)
- ![task-room-reader](captures/task-room-reader.png) — binding - leitor na Sala da task (`captures/task-room-reader.aria.yml`)
- ![task-room-390](captures/task-room-390.png) — binding - Sala da task em 390 px (`captures/task-room-390.aria.yml`)
- ![task-room-320](captures/task-room-320.png) — binding - Sala da task em 320 px (`captures/task-room-320.aria.yml`)
- ![confirm-delete-node](captures/confirm-delete-node.png) — binding - diálogo de confirmação de exclusão (`captures/confirm-delete-node.aria.yml`)
- ![undo-toast](captures/undo-toast.png) — binding - toast de undo de 7 s (`captures/undo-toast.aria.yml`)
- ![search-palette](captures/search-palette.png) — binding - paleta de busca (`captures/search-palette.aria.yml`)
- ![memory-page](captures/memory-page.png) — binding - página Memória (`captures/memory-page.aria.yml`)
- ![new-session-wizard](captures/new-session-wizard.png) — binding - wizard de Nova sessão (`captures/new-session-wizard.aria.yml`)
- ![settings-page](captures/settings-page.png) — binding - página de Configurações (`captures/settings-page.aria.yml`)
