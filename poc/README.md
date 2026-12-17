# Diagnóstico desktop da Pando

Esta prova verifica se uma janela React consegue acompanhar uma sessão
real do OpenCode por meio do Bun. O teste usa um diretório temporário,
sem enviar prompts ao modelo nem alterar o projeto do usuário.

## Executar

Em uma sessão gráfica Linux com WebKitGTK 4.1, Bun, Hutch 0.31.0 e
OpenCode 2 instalados, execute nesta pasta:

```sh
bun install --frozen-lockfile
opencode service start
PANDO_AUTOCLOSE=1 hutch electrobun dev
```

Se o serviço já estiver ativo, pule a segunda linha. Omita `PANDO_AUTOCLOSE=1`
para manter a janela aberta. Confira o texto no terminal: o sucesso exige
`PANDO OK`, pois fechar a janela também pode encerrar o processo sem erro.

## O que foi verificado

1. A interface React pede o diagnóstico por RPC ao processo Bun.
2. Bun descobre o serviço local, assina os eventos e cria uma sessão.
3. O teste confere o ID no evento `session.created`, vincula a sessão a uma
   tarefa no SQLite e consulta o contexto depois de reabrir o banco.
4. O cliente consulta a sessão pelo ID recuperado e confere seu diretório.
5. O teste remove a sessão e o diretório temporário. A interface envia
   o texto renderizado de volta ao terminal.

Em Linux x86-64 com WebKitGTK 2.54.1, Electrobun 2.0.8 e React 19.2.4,
duas execuções de desenvolvimento retornaram:

```text
PANDO OK · OpenCode 2.6.1 · Bun 1.4.4 · SQLite
```

O X11 registrou `GLXBadWindow (code 170)` durante a inicialização.
Investigar antes de distribuir. O teste não mede uso de memória ou tempo
de inicialização e não cobre empacotamento, reinício do serviço, geração
por IA, perguntas ou permissões.

## CLI experimental para agentes e skills

Execute em `poc/` com Bun. O exemplo cria uma tarefa isolada. A janela de
diagnóstico usa outro banco temporário e testa a mesma consulta com uma sessão
real. Esta prova não instala comandos globais nem envia prompts ao agente.

```bash
export PANDO_DB="$(mktemp -d)/pando.sqlite"
export PANDO_SESSION="chat-local"
pando() { bun ./pando.ts "$@"; }
pando demo
pando context
pando apply <<'JSON'
{"sections":[
  {"id":"test","title":"Teste","checks":["Validar o conteúdo do CSV"]},
  {"id":"homol","title":"Homologação","checks":["Conferir filtros e acentos"]},
  {"id":"prod","title":"Produção","checks":["Conferir relatório publicado"]}
]}
JSON
pando export
bun test
PANDO_INSPECT=1 hutch electrobun dev
```

Uma skill pode instruir o agente a consultar `pando context`, verificar o
destino, preparar um lote e executar `pando apply` pela entrada padrão.
Use `pando attach homol caminho/do/arquivo` para salvar uma cópia de até
16 MiB e `pando evidence` para consultar os metadados. `pando export` inclui
as seções sem os arquivos. No protótipo, abra **Koreto → Exportação de
relatórios → Importar da CLI** e cole a saída.

No modo `PANDO_INSPECT=1`, a janela lê o contexto da sessão e atualiza as
seções e os metadados dos anexos a cada 1,5 segundo. Para testar, rode a CLI
em outro terminal com os mesmos valores de `PANDO_DB` e `PANDO_SESSION`.
O banco permanece no caminho de `PANDO_DB`. Use apenas dados de teste.
As variáveis selecionam o contexto e não autenticam o agente. A prova cobre
apenas adição de seções simples, leitura e anexos. A atualização por eventos,
as permissões por sessão e a restauração de versões ainda estão pendentes.
