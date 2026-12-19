# Plano de design do MVP — Polv (local first)

> **Acompanhamento de execução.** Este é o painel oficial dos 8 blocos de design que faltam para fechar o MVP. Outras sessões devem atualizar os status, checklists e o registro de atividade aqui.

- **Status geral:** 🟨 em andamento — Onda 0 não iniciada (0/8 blocos concluídos)
- **Criado em:** 19/12/2026
- **Última atualização:** 19/12/2026
- **Escopo:** design (DS + protótipo). O desenvolvimento começa pela fatia A (ver `DESIGN.md` › Roteiro de implementação).

## Como usar e atualizar

1. IDs **#1–#8** são estáveis; não renumerar.
2. Estados: ⬜ não iniciado · 🟨 em andamento · ⛔ bloqueado · ✅ concluído.
3. Ao iniciar um bloco: status → 🟨, resolver as decisões pendentes ligadas a ele (tabela D-xx) e registrar a decisão.
4. Ao concluir: marcar os checklists do bloco, preencher **Evidência** no painel (arquivo + versão/preview) e adicionar uma linha em **Registro de atividade**.
5. Toda gravação no OpenDesign usa a API nativa com histórico de versões; o Design System precisa terminar com auditoria **0 erros / 0 avisos**.
6. Onde salvar os entregáveis (caminhos canônicos):
   - Preview novo do DS: `preview/<nome>.html` (listado em `_ds_manifest.json`, `README.md`, `system/index.html`).
   - Regras/escopo: `DESIGN.md` (fonte de verdade do DS).
   - Demonstração interativa: `Workspace.html` no projeto `Polv · Design do produto` (avançar a versão a cada bloco concluído e anotar no registro).

## Referências fixas

| O quê | Onde |
|---|---|
| Workspace OpenDesign | `tvcdpnd26zekaj0tzizmth01` (porta 7456) |
| Projeto produto | `c88ae36b-ef08-4a79-b9a6-c8a7a79d4cc3` — `Workspace.html` **v12**; `Home.html` legado fora do MVP |
| Design System | `ds-liquen` — **v0.3**: `DESIGN.md`, `assets/tokens.*`, `colors_and_type.css`, 69 arquivos, 12 previews, auditoria 0/0 em 19/12/2026 |
| Previews de base | `preview/node-screens.html`, `preview/task-room.html`, `preview/canvas-nodes.html` |
| Auditoria | `python3 ~/.agents/skills/opendesign/scripts/contexto.py ds-liquen --auditar` |
| PRD do produto | `PRD.md` v2.2 (deste repo) |
| Plano anterior (executado) | `PLAN.md` (deste repo) |

**Decisões fechadas (v0.3):** produto = Workspace espacial; **local first, single-user**; todas as funcionalidades do Workspace entram no MVP; multi-team em tempo real fica para o futuro (fora do MVP); `Home.html` e `ui_kits/app` são legado; pt-BR no MVP com i18n preparada; escala mínima `--lq-min-*`; estados com ícone + texto + cor; 320 px sem overflow.

## Painel de acompanhamento

| # | Bloco | Onda | Status | Esforço | Destrava | Evidência (arquivo/versão) | Atualizado em |
|---|---|---|---|---|---|---|---|
| 1 | Primeira execução / onboarding | 0 | ⬜ | 2 d | Fatia A | — | — |
| 4 | Estados de sistema | 0 | ⬜ | 2 d | A–D | — | — |
| 7 | Formulário e conteúdo extremo | 0 | ⬜ | 2 d | A–D | — | — |
| 5 | Exclusão + undo | 1 | ⬜ | 1–2 d | A/B | — | — |
| 6 | Busca e Memória reais | 1 | ⬜ | 2–3 d | A | — | — |
| 2 | Nova sessão | 1 | ⬜ | 2 d | C | — | — |
| 3 | Configurações + modo escuro | 2 | ⬜ | 2–3 d | C/D | — | — |
| 8 | Kit de componentes do Workspace | paralelo | ⬜ | 4–5 d | Handoff | — | — |

**Progresso:** 0/8 concluídos · 0/8 em andamento · Onda atual: **Onda 0** · próximo passo: bloco **#1** (resolver D-01–D-03, D-10, D-13 antes de desenhar).

## Decisões pendentes

| ID | Bloco | Pergunta | Recomendação | Status |
|---|---|---|---|---|
| D-01 | #1 | Workspace local único por dispositivo (nome editável) ou múltiplos workspaces locais? | Único no MVP | aberta |
| D-02 | #1 | Onboarding em 1 tela com CTA + pular, com opção “carregar workspace de exemplo”? | Sim, 1 tela | aberta |
| D-03 | #1 | Primeiro board nasce de template (canvas livre, Kanban, Lista) ou canvas vazio? | Escolha de template em 1 passo | aberta |
| D-04 | #2 | Contexto escolhido na criação da sessão já fixa snapshot inicial? | Sim | aberta |
| D-05 | #2 | Onde o node `session` nasce no board? | Centro da viewport, com anti-colisão | aberta |
| D-06 | #2 | Agente/modelo por sessão; o que acontece se o runtime estiver ausente? | Seleção por sessão; erro no diálogo com retry | aberta |
| D-07 | #3 | Onde ficam as Configurações? | Ícone no rodapé da rail, junto ao workspace local | aberta |
| D-08 | #3 | Exportar/importar dados locais entram no MVP? | Sim (backup/reset) | aberta |
| D-09 | #3 | Validar modo escuro em todos os componentes antes de remover “proposto” do DS? | Sim, com tabela de contraste | aberta |
| D-10 | #4 | Taxonomia toast × banner × diálogo e duração do toast | Toast 6–8 s para não crítico; erro bloqueante em diálogo | aberta |
| D-11 | #5 | Quais ações confirmam × desfazem (por toast)? | Diálogo para irreversível/exclusão; undo para unlink/remoções leves | aberta |
| D-12 | #6 | Escopo da busca e formato da Memória | Busca full-text local (título+texto+tags); Memória como página da rail | aberta |
| D-13 | #7 | Limites de título/tags e regras de wrap/line-clamp | Título com wrap (sem corte) e clamp só em prévias; tags com “+N” | aberta |
| D-14 | #8 | Formato do kit de componentes | Novo `ui_kits/workspace/` interativo + README; `ui_kits/app` legado | aberta |

## Ondas e ordem

- **Onda 0 — fundação (destrava a fatia A):** #1, #4, #7 + inventário do #8. Estimativa: 4–5 dias úteis.
- **Onda 1 — fluxos (antes das fatias B/C):** #5, #6, #2. Estimativa: 5–6 dias úteis.
- **Onda 2 — configuração e consolidação:** #3 (inclui validação dark), consolidação do #8 e auditoria/revisão final. Estimativa: 4–5 dias úteis.
- **Total:** ~13–16 dias úteis de design (itens #4, #7 e #8 podem sobrepor). A ordem é de dependência; nenhum bloco está fora do MVP.

---

## Blocos detalhados

### #1 · Primeira execução / onboarding — Onda 0 · ⬜
- **Escopo:** workspace vazio (sem boards), criação do primeiro board (canvas livre, Kanban, Lista ou exemplo), primeiro node, opção “carregar workspace de exemplo”.
- **Decisões:** D-01, D-02, D-03.
- **Entregáveis:**
  - [ ] `preview/onboarding.html` no DS (estados zero → primeiro board → primeiro node)
  - [ ] Seção “Primeira execução” no `DESIGN.md`
  - [ ] Fluxo demonstrável no `Workspace.html` (próxima versão)
  - [ ] `_ds_manifest.json`, `README.md` e `system/index.html` atualizados
- **Pronto quando:** abre no estado zero com 1 CTA; cria board em ≤ 2 cliques; cria o primeiro node e ele aparece no canvas; exemplo carrega; teclado e 320 px ok.
- **Progresso:** — · **Notas:** —

### #4 · Estados de sistema — Onda 0 · ⬜
- **Escopo:** carregamento inicial (skeleton do canvas/rail), busca carregando, agente respondendo/streaming (cancelar + tentar de novo), erro local, erro de agente, offline (“dados locais continuam”), retry, vazio.
- **Decisões:** D-10.
- **Entregáveis:**
  - [ ] `preview/system-states.html` (matriz estado × componente)
  - [ ] Seção “Estados de sistema” no `DESIGN.md` (anatomia + microcopy)
  - [ ] Gatilhos de demonstração no `Workspace.html`
- **Pronto quando:** matriz aprovada; todo estado tem ícone + texto; erro nunca só por cor; foco/teclado no retry; 320/1440.
- **Progresso:** — · **Notas:** —

### #7 · Formulário e conteúdo extremo — Onda 0 · ⬜
- **Escopo:** campos (default, hover, foco, preenchido, disabled, erro + mensagem, enviando, sucesso); validação inline + resumo; limites de título/tags; overflow: títulos 80–120 caracteres, 10+ tags (“+N”), listas 50+, kanban 20+ cards/coluna, documentos 10+ seções, 50+ mensagens, tokens/números grandes.
- **Decisões:** D-13.
- **Entregáveis:**
  - [ ] Regras de truncamento/wrap no `DESIGN.md`
  - [ ] `preview/forms-extremes.html`
  - [ ] Ajustes de CSS/estrutura no `Workspace.html`
- **Pronto quando:** checklist de overflow sem clipping em 1440/390/320; todos os estados de campo visíveis; nenhum texto crítico escondido sem acesso.
- **Progresso:** — · **Notas:** —

### #5 · Exclusão + undo — Onda 1 · ⬜
- **Escopo:** inventário de ações destrutivas (excluir node/board, remover coluna/card/item, desvincular doc/chat, remover critério/contexto, resetar dados locais) e matriz **confirma / desfaz / não precisa**; diálogo de confirmação (título, consequência, ação destrutiva, cancelar, foco inicial seguro e retorno de foco); toast de undo (6–8 s).
- **Decisões:** D-11.
- **Entregáveis:**
  - [ ] `preview/confirm-undo.html` (diálogo + toast com undo + matriz)
  - [ ] Seção “Ações destrutivas e undo” no `DESIGN.md`
  - [ ] Estrutura/classes no `Workspace.html`
- **Pronto quando:** toda ação destrutiva classificada; undo funcional nas reversíveis; confirmação cobre irreversíveis; copy sem culpar.
- **Progresso:** — · **Notas:** —

### #6 · Busca e Memória reais — Onda 1 · ⬜
- **Escopo:** busca como paleta (`Ctrl+K`) com full-text em título/texto/tags, filtros por tipo/board, recentes, atalhos, estado vazio/sem resultado/erro; Memória de contextos como página real: contextos reutilizáveis, sessões e snapshots, filtros, ações (abrir node, nova sessão com contexto).
- **Decisões:** D-12.
- **Entregáveis:**
  - [ ] `preview/search-memory.html`
  - [ ] Seção “Busca e Memória” no `DESIGN.md` (atalhos e estados)
  - [ ] Tela real de Memória + busca ampliada no `Workspace.html`
- **Pronto quando:** busca abre e leva ao node só pelo teclado; estados vazios/erro; memória navegável com filtros e ações.
- **Progresso:** — · **Notas:** —

### #2 · Nova sessão — Onda 1 · ⬜
- **Escopo:** fluxo pelo rail e pela seleção de nodes: destino (board/fase) → contexto (chips com remover) → agente/modelo (runtime local) → criar. O node `session` nasce no board com snapshot inicial e abre a tela da Sessão.
- **Decisões:** D-04, D-05, D-06.
- **Entregáveis:**
  - [ ] `preview/new-session.html`
  - [ ] Seção “Nova sessão” no `DESIGN.md`
  - [ ] Diálogo/fluxo no `Workspace.html` (estados vazio, criando, erro/agente ausente)
- **Pronto quando:** criar em ≤ 3 interações pelo rail; seleção pré-preenche contexto; erro/agente ausente tratado; node aparece no board certo e abre a sessão.
- **Progresso:** — · **Notas:** —

### #3 · Configurações + modo escuro — Onda 2 · ⬜
- **Escopo:** Configurações: tema (claro/escuro/sistema), idioma (pt-BR no MVP, i18n pronta), atalhos (lista), dados locais (exportar/importar, resetar com confirmação), versão/sobre. Validação do modo escuro em todos os componentes e previews (contraste AA, foco, estados sem cor exclusiva) e remoção do “proposto / requires validation” do DS só com evidência.
- **Decisões:** D-07, D-08, D-09.
- **Entregáveis:**
  - [ ] `preview/settings.html`
  - [ ] Seção “Configurações” + tabela de contraste do dark no `DESIGN.md`
  - [ ] Toggle de tema demonstrável no `Workspace.html`
- **Pronto quando:** todos os componentes aprovados em dark; preferência persiste localmente; trocar tema não perde estado; 320 px.
- **Progresso:** — · **Notas:** —

### #8 · Kit de componentes do Workspace — paralelo · ⬜
- **Escopo:** inventário (rail/shell, boards, filtros/selects/chips, toolbar/zoom, legenda, os 9 cards de node + arestas, diálogo de foco e as 8 telas de node, Sala da task, pickers, bandejas, toasts, menus) com anatomia, tokens, variantes e estados (incluindo #4, #5 e #7).
- **Decisões:** D-14.
- **Entregáveis:**
  - [ ] Inventário de componentes (primeiro passo ainda na Onda 0)
  - [ ] `ui_kits/workspace/` (index + components + README) **ou** preview interativo equivalente
  - [ ] Seção “Componentes do Workspace” no `DESIGN.md`
  - [ ] `_ds_manifest.json` + `system/index.html` atualizados
- **Pronto quando:** todos os componentes principais cobertos com variantes/estados; dev encontra cada componente a partir do `DESIGN.md`; auditoria 0/0.
- **Progresso:** — · **Notas:** —

---

## Definição de pronto do design do MVP

- [ ] Os 8 blocos com seção correspondente no `DESIGN.md`
- [ ] Previews novos renderizando em 1440/390/320 sem erro de console nem overflow
- [ ] `Workspace.html` atualizado com os fluxos demonstráveis (primeiro uso, busca/memória, nova sessão, confirmação/undo, tema)
- [ ] Auditoria do DS em 0 erros / 0 avisos
- [ ] Revisão de acessibilidade (teclado, foco, contraste, alvos, texto alternativo)
- [ ] Decisões D-01–D-14 resolvidas/registradas; modo escuro validado

## Registro de atividade

| Data | Sessão / resumo | Blocos | Evidências | Próximo passo |
|---|---|---|---|---|
| 19/12/2026 | Plano criado a partir do diagnóstico de design (DS v0.3, Workspace v12). Nenhum bloco iniciado. | — | `DESIGN-PLAN.md` (este arquivo) | Iniciar Onda 0 pelo bloco #1; resolver D-01–D-03, D-10 e D-13 antes de desenhar. |
