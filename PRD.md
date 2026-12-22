# Polv — PRD do MVP

**Versão 2.4 · Stack Tauri/React confirmada e plano aprovado · 19/12/2026**

## Mudanças da versão 2.4

- **Stack confirmada:** após avaliar o **Rune**, a stack do MVP foi mantida em
  **Tauri 2 + React 19 + TypeScript + Vite** com backend Rust, **React Flow
  (`@xyflow/react`)** como canvas, **Zustand**, **SQLite/FTS5** via
  `rusqlite`, Markdown (`react-markdown`/`remark-gfm`) e OpenCode real. O Rune
  fica registrado como avaliação em `DEV-PLAN.md` (substituído), sem adoção no
  MVP.
- **Plano aprovado:** `.specs/features/workspace-mvp/plan.md` (fatias S1–S11,
  critérios EARS, decisões em `.specs/STATE.md` AD-001–AD-018) é o plano de
  desenvolvimento vigente.

## Mudanças da versão 2.3

- **Stack:** a direção de stack passa a ser avaliada com **Rune**
  (github.com/anomalyco/rune — framework de UI nativo em Rust, GPU, com
  renderer, texto, layout e springs próprios), no lugar de Tauri 2 +
  React/TS + React Flow/tldraw + Zustand + Tiptap + xterm.js. A adoção fica
  condicionada ao **spike gate** da Fase 0 descrito em `DEV-PLAN.md`.
- **Plano de desenvolvimento:** `DEV-PLAN.md` registra a análise de encaixe
  com o design do `Workspace.html` v23 e o DS `ds-liquen` v0.4, a arquitetura
  proposta (workspace Rust com domínio, store SQLite/FTS5, adaptador de
  agentes, CLI, UI e app Rune), os critérios PASS/FAIL do spike e as fatias
  A–D de entrega.
- **Sem mudança de produto:** escopo, fluxos, telas, Design System e
  critérios de validação do MVP permanecem os do PRD v2.2 e do design v23.

## Mudanças da versão 2.2

- **Nome:** produto, repositório, Design System e protótipo passam a se chamar
  **Polv**; símbolo e paleta preservados, wordmark redesenhado.
- **Navegação e controles:** a barra lateral ganha botão de recolher/expandir
  (rail de ícones no desktop, drawer em telas estreitas); selects nativos dão
  lugar a um listbox próprio; legenda de relações, ferramentas e zoom ocupam
  zonas próprias no rodapé do canvas, sem sobreposição em nenhuma largura.
- **Sala da task:** cabeçalho editorial, corpo em duas áreas redimensionáveis
  (`Contexto | Conversas`), rodapé fixo de ações e leitor de documento mantendo
  a conversa ao lado.
- **Containers e templates:** novos nodes **Kanban** e **Lista** (itens com
  checkbox local e link opcional para nodes do board), modelos iniciais de
  board (`Canvas livre`, `Kanban`, `Lista de itens`) e registro extensível de
  tipos de node.

## Posicionamento

**Polv é um workspace espacial AI-native para organizar contexto, inteligência e resultados.**

A unidade fundamental é o **node**: uma nota, um documento, uma sessão de agente,
um contexto, uma tarefa, uma aprovação, um artefato ou, no futuro, um terminal,
um navegador, um repositório ou uma execução da Factory.

A pessoa organiza esses elementos livremente em um canvas infinito. Os agentes
também podem criar, conectar e atualizar nodes dentro de permissões explícitas.
A posição no canvas não é um workflow: conexões representam relações de
conhecimento e trabalho, não obrigatoriamente etapas executáveis.

A **Fábrica** é um módulo de execução de processos de software baseado na Open
Factory Spec (OFS) da Warp, com múltiplas linhas de produção, gates humanos e
métricas reais. A Polv oferece o ambiente em que o humano pensa, especifica,
delega, acompanha e decide; a Fábrica executa. Os arquivos OFS v0.2.0 continuam
a fonte de verdade e independentes do app — a Fábrica pode ser operada por
CLI/API sem a Polv, e a Polv segue útil com agentes e outras integrações sem a
Fábrica (AD-020).

## Problema e oportunidade

O trabalho com agentes de IA está fragmentado entre abas, terminais, chats e
ferramentas. O contexto fica implícito no histórico das conversas, e o
conhecimento produzido se perde entre sessões.

A Polv deve tornar o contexto **explícito, visual e manipulável**, e permitir
que uma pessoa trabalhe com diferentes formas de inteligência no mesmo espaço.

**Pergunta do MVP:** trabalhar com agentes em um ambiente espacial, com contexto
explícito, é significativamente melhor do que trabalhar com abas, terminais e
chats separados?

## Princípios

- **Node como unidade.** Qualquer entidade com que uma pessoa ou agente precise
  interagir pode ser um node, sem precisar virar uma etapa de workflow.
- **Contexto explícito.** Um agente lê apenas o que foi selecionado ou vinculado
  como contexto naquela sessão. Espaço no canvas não concede acesso.
- **Relações semânticas.** Context, Reference, Depends on, Produces, Evaluates,
  Derived from e Related to são relações diferentes de controle de fluxo.
- **Humano no controle.** A IA pode propor, criar, conectar e atualizar dentro do
  autorizado; aprovações e decisões sensíveis são humanas.
- **Workspace antes do executor.** A Polv não assume um único runtime, modelo ou
  ferramenta. Agentes, CLIs, APIs, eventos e a Factory entram por integração.
- **Local-first.** O trabalho vive localmente, com persistência, busca e
  permissões próprias. Colaboração multiagente complexa não faz parte do MVP.

## Modelo de organização

### Workspace e canvas global

O canvas global é o espaço infinito de organização visual. Ele permite zoom, pan,
seleção múltipla, agrupamentos, navegação, busca e conexões. Nele, nodes de
diferentes boards podem ficar lado a lado. O canvas global é uma visão de
organização, não uma fronteira de permissão.

### Board

**Board** é o contêiner genérico de primeiro nível, substituindo o conceito
anterior de projeto. Cada board tem seu próprio canvas principal, contexto e
permissões.

- **Projeto** é um tipo/preset de board, com recursos adicionais como diretório
  local e configuração de agentes.
- Outros boards comuns podem organizar pesquisa, estudos, pessoal, roadmap ou
  qualquer outro assunto.
- Um node pertence a um board. Pode ser referenciado em outros boards por
  relação, sem duplicação.
- Alterar um node em um lugar altera a mesma entidade em todos os lugares.

### Sub-canvas e containers

Fases de roadmap, sprints e áreas internas são containers com sub-canvas próprio
dentro de um board. Eles aparecem na navegação interna do board e não aumentam
a lista global de boards. Um novo board de primeiro nível é criado quando o
assunto merece contexto e espaço próprios.

## Nodes do primeiro protótipo

O núcleo inicial de nodes é:

| Node | Comportamento no MVP |
| --- | --- |
| **Note** | Texto e Markdown com edição leve no canvas e edição completa em foco. |
| **Document** | PRD, especificação, relatório ou documento externo com prévia e leitura. |
| **Agent session** | Sessão interativa com agente, histórico próprio, composer, estado ao vivo e expansão em foco. Várias sessões podem estar ligadas a uma Task ou espalhadas pelo board. |
| **Context** | Conjunto reutilizável e vivo de referências a nodes, com tamanho estimado. Pode ser arrastado para uma sessão. |
| **Task** | Unidade de trabalho com ciclo de vida, entregáveis, critérios, atenção e impedimento. Vincula vários chats e documentos, muitos-para-muitos. Clicar no corpo abre a Sala da task; arrastar usa uma alça/borda e Shift+clique seleciona. |
| **Approval** | Decisão humana específica, com contexto, solicitante e resultado registrados. Pode bloquear uma Task ou ser independente. |
| **Artifact / File** | Arquivo ou resultado produzido por uma pessoa ou agente, com prévia quando possível. |
| **Kanban** | Container no canvas com colunas configuráveis; cada card é uma referência a um node existente do board, sem duplicar entidade. |
| **Lista** | Container no canvas com itens ordenáveis; cada item guarda checkbox próprio (estado do item, não da Task) e link opcional para um node do board. |
| **Factory** | Âncora de uma fábrica registrada no workspace; abre a área dedicada “Fábrica” com linhas OFS, grafo, execuções, gates e métricas (ver `.specs/features/software-factory/plan.md`). |

**Depois do primeiro protótipo:** Terminal, Browser, Repository, Image/Video
dedicados e Integration nodes, além de um Integration SDK para registrar
novos tipos. O protótipo mantém um registro de tipos de node (rótulo, ícone,
tamanho padrão e capacidades) para acomodar novos tipos sem CSS ad hoc.

## Aparência e interação

### Mesa de trabalho editorial

A identidade aprovada da Polv permanece e é a fonte única de tokens e regras:
ameixa `#2A1B38`, creme `#F5EDE3`, malva `#C8A7BB`, laranja `#E07A3F` e lavanda
`#B8A3E6`; tipografia editorial para títulos, Inter para interface e monospace
para dados; sem verde. O protótipo não usa cores hex, tamanhos de fonte, raios
ou espaçamentos soltos fora dos tokens do Design System. A seção “Canvas, nodes
e Sala da task” do Design System documenta os tokens de componente derivados da
paleta e da escala existentes.

O canvas tem fundo creme pontilhado. Cada tipo de node tem silhueta disciplinada
e superfície derivada dos tokens:

- Nota: papel creme com dobra no canto e leve rotação fixa de −0,5° (exceção
  documentada da variante).
- Documento: superfície branca, com cabeçalho e prévia de conteúdo.
- Contexto: bloco em camadas lavanda/malva que representa um conjunto.
- Sessão de agente: lavanda, com indicador vivo estático.
- Task: superfície clara com estado e progresso; concluída usa a família
  índigo/ameixa e selo de check.
- Aprovação: superfície creme/aviso com selo de decisão.
- Artefato: cartão com prévia da mídia/resultado.

Em repouso, nodes usam borda de 1 px sem sombra permanente; hover, seleção e
arraste usam o token de elevação para elementos arrastáveis. Boards e Sala usam
raio 16; nodes, 12; controles, 8; tags, 4. Ícones usam 16/20/24 px com stroke
1,75 e alvo interativo mínimo de 24 px (44 px preferido). Movimento usa duração e
easing do Design System e é removido em `prefers-reduced-motion`; não há
animação infinita.

### Live nodes: híbrido canvas + foco

O canvas mostra conteúdo vivo. Ao aproximar ou selecionar, uma nota permite edição
leve; uma sessão atualiza em tempo real e aceita mensagem curta pelo composer
compacto; documento e artefato mostram prévia. Um botão de expandir ou duplo
clique abre o node em foco para edição completa, chat longo ou mídia pesada. O
canvas continua fluido com muitos nodes.

### Relações e contexto

- Relações são criadas por conexão visual, menu ou agente. A frase completa deve
  ser legível: “Pesquisa de checkout fornece contexto para Sessão de ideação”.
- Cada relação tem estilo visual próprio e legenda filtrável. O mapa não é um
  grafo de execução: “Triggers” só existe quando uma integração realmente
  dispara execução.
- Selecionar nodes e escolher **Nova sessão** ou **Criar Context** monta o
  contexto explicitamente.
- A bandeja de contexto da sessão lista tipo, origem, estimativa aproximada de
  tokens e remover. A estimativa é informativa; não há limite rígido no MVP.
- Ao enviar, a sessão fixa um snapshot das versões recebidas. Mudanças
  posteriores aparecem como diferença e podem ser enviadas ao agente.
- Contexto inclui referências, não cópias. Conteúdo só entra por seleção ou
  vínculo explícito.

### Estados, atenção, impedimento e tags

**Estado** é o ciclo de vida do tipo:

- Task: Em planejamento, Em execução, Em revisão, Concluída.
- Sessão de agente: estados próprios (ativa, aguardando resposta, falha,
  encerrada), conforme o adaptador.

**Atenção** é um sinal sobreposto: Aguardando sua resposta ou Falha na rodada.
**Impedimento** é outro sinal sobreposto: manual, com motivo e responsável
opcional, ou automático por dependência não aceita. Uma Task com impedimento
ativo não pode ser concluída. Dependência resolvida remove o impedimento
automático; impedimento manual só sai por ação humana autorizada.

**Tags** são livres, universais para qualquer node, com autocomplete e reuso de
grafias existentes. São chips neutros, sem cor própria. A IA pode sugerir tags;
a pessoa confirma, edita ou remove.

Feedback visual:

- **Concluída:** selo/check forte em ameixa/índigo, cartão levemente assentado;
  claro sem parecer alerta e sem verde.
- **Impedimento:** faixa ou selo vinho/laranja-escuro com ícone, motivo visível
  sem hover.
- **Precisa de você:** ponto laranja e contorno no node.
- **Em revisão / Aguardando resposta:** destaque com texto e ícone, não só cor.
- Sempre usar ícone + texto + cor semântica. Movimento de atividade é discreto e
  respeita `prefers-reduced-motion`.

### Navegação e filtros

- Visão global mostra boards e nodes; barra lateral lista boards, sub-canvas e
  projetos; um board focado mostra seu canvas principal.
- A barra lateral tem botão para recolher/expandir: no desktop vira rail de
  ícones com rótulos acessíveis e estado preservado; em telas estreitas vira
  drawer com botão de fechar. Selects de filtro, fases e diálogos usam listbox
  próprio (gatilho, menu em superfície com sombra de popover, seleção com check,
  teclado completo), nunca o menu nativo do sistema.
- No rodapé do canvas, legenda de relações (esquerda), ferramentas (centro) e
  zoom (direita) ocupam zonas fixas que nunca se sobrepõem; abaixo de 1024 px a
  legenda vira faixa horizontal rolável acima das demais zonas.
- Filtros rápidos: **Precisa de você**, **Impedidos**, **Em andamento**,
  **Concluídos**; combináveis com tipo, tag e fase/sub-canvas, e board no canvas
  global. Interseção entre filtros ativos.
- Clicar em tag ou estado no node aplica o filtro correspondente.
- Cada canvas tem seu próprio filtro, visível em barra fixa com chips, contagem
  e “Limpar”; entrar em outro canvas começa limpo, mantendo filtros recentes a
  um clique.
- O filtro oculta nodes e conexões que não combinam, preservando posições e o
  arranjo espacial. Limpar restaura exatamente o que estava oculto.

## Tasks, sessões e aprovação humana

- Uma Task pode reunir várias sessões de agente, documentos, notas e artefatos.
  O estado da Task é independente do estado de cada sessão.
- A IA pode planejar, propor entregáveis e critérios, criar nodes, relações,
  tags e atualizar artefatos no board autorizado. O registro guarda origem e
  permite desfazer.
- Durante uma execução, mudanças na especificação ou em notas de contexto não
  alteram silenciosamente o combinado: a versão usada fica acessível e a
  atualização pode ser enviada ao agente.
- **Approval** registra uma decisão humana: publicar, liberar, autorizar acesso
  ou aceitar um artefato. O agente pode solicitar e apresentar evidências, mas
  não pode aprovar em nome da pessoa.
- A pessoa verifica critérios, pede ajustes e aceita a entrega. Um agente pode
  recomendar; a conclusão é humana.

### Sala da task

A Task agrega o contexto de trabalho de uma entrega. Clicar no corpo da Task
abre a **Sala da task** como um overlay de trabalho expansível sobre o canvas;
fechar devolve o foco ao node e preserva a câmera. Em telas estreitas, a Sala
ocupa a tela inteira.

- **Cabeçalho editorial:** título em Fraunces (`font-serif`), estado, atenção,
  impedimento, tags e boards/fases onde a Task aparece, com ações de expandir e
  fechar.
- **Corpo:** duas áreas redimensionáveis (`Contexto | Conversas`) separadas por
  divisor de 11 px com alça visível e ajuste por ponteiro ou setas; mínimo
  confortável em cada lado. O Contexto usa cartões de borda 1 px para
  documentos/notas, critérios e aprovações; o resultado esperado abre a leitura
  em bloco creme com serifa.
- **Rodapé do Contexto:** ações de estado e impedimento ficam fixas no rodapé
  do painel, com o motivo de bloqueio sempre visível; o conteúdo rola acima.
- **Leitor:** documentos e notas substituem a coluna de Contexto mantendo a
  coluna de Conversas ativa, com “Editar” e retorno ao Contexto.

- **Cabeçalho:** título, estado, impedimento, tags e boards/fases onde a Task
  aparece.
- **Contexto:** resultado esperado, documentos e notas vinculados, decisões,
  critérios de aceite, aprovações e artefatos. Documentos e notas abrem em um
  leitor interno com botão “Editar”; a edição incrementa a versão e aciona o
  aviso de “fonte mudou” em conversas com snapshot antigo. Arquivos externos
  abrem em prévia/visualizador quando possível.
- **Conversas:** abas com os múltiplos chats vinculados, status de cada um,
  composer e bandeja de contexto. A aba de conversa continua ativa enquanto um
  documento é lido, permitindo ler e conversar lado a lado.
- **Layout:** Contexto e Conversas lado a lado, com divisor redimensionável.
- **Vínculos:** relação muitos-para-muitos entre Tasks, chats e documentos.
  Desvincular remove apenas a relação, nunca exclui o node. Na Sala, “+ Conversa”
  escolhe uma sessão existente ou inicia outra; “+ Documento” escolhe um
  existente ou cria outro. No canvas, selecionar uma Task e chats/documentos
  oferece “Vincular à Task”. A IA pode sugerir vínculos, mas a criação pede
  confirmação e mostra a origem.
- **Classificação por tipo:** chats/sessões viram abas de conversa e não entram
  como texto no contexto; documentos, notas e nodes Context vinculados formam o
  **Contexto da Task**; aprovações e artefatos ficam em decisões/resultados e não
  viram contexto de agente por padrão; critérios pertencem à própria Task.
- **Criar pela Sala:** nova conversa ou novo documento criado na Sala nasce como
  node no board/fase de origem da Task (ou no board de onde a Sala foi aberta,
  quando a Task aparece em vários), já vinculado. A conversa abre na Sala; o
  documento abre no leitor.
- **Contexto entre conversas:** ao abrir um chat na Sala de uma Task, a bandeja
  recebe o Contexto daquela Task + o contexto próprio do chat, com estimativa de
  tokens e possibilidade de remover itens. O agente lê apenas o que está visível
  na bandeja. Fora das Salas, o chat usa apenas o próprio contexto. Se o mesmo
  chat estiver vinculado a duas Tasks, cada Sala injeta apenas o contexto da
  Task aberta. Cada envio fixa um snapshot com as versões e com o contexto de
  Task utilizado; documento alterado mostra “fonte mudou” e oferece enviar a
  atualização sem mudar a rodada em curso.

## Templates

### Biblioteca e instâncias

- Templates vivem numa biblioteca do usuário, reutilizável entre boards. Os
  templates oficiais são somente leitura; editar um oficial cria uma cópia sua.
- Um template é um ponto de partida composto por nodes, relações, posições e
  containers/sub-canvas. Depois de aplicado, a **instância** no board é
  independente do schema do template.
- A CLI expõe: listar/ler templates, preparar uma instância preenchida, salvar
  alteração de schema (nova versão) e atualizar a instância (adicionar/editar
  nodes).
- Aplicar um template via agente/CLI gera uma proposta revisável antes de criar
  a instância. Adicionar uma task a uma instância existente é uma operação
  direta, com origem e desfazer.
- Mudança de schema exige prévia e confirmação para virar nova versão; um
  comando explícito da pessoa na CLI pode salvar direto com origem e desfazer. O
  agente nunca publica schema sem confirmação.
- Migração de schema para instância existente é somente aditiva: novas fases,
  entregáveis-esqueleto, critérios ou tags. Nunca sobrescreve, renomeia ou
  restaura algo alterado/removido localmente; conflitos aparecem na prévia.

### Containers no canvas: Kanban e Lista

- **Kanban:** colunas com nome editável (adicionar, renomear, remover); cada
  card referencia um node existente do board ou de outro board, sem duplicação.
  Arrastar ou usar ← → move o card entre colunas; remover card ou coluna nunca
  exclui o node. Clicar no card abre/foca o node referenciado.
- **Lista:** itens com texto livre ou link opcional para um node do board; cada
  item tem checkbox próprio (não altera o estado da Task). Clicar no título
  abre/foca o node vinculado; arrastar ou escolher node cria item; remover item
  nunca exclui o node. Um contador mostra itens concluídos.
- Ambos são nodes do canvas, com superfície e borda dos demais nodes (sem cor
  própria), e podem ser expandidos em foco para edição confortável.
- **Modelos iniciais de board:** `Canvas livre` (vazio), `Kanban` (quadro com
  três colunas) e `Lista de itens` (lista com itens de exemplo). O modelo cria
  nodes prontos independentes do schema do template.

### Schema do template

- Fases ordenadas com nome e objetivo, cada uma com sub-canvas próprio.
- Entregáveis-esqueleto com resultado esperado, critérios e tags sugeridas.
- Organização inicial dos canvases de fase.
- Não define estados personalizados nem automações no MVP.

### Template de roadmap

O template inicial **Roadmap de integrações** organiza fases em sequência:

- Desktop: colunas/faixas horizontais; telas estreitas: empilhadas verticalmente.
- Cada fase mostra nome, objetivo, progresso (`aceitas/total`), contagem de
  impedimentos e lista compacta de entregáveis.
- “Abrir canvas da fase” e “Adicionar entregável” ficam na própria fase.
- Arrastar um entregável entre fases muda o vínculo na instância, sem duplicar.
- Cada entregável pertence a uma única fase no roadmap, podendo aparecer em
  outras vistas por referência, sem contar duas vezes. Pode existir sem fase até
  ser comprometido.
- A IA pode preencher os esqueletos com base no contexto do board e no que você
  fornecer. A proposta é revisável; você pode aplicar o template sem IA e
  preencher depois.

## Permissões e agentes

- **Board** é a fronteira de contexto e permissão. O agente lê apenas nodes
  selecionados no Context da sessão.
- Pode criar/editar nodes e relações no board autorizado como operação normal,
  com origem registrada e reversão. Alterar permissões, acessar conteúdo privado
  ou cruzar boards exige aprovação humana explícita.
- O adaptador de agente deve suportar ACP e/ou CLI, com OpenCode como primeira
  integração. Sessões são persistidas e retomáveis; reconexão e perguntas
  continuam sendo validadas.
- Agentes e skills externas usam a mesma superfície de operações do app: uma
  **CLI local** primeiramente, com API/eventos internos e MCP sobre a mesma API
  depois, sem lógica duplicada.

### Operações iniciais da CLI/API

- Listar e consultar templates.
- Criar board e node; atualizar conteúdo, posição, tags e relações.
- Consultar contexto de uma sessão e preparar snapshot.
- Criar task/approval e registrar decisão humana.
- Anexar artefatos e referências.
- Ler/escrever proposta de schema de template.
- Consultar estado de sessões e receber eventos.

## Cortes do MVP

- Executor próprio e runtime universal.
- Terminal, Browser, Repository e Integration SDK no primeiro recorte de execução
  (ficam para a fatia seguinte; o Rune já prevê `terminal-grid` e o terminal
  usará PTY nativo em Rust). O módulo Fábrica/OFS foi entregue na feature
  `.specs/features/software-factory/plan.md`.
- Editor de código próprio, CRM, gerenciador completo de projetos, workflow
  builder, marketplace de integrações.
- Colaboração multiplayer complexa e papéis avançados.
- Embeddings, banco de grafos, Kubernetes, infraestrutura multiagente própria.
- Avaliação automática por critério e relatórios sofisticados de evidências.

## Stack e arquitetura

Stack confirmada para o MVP (19/12/2026; ver `.specs/STATE.md` AD-001–AD-018).
O Rune foi avaliado em `DEV-PLAN.md` e não foi adotado neste ciclo:

| Camada | Escolha |
| --- | --- |
| Desktop | Tauri 2 (Linux x86-64 primeiro; código portável para macOS/Windows) |
| UI | React 19 + TypeScript + Vite; Radix UI + CSS Modules + tokens/fontes do DS (`ds-liquen` v0.4); Zustand |
| Canvas | React Flow (`@xyflow/react`) com nodes/edges customizados e NodeResizer; tldraw rejeitado por licença de produção |
| Estado | Estado de UI em Zustand; domínio e invariantes em `polv-core` (Rust) |
| Persistência | SQLite (`rusqlite` bundled) + FTS5 (`unicode61 remove_diacritics`), migrações e artefatos em arquivo |
| Editor | Markdown canônico em Nota/Documento; textarea estilizada + `react-markdown`/`remark-gfm` sem HTML cru |
| Terminal (fatia seguinte) | PTY nativo em Rust + terminal no app (fora do MVP) |
| Backend local | Rust (`polv-core`, `polv-store`, `polv-agents`) atrás de IPC Tauri tipado |
| Agentes | OpenCode real local (descoberta, Basic auth, `/api/info`, `/api/model`, `/api/session`, `/api/event`, `wait`/`message`, permissões/forms, `usage/limits` e `session/stats`); sessões remotas isoladas por escopo/fingerprint de contexto em sandbox com `permissions` deny-all exceto `question` |
| Ferramentas | CLI local `polv` (`polv-cli`) sobre o mesmo core/store, instalada no PATH pelo pacote Linux |
| Eventos | IPC Tauri + eventos; SSE do OpenCode apenas como feedback ao vivo, com reconciliação por `wait`/`message` |
| Versionamento | Git no repositório + versões/snapshots no SQLite/artefatos |
| Design System | Identidade Polv (`ds-liquen` v0.4) como fonte de tokens/fontes/componentes |

O plano de desenvolvimento aprovado (fatias S1–S11, critérios, portas de mão
única e decisões) está em `.specs/features/workspace-mvp/plan.md`.

## Primeiro protótipo visual

O protótipo no OpenDesign deve mostrar, no canvas global, dois boards:

1. **Checkout** — board de trabalho com nota de pesquisa, documento, node
   Context, sessão de agente simulada, Task com estado/atenção, Approval,
   impedimento visível e artefato. Contexto explícito com bandeja e estimativa de
   tokens; sessão com snapshot e atualização. A Task abre a Sala da task com
   Contexto + Conversas, documentos e notas vinculados (um deles compartilhado
   com outra Task), leitura/edição interna, criação de conversa/documento pela
   Sala e vínculo muitos-para-muitos.
2. **Roadmap de integrações** — template com fases em sequência, sub-canvas de
   fase, entregáveis vinculados, progresso por aceite, filtros e tags neutras.

A visão global deve mostrar os dois boards lado a lado e o histórico de contexto.
O protótipo usa exclusivamente tokens do Design System, com estados, tags e
silhuetas normalizados. O comportamento é uma simulação local: nenhum agente,
terminal ou Factory real é executado.

## Critérios de validação

1. Organizar nodes heterogêneos no canvas, criar relações e boards sem tutorial.
2. Selecionar contexto explicitamente, entender a estimativa e iniciar uma sessão
   que não receba conteúdo fora da seleção.
3. Alternar entre board, sub-canvas de fase e foco sem perder posição ou
   rascunho.
4. Distinguir concluído, impedido, atenção e tags em menos de um segundo, sem
   depender só da cor.
5. Aplicar o template de roadmap, ajustar fases/entregáveis, filtrar por
   status/tag/fase e limpar o filtro sem perder o arranjo.
6. Entender que o projeto/board e a Factory são independentes e que agentes não
   concedem aprovações humanas.
7. Abrir a Sala da task pelo clique na Task, alternar entre várias conversas e
   documentos vinculados, ler e editar um documento sem perder a aba de conversa
   e criar uma nova conversa/documento já vinculado e visível no board.
8. Conferir na Sala que cada conversa recebe o Contexto da Task aberta + o
   próprio contexto, com snapshot por envio e aviso de fonte alterada; um mesmo
   chat vinculado a duas Tasks não mistura os contextos delas.
9. Conferir no protótipo que não há cores hex, fontes, raios ou espaçamentos
   soltos: tudo referencia tokens do Design System; ícones, alvos e movimento
   seguem as regras documentadas.
10. Recolher/expandir o menu lateral, usar os selects pelo teclado (sem menu
    nativo) e confirmar que legenda, ferramentas e zoom não se sobrepõem em
    desktop e tela estreita.
11. Criar e usar Kanban e Lista: cards e itens referenciam nodes existentes sem
    duplicar entidade; checkbox da Lista não muda o estado da Task; remover
    card/item não exclui o node; criar board a partir dos modelos iniciais.

## Próximos passos

1. Registrar esta direção no PRD v2.2 e preservar o histórico no Git. *(feito)*
2. Ampliar e sincronizar o Design System com Canvas, nodes, estados, tags,
   containers Kanban/Lista e a Sala da task; corrigir o protótipo para usar
   exclusivamente os tokens. *(feito)*
3. Atualizar o protótipo visual no OpenDesign com rename Polv, navegação,
   selects, legenda, Sala da task e containers Kanban/Lista; no `Home.html`,
   alterar apenas os nomes. *(feito)*
4. Executar o plano aprovado em `.specs/features/workspace-mvp/plan.md`
   (fatias S1–S11: onboarding, shell/canvas, nodes/foco, containers, estados,
   busca/Memória, Sala da task, OpenCode real, Configurações/CLI e entrega
   Linux) com testes, snapshots e acessibilidade por fatia.
5. Validar sessões reais, permissões, snapshots de contexto e integração com a
   Fábrica/OFS conforme `.specs/features/software-factory/plan.md`.
