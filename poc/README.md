# Diagnóstico desktop da Liquen

Esta prova verifica se uma janela React consegue acompanhar uma sessão
real do OpenCode por meio do Bun. O teste usa um diretório temporário,
sem enviar prompts ao modelo nem alterar o projeto do usuário.

## Executar

Em uma sessão gráfica Linux com WebKitGTK 4.1, Bun, Hutch 0.31.0 e
OpenCode 2 instalados, execute nesta pasta:

```sh
bun install --frozen-lockfile
opencode service start
LIQUEN_AUTOCLOSE=1 hutch electrobun dev
```

Se o serviço já estiver ativo, pule a segunda linha. Omita `LIQUEN_AUTOCLOSE=1`
para manter a janela aberta. Confira o texto no terminal: o sucesso exige
`LIQUEN OK`, pois fechar a janela também pode encerrar o processo sem erro.

## O que foi verificado

1. A interface React pede o diagnóstico por RPC ao processo Bun.
2. Bun descobre o serviço local, assina os eventos e cria uma sessão.
3. O teste confere o ID no evento `session.created`, salva o ID no SQLite,
   fecha o banco e o reabre em modo de leitura.
4. O cliente consulta a sessão pelo ID recuperado e confere seu diretório.
5. O teste remove a sessão e o diretório temporário. A interface envia
   o texto renderizado de volta ao terminal.

Em Linux x86-64 com WebKitGTK 2.54.1, Electrobun 2.0.8 e React 19.2.4,
duas execuções de desenvolvimento retornaram:

```text
LIQUEN OK · OpenCode 2.6.1 · Bun 1.4.4 · SQLite
```

O X11 registrou `GLXBadWindow (code 170)` durante a inicialização.
Investigar antes de distribuir. O teste não mede uso de memória ou tempo
de inicialização e não cobre empacotamento, reinício do serviço, geração
por IA, perguntas ou permissões.
