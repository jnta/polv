# Liquen — PRD do MVP

**Versão 0.4 · Rascunho para discussão · 17/12/2026**

## Problema

É fácil investir tempo em funcionalidades que acabam tendo pouco uso.
A Liquen deve ajudar quem trabalha com agentes de IA a decidir o que vale
fazer, explicar o resultado esperado e acompanhar a entrega sem atualizar
o andamento à mão.

## Primeiro uso

Ao abrir um projeto, quero comparar ideias pelo resultado que espero de
cada uma. Só quero detalhar a que escolher. Depois de enviá-la ao OpenCode,
quero responder às perguntas do agente, revisar o resultado e pedir ajustes
pela própria Liquen.

## Fluxo do MVP

| Etapa | Comportamento esperado |
| --- | --- |
| 1. Criar projeto | Informo o nome e um resumo com objetivo, público e restrições. Cada projeto tem sua própria lista de ideias. |
| 2. Registrar ideia | Descrevo a ideia e o resultado esperado em uma frase. Posso salvá-la sem definir critérios de aceitação. |
| 3. Priorizar | Vejo as ideias e os resultados esperados juntos, altero a ordem manualmente e escolho qual detalhar. |
| 4. Especificar | A IA usa o resumo do projeto e a ideia para fazer perguntas e sugerir entregáveis e critérios de aceitação. Posso editar ou rejeitar as sugestões. |
| 5. Enviar | Ao clicar em **Enviar ao OpenCode**, inicio uma sessão vinculada à especificação. Também posso copiar a especificação em Markdown. |
| 6. Acompanhar | A Liquen atualiza o estado da sessão automaticamente, mostra um resumo da rodada e dá acesso à sessão. |
| 7. Responder | Quando o agente precisa de uma decisão, vejo a pergunta na Liquen e respondo por ali. A resposta segue para a mesma sessão. |
| 8. Revisar | Quando a rodada termina sem erro, a entrega vai para revisão. Posso aceitar o resultado ou pedir ajustes na mesma sessão. |

Todas as entregas usam um único modelo: **resultado esperado, entregáveis
e critérios de aceitação**. A IA adapta as perguntas ao contexto do projeto.

## Execução e decisão humana

O OpenCode executa o trabalho e mantém seus controles de permissão.
A Liquen acompanha a sessão e apresenta as decisões que exigem intervenção.

| Situação | O que a Liquen mostra |
| --- | --- |
| Agente trabalhando | Em execução |
| Agente aguardando uma resposta | Aguardando você, com a pergunta pendente |
| Rodada com erro | Falha, com o motivo disponível |
| Rodada encerrada sem erro | Em revisão, com o resumo do agente |
| Ajustes solicitados | Pedido vinculado à sessão e acompanhamento da nova rodada |
| Resultado aceito pelo usuário | Concluída |

O resumo ajuda na revisão. Só o usuário pode aceitar a entrega.

## Cortes propostos para o MVP

- Múltiplos espaços de trabalho, colaboração e papéis de acesso.
- Base de conhecimento versionada e modelos específicos por área.
- Editor de processos, motor de execução próprio e outros executores.
- Importação de especificações e gestão de versões de artefatos.
- Avaliação automática por critério e relatórios detalhados de evidências.
- Gestão avançada de orçamento e métricas de aprendizado organizacional.

Reconsiderar cada item quando uma entrega real mostrar por que ele faz falta.

## Como validar o primeiro uso

**Teste proposto:** escolher uma ideia real entre várias, detalhá-la com a IA,
enviá-la ao OpenCode, responder a uma pergunta, solicitar um ajuste e aceitar
o resultado pela Liquen. Verificar se foi preciso copiar contexto entre
ferramentas ou atualizar manualmente o estado da execução.

Esse teste verifica o fluxo. Para avaliar a qualidade da priorização,
voltar à frase de resultado esperado depois de usar a entrega e comparar
a expectativa com o que aconteceu.

## Próximas decisões

- Qual identidade visual e organização das telas facilitam comparar ideias e perceber pendências?
- Como associar cada projeto ao diretório de trabalho do OpenCode?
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

O processo Bun mantém as credenciais fora da interface. A Liquen guarda o
vínculo entre entrega e sessão para consultar o OpenCode ao reabrir.
Ainda precisamos validar a reconexão após falhas e o fluxo de perguntas,
permissões e respostas com o agente. Bibliotecas de interface, ORM e metas
de desempenho seguem em aberto.
