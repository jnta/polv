verified_sha: 40815abf42c2dee35040c240631879d5713ffb21
fix_pass_sha: 475723e65b5e021858795d7bb81b700ea453d0d0

# Review — Workspace v33 e Arquivos OFS reais (plan `.specs/features/workspace-v33/plan.md`)

Verdict: **FAIL — a maior parte da entrega está implementada e muitas telas estão muito próximas das capturas, mas há dois defeitos confirmados por probe e diferenças visuais/funcionais relevantes nas telas.** O núcleo de Arquivos OFS (allowlist, SHA-256, lock SQLite `BEGIN IMMEDIATE`, travessia `openat`/`renameat` com `O_NOFOLLOW`, escrita atômica, rascunho em sessão, conflito explícito, `factory_open_folder` com binário fixo) está presente e foi verificado no código e em requests reais. Porém: (1) salvar um `polv-factory.yaml` válido apontando para diretório de linha inexistente deixa a fábrica inutilizável por 404 em `detail`/`files_list`/`file_read`/`file_write`/`open_folder`, impedindo corrigir o próprio manifesto; (2) “Descartar” restaura o conteúdo antigo em memória, não o conteúdo atual do disco, e marca o editor como limpo mesmo após alteração externa; além disso o Blueprint renderiza o grafo em zoom mínimo ilegível, as linhas vinculadas do foco Lista quebram o grid, as colunas de estágio da Sala/node ficam em ordem alfabética e cortadas, e o mock do foco Artefato fica pequeno no herói.

Método e ambiente: app em execução no HEAD acima com **cópia descartável do banco** `/tmp/opencode-review/review.sqlite` (o `scripts/dev-server-e2e.sh` foi iniciado com `POLV_E2E_DB=/tmp/opencode-review/review.sqlite`; Vite em `127.0.0.1:1420`, dev-server em `4174`, mock OpenCode em `4199`) e fábricas de scratch em `/tmp/opencode-review/factories` (registrei uma fábrica real “Fábrica de Produto” com as duas linhas e arquivos das capturas, mais uma instância/task reais na board Operação e uma ordem real parada em gate). Nenhum dado do app real fora dessa cópia descartável foi alterado; o arquivo de scratch editado no probe 2 foi restaurado. Cada captura foi aberta no tamanho exato indicado, levada ao estado capturado, fotografada e teve a árvore de acessibilidade e estilos/geometria medidos em `/tmp/opencode-review/runtime`; os pares lado a lado estão em `/tmp/opencode-review/compare`. Probes ficaram em `/tmp/opencode-review`; `scripts/check.sh` não foi rodado (não gradeio testes). Os únicos arquivos do repositório alterados por mim: este `review.md` (o diff pré-existente em `plan.md` é o marcador “Review: sent at 40815ab” do harness).

## Findings

### Probe-confirmed problems

1. **Salvar manifesto com diretório de linha inexistente bloqueia toda a fábrica, inclusive a correção do manifesto (critérios 44, 47).**
   Probe: criei `/tmp/opencode-review/probe-missing` com `polv-factory.yaml` válido apontando para `lines/a` e `lines/a/factory.yaml`; `POST /__ipc/factory_register {"path":"/tmp/opencode-review/probe-missing"}` → `200` (id `factory-1a2a2f672f117`); `POST factory_file_read polv-factory.yaml` → `200`; `POST factory_file_write` trocando `path: lines/a` por `path: lines/missing` (YAML válido) → `200`, com diagnóstico `factory.yaml — diretório da linha não encontrado: /tmp/opencode-review/probe-missing/lines/missing`. Em seguida:
   `factory_detail` → `404 not_found "arquivo não encontrado: lines/missing"`;
   `factory_files_list` → `404 not_found`; `factory_file_read` do próprio `polv-factory.yaml` → `404 not_found`;
   `factory_file_write` tentando corrigir o manifesto → `404 not_found`;
   `factory_open_folder` (pasta raiz existe, é diretório real e não é symlink) → `404 not_found`.
   Causa: `validate_factory_root` chama `fs::canonicalize` de cada diretório de linha e retorna `NotFound`, e `factory.rs` usa `validate_factory_root` em `detail`, `files_list`, `file_read`, `file_write` e `open_folder`. O `inspect_factory` já devolve a projeção com diagnóstico, mas as APIs em volta a descartam; o usuário não consegue voltar a editar o arquivo que acabou de gravar. O probe foi limpo com `factory_unregister`.

2. **“Descartar” restaura o conteúdo antigo da sessão, não o conteúdo atual do disco (critério 42).**
   Probe em `/tmp/opencode-review/probe-discard.mjs` contra o app (fábrica de scratch, arquivo `lines/descoberta/factory.yaml`): abri Fábrica → Arquivos, o textarea igualava o disco; editei o disco externamente acrescentando `# EXTERNAL-EDIT`; digitei `# LOCAL-DRAFT` no editor (status `Alterações não salvas`); cliquei “Descartar alterações”. Resultado: status `Sem alterações`, `Salvar` e `Descartar` desabilitados, mas o textarea voltou ao conteúdo **antigo** (sem `EXTERNAL-EDIT`) e não ao disco atual. `discardFactoryFileDraft` apenas copia `baseContent` (conteúdo lido antes da alteração externa) e não relê o disco. O arquivo foi restaurado ao original ao fim do probe.

### Counted capture differences (além dos probes)

- **Blueprint 1440/390/320:** mapa de estágios é renderizado em zoom mínimo (`stage` buttons medidos em 51×27 px, `minZoom=0.2`) porque `buildFlow` incrementa o nível em cada iteração do ciclo `especificacao↔revisao`; as capturas mostram o grafo legível preenchendo o canvas. Além disso, as transições no inspetor mostram ids crus (`→ revisao`, `→ entrega`) em vez de “Revisão”/“Entrega”.
- **Foco Lista 1440:** linhas com node vinculado têm 4 filhos (checkbox, ícone, texto, remover) num grid de 3 colunas; resultado medido: grid `30px 742.8px 189.2px`, linha com 95 px de altura, texto empurrado para a direita na terceira coluna e botão remover quebrando para a linha de baixo à esquerda. A captura mostra texto à esquerda e remover à direita em ~52 px.
- **Board Operação e Sala da Fábrica 1440/390:** colunas de estágio ordenadas alfabeticamente (`Entrega, Especificação, Revisão, Triagem`) em vez da ordem do fluxo (`Triagem, Especificação, Revisão, Entrega`) da captura; na Sala 1440 a coluna “Encerradas” fica cortada atrás do inspetor (colunas de 158 px, corpo de 1374 px). O backlink da task no node mostra `especificacao · gate aberto` em vez de `Especificação · aguardando gate`.
- **Foco Artefato 1440:** o mock de prévia mede 189,7 px de largura dentro de um herói de 542,2 px (`.artifactBig` com `display:grid; place-items:center` encolhe a trilha para o conteúdo) em vez de preencher o herói como na captura.
- **Configurações 1440:** o selo/ícone “OC” e “Conectado” ficam centralizados verticalmente contra o cartão de uso inteiro (grid de 3 colunas com `align-items:center`), aparecendo abaixo/à direita do uso; a captura os alinha ao cabeçalho “OpenCode”.
- **Métricas 1440:** campos “De”/“Até” vazios (`mm/dd/yyyy`) em vez de datas preenchidas; tabela diária usa `2026-12-23` em vez de `23/12`; tabela por estágio mostra ids crus `especificacao`/`triagem` em vez de “Especificação”/“Triagem”.
- **Sala da Task 390:** botão “Expandir para tela cheia” presente/acessível na execução e ausente na captura; em 320 os nomes acessíveis dos botões são “Conversas 2”/“Editar” em vez de “2”/“Editar task”; em 1440/390/320 o item de artefato no Apoio mostra `Artefato · · PNG · 248 KB · v2` (separador duplicado). Em 390 o link “Adicionar critério” fica parcialmente encoberto pela barra fixa.
- **Diálogo do primeiro board 390:** ações “Criar board”/“Voltar” ficam empilhadas em largura total; a captura as mostra lado a lado.
- **Nova fábrica 1440:** campo nome vazio (sem valor “Nova fábrica” pré-preenchido) e botão “Criar fábrica” sem ícone de mais; a captura mostra nome preenchido e ícone.

### Approved differences (not counted)

- Capturas com fábricas demo (“Fábrica de Suporte”, ordens/métricas demo, “dados de exemplo”) foram reproduzidas com registros/ordens reais; a fábrica demo não é semeada (AD-024 / Differences from source / critério 55).
- Botão “Estados do sistema (demonstração)” omitido (AD-008); árvore OFS inclui `polv-factory.yaml` e os grupos extras (AD-021/Differences); item de menu mostra “Abrir pasta no gerenciador” (AD-023/Q8); “Sobre” mostra `0.1.0` e “Design System Polv v0.5” (AD-025); legenda mantém “relacionado” (AD-019); resumo de instância usa “Usada por 1 instância · Entrega do checkout” (critério 33); Recursos mostra seção real de Scorers (critério 49).
- Toasts “Workspace de exemplo carregado.” aparecem nas capturas porque o estado foi semeado via `workspace_load_example`; o estado de revisão foi restaurado por `workspace_import` e não mostra o toast — diferença de estado, não de tela.

## Capture inventory (one table per capture)

Legenda: `same` = bate com a captura dentro de tolerância de renderização; `differs` = a tela em execução mostra outra coisa, descrita na última coluna. `differs (approved …)` é notado e não contado.

#### captures/onboarding-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Fundo creme + grade de pontos; logo plum e pílula de nome no topo | same | — |
| Título serifado “Comece pelo seu próximo objetivo.” em duas linhas | same | — (heading é `h1` em vez de `h2` na árvore) |
| Parágrafo, botão primário “Criar meu primeiro board” com seta, secundário “Carregar workspace de exemplo” | same | — |
| Link sublinhado “Pular por agora”, nota local com escudo | same | — |
| Ilustração à direita com os três cartões (Nota, Contexto, Task) | same | — |
| Sem rolagem vertical em 900 px; skip link e status vivo | same | — |

#### captures/onboarding-320.png (320×720)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Topo logo + pílula; título/parágrafo quebrados | same | — |
| Ações empilhadas em largura total, ilustração oculta | same | — |
| Nota local, link “Pular por agora”, sem overflow horizontal | same | — |

#### captures/onboarding-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Layout empilhado, logo/pílula, título/parágrafo | same | — |
| Ações em largura total, ilustração oculta, nota local | same | — |
| Sem overflow horizontal | same | — |

#### captures/onboarding-board-dialog-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Overlay + diálogo central, título “Crie seu primeiro board”, descrição, X | same | — (X acessível como “Fechar”, captura “Voltar”) |
| Campo “Nome do board” pré-preenchido e selecionado “Meu primeiro board” | same | — |
| Três cartões de template com ícone, rádio, título e descrição | same | — (nome acessível do rádio omite a descrição) |
| Ações “Voltar” / “Criar board” no rodapé | same | — |

#### captures/onboarding-board-dialog-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Diálogo ocupa a largura sem overflow; campo e três cartões empilhados | same | — |
| Rodapé com “Voltar” e “Criar board” lado a lado | differs | Botões empilhados em largura total (“Criar board” em cima, “Voltar” embaixo) |

#### captures/board-checkout-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Chrome: rail 72 px recolhido, logo, nav, boards, Filtros flutuante, Relações, dock de ferramentas/zoom | same | — (sem botão demo Estados, approved AD-008) |
| Board Checkout direto no canvas, sem painel branco; kicker/título/descrição; excluir como ícone 36×36 | same | — |
| Cards de Nota, Documento, Contexto, duas Sessões, três Tasks, Aprovação, Artefato e arestas | same | — |
| Toast de exemplo central | differs (state only) | Ausente porque o workspace veio de `workspace_import` no review; o toast existe no fluxo real de carregar exemplo |

#### captures/board-checkout-320.png (320×720)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Botão flutuante “Abrir navegação”, board legível, filtros/relações/zoom compactos | same | — |
| Cards e conexões sem overflow horizontal | same | — |
| Toast de exemplo | differs (state only) | Ausente pelo estado de import |

#### captures/board-checkout-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Layout mobile com rail em overlay e board no canvas | same | — |
| Conteúdo dos cards, dock inferior, sem overflow | same | — |
| Toast de exemplo | differs (state only) | Ausente pelo estado de import |

#### captures/board-filters-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Painel “Filtros” aberto no topo, “10 nodes”, botão fechar | same | — |
| Chips “Tudo”, “Precisa de você 2”, “Impedidos 1”, “Em andamento 4”, “Concluídos 1” | same | — |
| Chips de tag (# checkout, # frete, # pesquisa, # entrevistas) e selects de tag/tipo | same | — |
| Canvas filtrado com os mesmos nodes e contagem | same | — |

#### captures/board-legend-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Botão “Relações” no canto inferior esquerdo, popover aberto | same | — |
| Seis toggles: contexto, referência, depende de, produz, avalia, relacionado | same | — (relacionado em segunda linha, approved AD-019) |
| Arestas do canvas visíveis com os mesmos tipos | same | — |

#### captures/board-operacao-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Board Operação, título/descrição, node Fábrica “Entrega do checkout” com linha, fábrica, hash, “Abrir Sala” | same | — (hash real `932ea46f`) |
| Colunas do node na ordem Fila, Triagem, Especificação, Revisão, Entrega, Encerradas | differs | Ordem alfabética Fila, Entrega, Especificação, Revisão, Triagem, Encerradas |
| Ordens/contadores demo (1 na fila, executando, 4 concluídas, 1 cancelada) | differs (approved AD-024) | Dados reais: 0 na fila, 1 ordem no gate, Concluídas 0, Canceladas 0 |
| Task “Checkout em duas etapas” com “Na fábrica · Linha de descoberta › Especificação · aguardando gate” | differs | Mostra `› especificacao · gate aberto` (id cru e texto diferente) |
| Posição da task/node no board e zoom | differs (state) | Posições semeadas no scratch diferem das capturas (node 680×400, task à direita); estrutura/controles iguais |

#### captures/board-organizacao-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Board Organização com Kanban “Fluxo de entregas” (3 colunas, 6 cards) e Lista “Checklist de revisão” (4 itens) | same | — |
| Cabeçalhos, contagens, botões remover, “Nova coluna”, “+ Card”, “+ Item”, “Vincular node” | same | — |
| Checkbox customizado, linha concluída e ícones de tipo | same | — |

#### captures/board-roadmap-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Três fases (Fundação, Integrações essenciais, Escala e confiabilidade) com metas e progresso | same | — |
| Entregáveis com estado, tags, impedimentos e notas de fase | same | — |
| “Relações” ausente; “Filtros” disponível; zoom/dock | same | — |

#### captures/factory-blueprint-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cabeçalho Fábrica, seletor de fábrica, ações, abas de linha e visualização | same | — |
| Resumo Foreman/OFS/“Válida”/“Executável localmente”, aviso, instância | same | — (mostra “OFS 0.2.0” sem “v”, approved minor; “Usada por 1 instância · Entrega do checkout” approved critério 33) |
| Mapa de estágios Início→Triagem→Especificação→Revisão/Entrega→Fim, gates/condicional/loop | differs | Grafo encolhido no zoom mínimo: botões de estágio medidos em 51×27 px, ilegível; causa é o nível incrementado a cada volta do ciclo no `buildFlow` |
| Inspetor “Especificação” com gate, prompt, worker, transições e botões | differs | Conteúdo igual, mas transições mostram `→ revisao`/`→ entrega` (ids crus) em vez de “Revisão”/“Entrega” |
| Rodapé do canvas com legenda e “Ver arquivo OFS” | same | — |

#### captures/factory-blueprint-320.png (320×720)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cabeçalho/abas mobile sem overflow horizontal | same | — |
| Mapa de estágios rolável com cards legíveis | differs | Grafo em zoom mínimo/ilegível (mesmo defeito do ciclo); botões minúsculos dentro da caixa |
| Inspetor abaixo do mapa | same | — (transições com ids crus) |

#### captures/factory-blueprint-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Layout mobile com abas e resumo | same | — |
| Mapa de estágios | differs | Grafo em zoom mínimo/ilegível (mesmo defeito) |
| Inspetor do estágio | same | — (transições com ids crus) |

#### captures/factory-files-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Barra de 48 px: voltar “Fábrica”, seletor `factory.yaml`, contexto fábrica/linha, status, Descartar/Salvar, “⋯” | same | — |
| Abas globais/rodapé ausentes; editor monoespaçado com gutter sincronizado | same | — |
| Conteúdo do `factory.yaml` | differs (data) | Conteúdo real do meu fixture usa `stage:` nas transições condicionais (sintaxe aceita pelo parser); a captura usa `to:`; layout do editor igual |

#### captures/factory-files-320.png (320×720)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Barra compacta com voltar, seletor, status, Salvar, “⋯” | same | — |
| Editor e gutter dominam a tela, sem overflow horizontal | same | — |

#### captures/factory-files-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Barra compacta e editor | same | — |
| Sem overflow horizontal | same | — |

#### captures/factory-files-dirty-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Status “Alterações não salvas” com ponto; Salvar/Descartar habilitados | same | — |
| Texto editado no editor | differs (probe action) | Meu probe digitou `# alteração local` no fim do arquivo; a captura inseriu no meio do prompt — mesma marcação de dirty, conteúdo de fixture diferente |

#### captures/factory-files-draft-return-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Rascunho e estado dirty preservados ao voltar ao Blueprint e reabrir Arquivos | same | — |
| Status/botões e conteúdo | same | — (mesma observação de posição da linha digitada no probe) |

#### captures/factory-files-help-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Diálogo “Como a edição funciona”, descrição, três parágrafos e “Entendi” | same | — |
| Fundo do editor escurecido | same | — |

#### captures/factory-files-more-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Menu “Mais ações do editor” aberto no canto superior direito | same | — |
| Itens “Abrir pasta no editor”, “Ver blueprint”, “Como a edição funciona” | differs (approved AD-023/Q8) | Primeiro item é “Abrir pasta no gerenciador”; os outros iguais |

#### captures/factory-files-tree-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Overlay/árvore “Arquivos da linha” com fechar, grupos e rodapé com caminho | same | — |
| `factory.yaml`, workers/, automations/, scorers/ com labels reais | same | — (ordem dos workers alfabética: coordenação, entrega, produto, revisão, triagem) |
| Entrada `polv-factory.yaml` no topo | differs (approved AD-021/Differences) | Presente na árvore real; a captura só mostra `factory.yaml` |
| Caminho do rodapé | differs (data) | Mostra `/tmp/opencode-review/factories/produto` (caminho real de scratch) |

#### captures/factory-menu-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Menu “Fábricas no workspace” aberto com item selecionado, nome, caminho e resumo | same | — |
| Duas fábricas (Produto e Suporte) | differs (approved AD-024) | Só a fábrica real registrada (“Fábrica de Produto”); “Fábrica de Suporte” demo não existe |
| Resumo “2 linhas · válida · 1 aviso · 1 instância” | differs (real data) | Inclui “1 aviso” real do scorer e caminho de scratch; a captura omitia aviso |
| Blueprint ao fundo | differs | Mesmo grafo minúsculo do Blueprint 1440 |

#### captures/factory-metrics-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Título/descrição, filtro de linha, “Atualizar métricas”, aviso de tokens/custo indisponível | same | — |
| Filtros “De”/“Até” preenchidos (01/12/2026–22/12/2026) | differs | Campos vazios com placeholder `mm/dd/yyyy` |
| Resumo Ordens 25 / Taxa 87% / Espera 2m40s / Retentativas 3 | differs (approved AD-024 real data) | Valores reais da única ordem em gate: Ordens 1, Taxa —, Espera —, Retentativas 0 |
| Tabela “Ordens por dia” com datas `22/12`, `21/12`, `20/12` | differs | Data real `2026-12-23` (formato ISO) e uma linha |
| Tabela por estágio com nomes “Triagem/Especificação/Entrega” | differs | Nomes crus `triagem`/`especificacao` (sem displayName) e só os estágios com execução real |

#### captures/factory-more-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Menu “Ações da fábrica” com “Nova fábrica”, “Abrir pasta”, campo “Execuções simultâneas (global)”, “Remover vínculo” | same | — |
| Item extra “Adicionar instância ao board” e separadores | differs (extra) | Presente; necessário para criar instâncias (critérios 33/36), ausente na captura |
| Texto de ajuda do campo e do remover vínculo | differs (copy) | “Limite global de execuções ativas; cada linha executa uma por vez.” e “Os arquivos da fábrica não são apagados; apenas o registro local e o histórico de execuções saem da Polv.” |
| Blueprint ao fundo | differs | Grafo minúsculo (mesmo defeito) |

#### captures/factory-new-dialog-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Diálogo “Nova fábrica”, descrição, campo, dica de pasta, Cancelar/Criar fábrica | same | — |
| Campo nome pré-preenchido “Nova fábrica” | differs | Campo vazio |
| Botão “Criar fábrica” com ícone de mais | differs | Sem ícone |
| Fundo do Blueprint | differs | Grafo minúsculo (mesmo defeito) |

#### captures/factory-open-dialog-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Diálogo “Abrir pasta”, descrição, campo com placeholder, dica de validação, Cancelar/Vincular pasta | same | — |
| Fundo do Blueprint | differs | Grafo minúsculo (mesmo defeito) |

#### captures/factory-resources-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Título “Recursos da linha”, descrição, Workers (5) com nome/papel/modelo/corpo | same | — (workers ordenados alfabeticamente, não na ordem da captura) |
| Automações (1) “Revisão diária · agenda 0 9 * * 1-5 · estágio: triagem” e aviso do scorer | same | — (label “Revisão diária” com maiúscula do displayName real) |
| Seção “Scorers” com `codigo` e descrição | differs (approved critério 49) | Presente com conteúdo real; a captura não a exibia |

#### captures/factory-room-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cabeçalho título/linha/fábrica/hash/ativas, “Nova ordem”, fechar; abas Estações/Ajustes | same | — (1 ativa vs 3 da captura, dados reais) |
| Board com Fila e colunas de estágio, cards e inspetor de ordem com gate | differs | Colunas em ordem alfabética (Entrega, Especificação, Revisão, Triagem); “Encerradas” cortada à direita atrás do inspetor |
| Ordem demo “Cadastro em duas etapas” com 2 visitas e 3 ativas | differs (approved AD-024) | Ordem real “Checkout em duas etapas” em gate, 1 visita, 1 ativa |
| Formulário “Sua resposta”, botão “Responder gate” | same | Botão desabilitado até preencher (captura mostra habilitado sem texto; critério/e2e exigem desabilitado) |
| “Cancelar ordem” e “Detalhes da ordem” colapsado | same | — |

#### captures/factory-room-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Sala full-width, abas, board empilhado/rolável, inspetor abaixo | same | — |
| Ordem/colunas reais | differs | Mesma ordem alfabética de estágios e dados reais de 1 ordem; sem overflow horizontal |
| Botão “Responder gate” desabilitado sem resposta | same | — |

#### captures/factory-room-config-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Aba “Ajustes da instância”, resumo da instância, nome, linha, prompt, contexto, automações, Salvar ajustes | same | — |
| Prompt padrão preenchido e 3 checkboxes de contexto do board | differs (data) | Prompt vazio e “Nenhum node de contexto disponível neste board.” porque a board Operação real só tem factory+task; a captura vinha com contexto semeado |
| Automação “Revisão diária · agenda 0 9 * * 1-5” marcada | same | — (capitalização do displayName real) |

#### captures/focus-approval-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Diálogo “Aprovação · Checkout”, kicker “Aguardando decisão”, título/descrição/solicitante/tokens | same | — |
| Botões “Pedir ajustes” e “Aprovar”, nota de decisão humana, excluir com nome acessível | same | — |

#### captures/focus-artifact-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Diálogo “Artefato · Checkout”, título, fatos (arquivo/contexto/tags), botão lavanda “Abrir aprovação vinculada” | same | — |
| Herói de prévia grande à esquerda com cartão “Resumo do pedido” | differs | Cartão mock mede 189,7 px de largura centralizado num herói de 542,2 px; a captura mostra o mock preenchendo o herói |
| Excluir e fechar no cabeçalho | same | — |

#### captures/focus-context-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Título, métricas “2 fontes” e “≈ 960 tokens”, help text | same | — |
| Dois cartões de fonte empilhados com versão/tokens e remover | same | — |
| Tags, rodapé de estimativa | same | — |

#### captures/focus-document-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Superfície única sem borda de cartão, título serifado 1.65rem, meta | same | — |
| Seções “Problema”, “Resultado esperado”, “Fora do escopo” | same | — (envolvidas em region “Conteúdo do documento” na árvore) |
| Tags no rodapé, excluir/fechar | same | — |

#### captures/focus-kanban-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Modal “Kanban · Organização”, título editável, três colunas com contagens e cards | same | — |
| Cards com tipo/ícone, Task refs com bandeira, impedimento, remover | same | — |
| “+ Card”, “+ Nova coluna”, rodapé de arraste, excluir/fechar | same | — |

#### captures/focus-kanban-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Modal mobile com colunas em rolagem horizontal e primeira coluna legível | same | — |
| Cabeçalho, cards, “+ Card”, “+ Nova coluna”, sem overflow de página | same | — |

#### captures/focus-list-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cabeçalho “Lista · Organização”, título, progresso “1 de 4 itens”, barra verde | same | — |
| Linhas com checkbox 20 px; linha concluída em verde com riscado | differs | Checkbox/verde/riscado corretos, mas linhas vinculadas quebram o grid de 3 colunas com 4 filhos: linha de 95 px, texto jogado à direita e botão remover na linha de baixo à esquerda |
| Ícones de tipo, flag de Task, input “Adicionar item…”, “+ Item”, “Vincular node” | same | — (rótulos acessíveis “Marcar item …”/“Adicionar item à lista” diferem dos da captura) |

#### captures/focus-note-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cabeçalho discreto tipo/contexto, excluir e fechar; título serifado editável | same | — |
| Textarea Markdown, tags, linha de metadados/tokens/versão | same | — (tags editáveis com botões remover/input; visual equivalente) |
| Contador de título só no foco; nota de ajuda oculta | same | — |

#### captures/focus-session-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Título/status “Ao vivo”, toggle “Contexto · 2 fontes ≈ 960 tk” | same | — |
| Log de conversa com bolhas OpenAI/Você, composer e enviar | same | — |
| Contexto recolhido (painel lateral ausente) | same | — |

#### captures/focus-session-context-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Painel “Contexto da sessão” aberto à direita com 2 fontes e remover | same | — |
| Caixa de snapshot e caixa de fontes mudadas (dirty) | same | — (dirty só quando há mudança real) |
| Log/composer preservados à esquerda | same | — |

#### captures/global-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Título “Visão global”, subtítulo “4 boards · 26 nodes · 6 pedem sua atenção” | same | — (sem ponto final; “Roadmap de integrações” completo vs “Roadmap” da captura) |
| Botão “Nova sessão” e lista “Precisa de você” com 6 linhas, motivos e boards | same | — |
| “Seus boards” com 4 cartões, chips, progresso, porcentagens e “Abrir board” | same | — |
| Sem miniaturas de board; sem overflow | same | — |

#### captures/global-320.png (320×720)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cartões empilhados, botão Nova sessão full-width, lista de atenção sem label de board | same | — |
| “Seus boards” abaixo, sem overflow horizontal | same | — |

#### captures/global-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Layout empilhado, subtítulo/atenção/boards | same | — |
| Sem overflow horizontal | same | — |

#### captures/memory-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Título “Memória” + stats “1 contexto · 2 sessões · 1 com snapshot” | differs | Texto/estrutura iguais, mas o `h1` recebe foco no mount e desenha um contorno roxo que a captura não mostra |
| Filtros (busca, board, checkbox “Só sessões com snapshot”, Limpar) e abas Tudo/Contextos/Sessões com contagens | same | — |
| Seções Contextos reutilizáveis e Sessões e snapshots com ações | same | — |

#### captures/memory-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cabeçalho/stats, filtros e abas empilhados sem overflow | same | — (contorno de foco no título como em 1440) |
| Cards de contexto e sessões com ações | same | — |

#### captures/memory-sessions-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Aba “Sessões” selecionada, só seção de sessões | same | — |
| Contador “3 itens” | differs | Mostra “2 itens” (contagem real da aba Sessões; a captura do protótipo contava 3) |

#### captures/new-session-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Diálogo “Nova sessão”, descrição, “Destino”, “Contexto”, “Adicionar contexto”, `<details>` “Modelo e nome” recolhido | same | — |
| Resumo do runtime no details e ações Cancelar/Criar sessão | same | — (modelo real “OpenCode · Mock Model A” vs “Modelo padrão” da captura) |

#### captures/new-session-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Diálogo mobile em tela única, destino/contexto, details recolhido, ações | same | — |
| Sem overflow horizontal | same | — |

#### captures/new-session-advanced-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Details “Modelo e nome” aberto, 4 opções de agente/modelo, campo Nome, nota de snapshot | same | — (opções reais do mock “Mock Model A/B”, status com versão 2.6.4; approved real runtime) |
| Ações Cancelar/Criar sessão | same | — |

#### captures/search-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Diálogo ancorado no topo, input grande, fechar, filtros tipo/board, contagem “26 nodes” | same | — |
| Listbox de resultados com ícones/títulos/tipos/boards, item selecionado, dicas de teclado | same | — (ordem difere porque a board Operação real tem uma task extra) |
| Fundo | differs (state) | Abriu sobre a Visão global; a captura abriu sobre Configurações/Dados locais |

#### captures/search-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Busca full-screen 390×844, input/filtros/lista/dicas | same | — |
| Sem overflow horizontal | same | — |

#### captures/settings-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cabeçalho “Configurações”, descrição, “Voltar ao workspace”, abas com Integrações ativa | same | — |
| OpenCode com marca OC, título, descrição e “Conectado” no topo à direita | differs | Marca e “Conectado” ficam centralizados verticalmente contra o cartão de uso (aparecem ao lado do cartão, não do cabeçalho) |
| Cartão “Uso do OpenCode” com três barras e renovações | same | — (valores reais 20/40/55% e ciclo 23 nov–23 dez vs demo 25/60/82% e “dados de exemplo”; approved AD-004/real) |
| Claude Code e Codex “Não encontrado”; “Verificar novamente” | same | — |

#### captures/settings-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Layout mobile com cabeçalho/abas e cartões sem overflow | same | — |
| Status OpenCode/uso | differs | Mesmo alinhamento vertical do selo/“Conectado” no cartão de uso; valores reais |
| Claude Code/Codex | same | — |

#### captures/settings-data-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Aba “Dados locais”, título/descrição, Exportar/Importar/Resetar com contagem real 4 boards/26 nodes | same | — |
| Botões e textos de confirmação | same | — (input de arquivo oculto expõe botão extra “Arquivo de backup JSON” na árvore) |

#### captures/task-room-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cabeçalho título/estado/Precisa de você/Conversas 2/Editar/excluir/fullscreen/fechar | same | — |
| Cartão veredito com resultado, tags/local, anel 0/3, agente; callout “Precisa de você” | same | — |
| Prova de conclusão com barra e 3 critérios “falta conferir”; Apoio com aprovação/artefato/docs/conversa | same | — |
| Item de artefato no Apoio | differs | Texto “Artefato · · PNG · 248 KB · v2” (separador duplicado) |
| Barra fixa com motivo e “Aceitar entrega” desabilitado | same | — |

#### captures/task-room-320.png (320×720)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Sala full-screen em 320, cabeçalho, veredito, callout, prova, barra fixa | same | — |
| Botões do cabeçalho | differs | Nomes acessíveis “Conversas 2”/“Editar” vs “2”/“Editar task” da captura |
| Item de artefato no Apoio | differs | “Artefato · · PNG · 248 KB · v2” (separador duplicado) |
| Sem overflow horizontal | same | — |

#### captures/task-room-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Sala full-screen 390 com cartões e barra fixa | same | — |
| Botão “Expandir para tela cheia” | differs | Presente/acessível em 390; ausente na captura |
| Item de artefato no Apoio | differs | “Artefato · · PNG · 248 KB · v2” (separador duplicado) |
| Link “Adicionar critério” acima da barra fixa | differs | Fica parcialmente encoberto pela barra fixa em 390 |
| Sem overflow horizontal | same | — |

#### captures/task-room-chats-1440.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Drawer direito “Conversas da task” com abas, mensagens, contexto colapsado, composer | same | — |
| Prova/veredito à esquerda preservados; foco no drawer | same | — |
| Item de artefato no Apoio | differs | “Artefato · · PNG · 248 KB · v2” (separador duplicado) |

## Notes

- Probes rodaram sobre a cópia descartável `/tmp/opencode-review/review.sqlite` e fábricas de scratch; o arquivo `lines/descoberta/factory.yaml` foi restaurado após o probe 2; nenhuma alteração de código/commit foi feita.
- `Shell.tsx` calcula `isMobileWidth` apenas no render (`window.innerWidth <= 640`); redimensionar de desktop para mobile e usar o X do rail pode não fechar o overlay até outro render (não probei).
- `FocusDialog` ContainerScreen removeu o `TagsEditor` de Kanban/Lista (`.containerTags { display:none }` e JSX removido); edição de tags nesses focos deixou de existir (não coberto explicitamente pelos critérios 19–20).
- `TaskRoom` mantém `acceptDisabled` sem exigir critérios não vazios; com zero critérios o botão fica habilitado em `review` e o `polv-core` rejeita o clique (regra de domínio preservada; só a UI poderia desabilitar).
- `factory_open_folder` não verifica o código de saída assíncrono do binário do SO; só falha de `spawn` vira `500 opener_unavailable`.
- `write_atomic_secure` grava o arquivo salvo com modo `0600` (troca de permissões do arquivo original).
- `list_factory_files::frontmatter_label` lê o arquivo por caminho depois de `symlink_metadata` (janela TOCTOU e sem limite de 1 MiB nessa leitura de label).
- O banner de conflito do editor é estado do componente e não por arquivo; trocar de arquivo após um conflito mantém o banner visível até recarregar/sobrescrever.
- `MemoryPage` mostra contagem real “2 itens” na aba Sessões (a captura tinha “3 itens”); `SettingsPage` mostra valores reais do mock (20/40/55%) sem o texto “dados de exemplo”.
- A fábrica de captura usa dados demo do protótipo (duas fábricas, ordens/métricas/uso estáticos); o produto corretamente mostra só registros reais (AD-024/critério 55), o que explica as diferenças de conteúdo numérico nas telas da Fábrica.
