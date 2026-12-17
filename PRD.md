# Pando — PRD do MVP

**Versão 1.0 · Escopo do MVP · 17/12/2026**

## Propósito

A Pando ajuda quem trabalha com agentes de IA a **gerenciar visualmente o
contexto do trabalho**. A pessoa começa uma conversa. À medida que o assunto
evolui, a IA organiza o que importa para decidir o que vale fazer, orientar a
execução e verificar se a entrega resolveu o problema original.

Hoje, uma restrição descoberta em um chat pode se perder no seguinte. Uma
hipótese pode parecer uma decisão, e uma execução bem-sucedida pode entregar
algo de pouca utilidade. A Pando deve permitir que a pessoa retome o trabalho
e responda, sem reler as conversas:

- Qual resultado queremos alcançar e por quê?
- O que já decidimos, o que a IA sugeriu e o que ainda está em aberto?
- Quais agentes estão trabalhando e onde precisam de mim?
- Como vou verificar o resultado?

## Uma única entrada: Novo chat

Ao criar um projeto pessoal, informo nome, diretório local e um resumo com
objetivo, público e restrições. A partir daí, começo qualquer trabalho com
**Novo chat**. Posso escrever uma frase, investigar uma dúvida ou pedir uma
entrega completa. Não preciso escolher um tipo de registro ou um fluxo.

No projeto, o chat começa livre. Dentro de uma tarefa, a mesma ação abre uma
conversa com o contexto daquela tarefa. Em ambos os casos, converso diretamente
com o agente da ferramenta integrada e posso retomar a sessão depois.

**Exemplo:** escrevo “Acho que estamos perdendo clientes no checkout”.
A IA investiga e distingue uma hipótese sobre o frete de uma falha confirmada
no pagamento. Pode guardar a primeira como ideia e estruturar a segunda como
tarefa. Abro outro chat na tarefa para discutir uma correção. Ele já conhece
a falha e o resultado esperado. A conversa original continua disponível.
Se a investigação apenas esclarecer uma dúvida, ela pode terminar sem criar
nenhum registro adicional.

## O que pertence a cada contexto

| Elemento | Papel no MVP |
| --- | --- |
| Projeto | Delimita o trabalho e reúne contexto geral, chats, ideias e tarefas. |
| Chat | Mantém o histórico de uma sessão independente. Pode tratar de nenhuma, uma ou várias tarefas do projeto. |
| Ideia | Guarda uma possibilidade e, quando conhecido, o resultado esperado. A pessoa compara e ordena ideias manualmente, sem precisar detalhar todas. |
| Tarefa | Reúne a intenção, a especificação compartilhada, os chats associados e a verificação de uma entrega. Pode surgir diretamente da conversa ou de uma ideia priorizada. |
| Rodada | Registra uma execução autorizada, a sessão responsável, o escopo combinado naquela ocasião e o resultado informado pelo agente. Uma sessão pode ter várias rodadas. |

Uma tarefa pode reunir chats de investigação, execução ou revisão em paralelo.
Esses usos são exemplos, sem categorias obrigatórias. Ao alternar entre chats
da mesma tarefa, a pessoa mantém os requisitos e a verificação à vista.
Se o chat tratar de várias tarefas, a Pando indica qual contexto está em uso
antes de aplicar uma mudança.

## Como a IA organiza o trabalho

1. **Interpretar a intenção.** A IA decide quando basta responder, quando
   registrar uma ideia e quando criar ou atualizar uma ou mais tarefas.
   Se houver dúvida relevante sobre o destino de uma mudança, pergunta.
2. **Estruturar ao vivo.** A IA atualiza o rascunho enquanto conversa.
   A pessoa vê o que mudou, identifica a conversa de origem e pode editar
   ou rejeitar sugestões. Uma hipótese permanece distinta de uma decisão.
3. **Compartilhar pela tarefa.** Uma descoberta incorporada à tarefa fica
   disponível aos chats associados. Cada chat mantém seu histórico. A Pando
   fornece o contexto relevante para o trabalho atual, sem copiar todas as
   conversas nem compartilhar automaticamente cada mensagem.
4. **Preservar o combinado.** A IA pode enriquecer o rascunho sem exigir
   aprovação de cada campo. Mudanças que contradizem uma decisão confirmada
   ficam visíveis para resolução humana. Só a pessoa autoriza a execução e
   aceita a entrega.

### O que a pessoa vê na tarefa

O conteúdo aparece conforme a necessidade. Para orientar uma entrega, o núcleo
da especificação é **resultado esperado, entregáveis e critérios de aceite**.
A pessoa pode consultar esses itens junto aos chats e copiar a especificação
em Markdown.

| Informação | Como usar |
| --- | --- |
| Resultado esperado | Manter a intenção visível do planejamento ao aceite. |
| Contexto, requisitos e decisões | Consultar restrições, distinguir propostas de decisões e voltar à conversa de origem. |
| Entregáveis | Identificar o que será produzido e quais requisitos se aplicam a cada parte. |
| Critérios de aceite | Mostrar o que observar e como testar cada condição, inclusive as que valem para a entrega inteira. |
| Referências | Abrir links na ferramenta de origem, onde o artefato é revisado e aprovado. Se o acesso falhar, a IA explica o impacto e pergunta quando faltar informação essencial. |
| Pendências | Identificar a pergunta, permissão ou falha e abrir a sessão responsável. |

Uma tarefa pode envolver páginas, uma automação ou uma mudança de banco de
dados. Nenhuma ferramenta, tela ou referência externa é obrigatória.

## Execução, acompanhamento e aceite

Durante a investigação e o planejamento, o agente pode consultar o projeto
em modo de leitura e estruturar o contexto na Pando. Para alterar os arquivos
do projeto, a pessoa autoriza a execução com o escopo visível. A integração
preserva os controles de permissão da ferramenta.

| Situação | Comportamento esperado |
| --- | --- |
| Uma rodada começa | O agente recebe o combinado da rodada. A Pando acompanha a sessão automaticamente, inclusive em segundo plano. |
| A pessoa altera um requisito durante a execução | A Pando mantém o combinado original acessível e prepara o ajuste para envio posterior. |
| Um agente faz uma pergunta | A pessoa responde pela Pando. A resposta volta à sessão que perguntou, mesmo com outro chat aberto. |
| Uma rodada falha ou termina | A Pando identifica a sessão e mostra o motivo da falha ou o resumo do resultado. As outras sessões mantêm seus próprios estados. |
| A entrega entra em revisão | A pessoa consulta o resultado esperado, verifica cada critério e indica o que precisa mudar. |
| A pessoa solicita ajustes | A Pando reúne os critérios selecionados e as observações, identifica a sessão de destino e inicia outra rodada após confirmação. |
| A pessoa aceita a entrega | A tarefa passa a concluída. O resultado esperado permanece disponível para avaliar a utilidade após o uso. |

**O estado da tarefa é independente do estado de cada chat.** Se a execução
do frontend terminou e o agente do backend espera uma resposta, a tarefa
continua em andamento com uma pendência. Encerrar um chat de pesquisa também
não coloca a tarefa em revisão.

**Hipótese para testar:** quando todas as rodadas da entrega terminarem sem
falhas ou bloqueios pendentes, a Pando sugere a revisão do conjunto. Chats
exploratórios abertos não impedem a revisão. O resumo da IA serve de apoio;
a verificação dos critérios e o aceite cabem à pessoa.

## Home e retomada

A Home reúne os projetos em ordem manual. Cada projeto aparece uma vez, com
suas pendências, execuções e acesso a **Novo chat**. Projetos inativos ocupam
uma linha compacta. A barra lateral é recolhível.

Ao selecionar um card na Home, a pessoa abre diretamente a tarefa. Quando há
uma pergunta, a Pando seleciona o chat responsável e exibe a especificação
ao lado. Em janelas estreitas, abre primeiro o contexto e oferece acesso
direto à conversa. A resposta acontece dentro da tarefa. Uma pendência de
chat livre abre a conversa no contexto do projeto.

A pessoa pode ampliar o contexto ou o chat, ajustar a divisão e alternar entre
sessões sem perder rascunhos. Ao reabrir o aplicativo, a Pando recupera os
vínculos e consulta o estado das sessões antes de indicar que o trabalho acabou.

## Personalização, skills e integrações

O contexto aceita seções personalizadas e aninhadas. A pessoa e a IA podem
combinar texto, listas de verificação, tabelas, referências, anexos, decisões
e pedidos de aprovação. A Pando apresenta esses blocos com os mesmos
componentes visuais, independentemente do agente que os criou.

Por exemplo, uma skill de release pode consultar os ambientes do projeto e
criar uma seção de validação com subseções para teste, homologação e produção.
Cada ambiente pode ter verificações, observações e arquivos de qualquer tipo.
Os ambientes são dados do projeto. A pessoa pode mudar a estrutura, conferir
a origem das evidências e registrar a aprovação separadamente.

A primeira interface programática será uma **CLI local**. Skills existentes
podem orientar o agente a usá-la. A CLI deve:

- Identificar o projeto, a tarefa e a sessão de origem. Se o destino for
  ambíguo, pedir uma escolha antes de gravar.
- Expor ajuda sob demanda e consultas seletivas em JSON, evitando transmitir
  históricos completos ou binários para o modelo.
- Permitir criar e atualizar blocos em lote, vincular referências, anexar
  evidências e solicitar aprovação. Repetir o mesmo lote não deve duplicá-lo.
- Aplicar as mesmas permissões e regras da interface. Registrar a origem das
  mudanças, permitir restauração e sinalizar conflitos. Uma skill não pode
  conceder a si mesma uma aprovação humana.

O objetivo é que alterações autorizadas apareçam na tarefa sem copiar dados
entre ferramentas. O transporte pode evoluir sem mudar o modelo da tarefa.

## Cortes propostos para o MVP

- Múltiplos espaços de trabalho, colaboração e papéis de acesso.
- Base de conhecimento versionada e modelos específicos por área.
- Editor de processos, motor de execução próprio e integração simultânea com
  vários provedores. O MVP deve suportar vários chats com a primeira integração.
- Servidor MCP próprio, catálogo e editor de skills. O MVP usa as skills do agente.
- Importação de especificações e gestão de versões de artefatos.
- Avaliação automática por critério e relatórios detalhados de evidências.
- Gestão avançada de orçamento e métricas de aprendizado organizacional.

Reconsiderar cada item quando uma entrega real mostrar por que ele faz falta.

## Como validar o primeiro uso

Usar um problema real e observar se a pessoa consegue:

1. Começar um chat livre e esclarecer uma dúvida sem criar uma tarefa.
2. Explorar duas possibilidades em uma conversa, comparar os resultados
   esperados e escolher uma para detalhar.
3. Incorporar uma restrição à tarefa, abrir outro chat e confirmar que o
   agente conhece a restrição sem precisar copiar mensagens.
4. Abrir uma pendência na Home, conferir os requisitos e responder no chat
   da tarefa enquanto outra sessão continua trabalhando.
5. Preparar um ajuste sem alterar a rodada em curso. Conferir que o término
   de uma sessão isolada não encerra a tarefa.
6. Reabrir a Pando, retomar os chats, verificar os critérios, pedir um ajuste
   e aceitar a entrega após conferir o resultado.
7. Usar uma skill para adicionar verificações por ambiente e anexar uma
   evidência. Conferir a origem, repetir o lote e verificar que não houve
   duplicação nem aprovação automática.

Registrar onde foi necessário reexplicar contexto, corrigir uma associação
indevida ou procurar uma decisão no histórico. Depois de usar a entrega,
comparar a utilidade percebida com o resultado esperado.

## Próximas decisões

- Como indicar o contexto ativo quando um chat trata de várias tarefas?
- Como atualizar chats já abertos quando uma decisão muda e resolver propostas
  conflitantes sem interromper a conversa a cada edição?
- Como identificar as rodadas que compõem uma entrega e coordenar agentes
  que precisam alterar os mesmos arquivos?
- Como limitar os comandos de cada agente ao contexto autorizado e avisar a
  interface sobre alterações concorrentes?
- Como retomar o acompanhamento se a conexão cair durante uma rodada?
- Como observar se uma funcionalidade entregue foi útil sem exigir mais registros manuais?

## Stack inicial do MVP

A [prova de conceito](poc/README.md) confirmou a integração básica no Linux.
Vamos começar com um aplicativo desktop local:

| Camada | Escolha |
| --- | --- |
| Janela e interface | Electrobun 2 com WebView do sistema e React 19 |
| Linguagem e execução | TypeScript e Bun |
| Comunicação interna | RPC do Electrobun entre React e o processo Bun |
| Persistência | SQLite via `bun:sqlite` |
| Integração | `@opencode/client` no processo Bun, com o serviço local do OpenCode |

O OpenCode é a primeira integração. A linguagem do produto e a estrutura da
tarefa independem do provedor. O processo Bun mantém as credenciais fora da
interface. A Pando precisa guardar os vínculos entre projetos, chats,
sessões, tarefas e rodadas.

A prova de conceito validou a criação de uma sessão, a recepção do evento e a
consulta pelo identificador recuperado do SQLite. Ainda precisamos validar
conversas reais, sessões simultâneas, atualização do contexto pela IA,
permissões, respostas e reconexão. Bibliotecas de interface, ORM e metas de
desempenho seguem em aberto.
