verified_sha: 4da0944f81a2a9ebf18efa1065d1c7dde6546fbb
fix_pass_sha: b9d6d808e3bc91ab3bba488e45017559e028cc27

# Review — Polv Workspace MVP (plan `.specs/features/workspace-mvp/plan.md`)

Verdict: **FAIL — does not yet deliver the plan faithfully.** The plan's core
behaviour is largely present and the Rust/TS/static gates pass, but eight
probe-confirmed defects (stale Kanban references after node deletion, missing
task-acceptance invariant in `polv-core`, phase nodes allowed outside bounds,
required boolean form fields submitted unchecked, usage silently reported as
zero when `/api/stats` fails, stale preferences resurrected after
`load_example`, token estimate never updated on edit, and the `related`
relation neither shown nor filterable) are real behavioural breaches. In
addition, the screens differ extensively from the binding captures
(especially onboarding, canvas/board surfaces, roadmap content, focus
dialogs/containers, mobile board layout and task-room mobile header/tabs).

Environment and method: running app on the current HEAD with a throwaway DB
`/tmp/polv-review/db/review.sqlite` and sandbox root `/tmp/polv-review/sandboxes`
(mock OpenCode `127.0.0.1:4199`, dev server `4174`, Vite `1420`); every
capture state was reached in the browser at the capture's own viewport size,
screenshotted and its accessibility tree compared with the capture's
`.aria.yml`. Probes used separate throwaway DB/server copies under
`/tmp/polv-review/` (`probe.sqlite` on `:4175`, `usage-probe.sqlite` on `:4176`
with a throwaway mock on `:4233`) and the scratch mock for the form probe.
No repository files other than this `review.md` were changed. All probe
scripts/logs are under `/tmp/polv-review/`.

## Findings

### Probe-confirmed problems

1. **Deleting a node leaves dangling Kanban references (`delete_node`).**
   Input (throwaway server `:4175`, example workspace):
   `POST /__ipc/workspace_delete_node {"id":"rm-observability"}` -> `ok:true`;
   then `workspace_load`: `kanban-fluxo.columns[0].refs` is still
   `["rm-observability","rm-runbook"]` while `rm-observability` no longer
   exists. The Kanban UI then renders a ghost card labelled with the raw id
   and its remove/open actions point at a missing node. This violates
   criterion 30 / Must-never "remover ... não apaga o node referenciado"
   cleanup (list items are converted, Kanban refs are not).

2. **Task acceptance invariant is absent from `polv-core` (only the UI button
   blocks it).** Input (`:4175`, example workspace):
   `POST /__ipc/workspace_update_node {"id":"task-checkout","patch":{"state":"done","needs":false,"impediment":null},"bumpVersion":true}`
   -> `ok:true`; task returned with `state:"done"`, `impediment:null`,
   `criteria:[{checked:false}, {checked:false}]` even though it had an
   impediment and pending criteria. Criterion 39 / Must-never requires the
   invariant in `polv-core`, not only disabled UI actions.

3. **Phase nodes can be stored outside the phase/board bounds.** Input
   (`:4175`): `POST /__ipc/workspace_move_nodes {"moves":[{"id":"rm-contracts","x":-500,"y":-500}]}`
   -> `ok:true`, node persisted at `x:-500,y:-500`. `onNodeDragStop` in
   `CanvasView.tsx` explicitly skips clamping when `orig.board === "phase"`,
   and `move_nodes`/`update_node` accept any coordinates. Criterion 13 says
   dragging must respect board/phase limits (verified input `x:-5000,y:-5000`
   through `workspace_update_node` also accepted).

4. **Required boolean fields in OpenCode forms pass unchecked.** Input
   (mock configured with form `Dados do pedido` fields
   `aceite:boolean required` + `nome:string required`; browser probe
   `/tmp/polv-review/probe-boolean.mjs`): entered only `Nome="Ana"`, left
   `Aceite os termos` unchecked, clicked `Responder`. Output: form card
   disappeared, no alert, mock received
   `POST /form/{id}/reply {"answer":{"aceite":false,"nome":"Ana"}}`, and the
   collected `task` message became
   `Formulário respondido: {"aceite":false,"nome":"Ana"}`. `AskCard.tsx`
   initialises booleans to `false` and only rejects `undefined`, so a
   required consent checkbox is silently satisfied with `false`.

5. **Usage silently misreported as zero when `session/stats` fails.** Input
   (throwaway mock `:4233`: `/usage/limits` returns 200 with monthly 40%,
   `/session/stats` returns HTTP 500; `:4176` `integrations_check`). Output:
   `usageError: null`, `usage.limits` populated, `usage.stats: null`. The UI's
   `parseUsage` treats missing stats tokens as 0 and shows "0 tokens usados
   neste ciclo · 40% do limite mensal" with no inline error/retry, contrary to
   criterion 47 ("falha de API SHALL mostrar erro inline + retry");
   `polv-agents/src/lib.rs::usage_data` swallows `session_stats` with `.ok()`.

6. **Preferences survive `workspace_load_example` and reappear on reload
   (response and DB disagree).** Input (`:4175`):
   `workspace_set_preference {"key":"railCollapsed","value":"1"}` then
   `workspace_load_example` -> response `preferences: {}`; then
   `workspace_load` -> `preferences: {"railCollapsed":"1"}`. `save_on_conn`
   never deletes stale `meta(pref:*)` rows, so the returned snapshot (and the
   expanded rail) is contradicted after reload; `workspace_import` has the
   same stale-preference path (export does not carry preferences).

7. **Token estimate never updates when content is edited.** Input (`:4175`):
   `workspace_update_node {"id":"note-research","patch":{"text":"<2000 words, 16000 chars>"},"bumpVersion":true}`
   -> `version:2`, `tokens:320` (unchanged); checklist/context/session token
   sums and snapshot tokens stay stale. Criterion 19 requires the token
   estimate to update on edit; new nodes also always receive fixed
   `tokens` values.

8. **`relacionado` relation is created but never rendered or filterable.**
   Input (browser probe `/tmp/polv-review/probe-related3.mjs`):
   `workspace_create_edge {"from":"note-research","to":"doc-prd","kind":"related"}`
   -> `ok:true`, edge persisted; Checkout view legend buttons are
   `["contexto","referência","depende de","produz","avalia"]` (no
   `relacionado`) and `.react-flow__edge` count stays 7 (the new edge is not
   drawn). `REL_ORDER`/default `relationFilter` omit `"related"`; criterion 11
   requires all 6 relations with legend filtering.

### Capture inventory (one table per capture)

Legend: **same** = matches capture (within rendering tolerance); **differs** =
running screen shows something else, described in the last column. An
"approved" note means the difference is required by the plan itself
(AD-004/AD-008/AD-009 or a criterion), so it is noted, not counted.

#### captures/onboarding-welcome.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Cream canvas `#F5EDE3` + 18px dot grid | same | — |
| Plum "polv" logo top-left at 32,22 | differs | Logo sits in left column at ~105,225 (centered vertically), not page top-left |
| Workspace name pill top-right ("Workspace local ✎") | differs | Plain text button under logo at ~105,290; no pill/border/top-right placement |
| Eyebrow "Seu workspace local" | differs | Absent |
| Serif heading "Comece pelo seu próximo objetivo." (2 lines, ~48px) | differs | Larger (~64px) at x=105,y=258; different line break/position |
| Body paragraph (3 lines, max ~390px) | differs | 2 lines, wider column; different wrapping/position |
| Primary button "Criar meu primeiro board →" | differs | Stacked beside secondary in one row (not full-width column), ~229px, no arrow; focus ring shown |
| Secondary button "Carregar workspace de exemplo" | differs | Sits to the right of primary; different width/position |
| "Pular por agora" underlined link | differs | Plain ghost button text, no underline |
| Local-first shield note | same | Text/icon present (slightly different icon size) |
| Illustration framed board (436×360 rounded frame) | differs | No outer frame; three cards scattered/rotated at different coordinates/styles |
| Card 1 Nota "Pesquisa com usuários / 4 entrevistas · v1" | differs | "Pesquisa de checkout" + quote text |
| Card 2 Contexto with bullets and "2 fontes · ≈ 960 tokens" | differs | "Redesenho do checkout / 2 fontes · ≈ 960 tokens", no bullets |
| Card 3 Task with progress bar and "Em revisão / Resumo do pedido com frete / 2 de 3 critérios" | differs | "Checkout em uma etapa" with progress bar and "Em execução · Precisa de você" |
| Skip link "Ir para o canvas" | differs | Absent from onboarding DOM |
| Live `status` region | differs | Absent |
| All content fits 900px | same | Fits without scroll |

#### captures/onboarding-welcome-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Logo top-left + workspace pill top-right | differs | Logo top-left; workspace name + pencil appears below logo on the left, no pill |
| Eyebrow "Seu workspace local" | differs | Absent |
| Heading 2 lines, body 3 lines | same | Same copy and approximate wrapping |
| Primary button full-width with "→" and focus ring | differs | Full-width dark button without arrow |
| Secondary button full-width | same | Present full-width |
| Underlined "Pular por agora" | differs | Plain text button |
| Local-first note | same | Present |
| Framed illustration with 3 cards stacked (all fit by 829px) | differs | Cards not in a panel; only Note + Context visible, Task card starts below fold (clipped at 844) |
| Dot grid / cream background | same | — |
| No horizontal page overflow | same | `scrollWidth == innerWidth` |

#### captures/onboarding-welcome-320.png (320×720)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Top row logo + workspace pill | differs | Logo + workspace text/pencil below left; no pill |
| Eyebrow "Seu workspace local" | differs | Absent |
| Heading/body copy | same | Same copy (wraps to 3/4 lines) |
| Primary full-width button with arrow | differs | Full-width button, no arrow |
| Secondary full-width | same | — |
| Underlined skip link | differs | Plain text button |
| Shield note | same | Present |
| Framed illustration, Note + Context + start of Task | differs | No frame; Note starts at y≈582 vs y≈478, only Note + start of Context fit in 720px |
| No horizontal overflow | same | `scrollWidth == innerWidth` |

#### captures/onboarding-board-dialog.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Dim overlay over onboarding | same | Overlay present (background onboarding itself differs as above) |
| Dialog 576px wide, centered | same | 576px wide, centered |
| Dialog height/position (450px, y=210) | differs | 594px tall, y=153 |
| Header purple icon tile with note icon | differs | No header icon tile |
| Title "Crie seu primeiro board" + description | same | Same copy |
| Close X button | same | — |
| Label "Nome do board", pre-filled "Meu primeiro board", selected, focus ring | same | Same value/selection/focus ring |
| Hint "Você pode renomear depois..." | same | — |
| "Ponto de partida" label | same | — |
| Three template cards in 3-column grid with icons, radio/check circles, titles and descriptions | differs | Three full-width stacked rows with radio circles only, no icons; shorter different descriptions ("Board vazio para organizar nodes livremente.", etc.) |
| Footer "Voltar" and "Criar board" buttons | differs | Same labels/placement but "Criar board" adds a check icon |
| Modal cream/white surface and border-radius 16 | same | White surface, radius 16 |

#### captures/workspace-global.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Plum rail 248px, logo, nav items, active lavender "Visão global" | same | Same colors/width/active pill |
| Rail "BOARDS" count badge "3" | differs | No count next to BOARDS |
| Rail "Estados do sistema" button | differs (approved AD-008) | Removed |
| Rail board buttons accessible names "Abrir board ..." | differs | Accessible names are just board names |
| Rail "Novo board" dashed button | differs | Plain rail row without dashed border |
| Filter bar quick chips/counts 3,3,12,2 | same | Counts 3,3,12,2 |
| Filter bar node count "21 nodes" | differs | Shows "24 nodes" |
| Filter bar "Limpar" button absent when unfiltered | differs | "Limpar" always shown |
| Canvas cream + dot grid | same | — |
| Boards drawn directly on canvas (no white board panel) | differs | Each board rendered as large white rounded panel with border/shadow |
| Global zoom 47% | differs | 46% |
| Checkout board header "Projeto · Board 01", meta "10 nodes 2 sessão ao vivo 1 impedimento" | differs | "Projeto · Board", meta "10 nodes · 7 relações" |
| Roadmap header "Template · Roadmap · schema v1", meta "3 fases 9 entregáveis 2 impedimentos" | differs | "Template · Roadmap de 3 fases", meta "3 fases · 9 entregáveis" |
| Organização header "Template · Board 03" | differs | "Template · Board" |
| Board actions only "Abrir board" | differs | "Abrir board" + trash "Excluir board" added to each canvas board |
| Node card sizes/spacing/typography | differs | Cards are bigger/taller with wider padding and different content clamps |
| Roadmap phases content (status pills, tags, per-task impediment line, phase note card) | differs | Compact tasks with small state text, no tags, no per-task impediment text, no phase-note card |
| Kanban/List preview inside Organização board | differs | No progress bar, no checkbox icons, single-line list rows |
| Edge arrows/labels | same | Edges visible with same 5 relation kinds |
| Bottom legend / tool dock / zoom dock | differs | Same controls but legend accessible name "Legenda de relações" (capture "Mostrar ou ocultar relações"); related omitted in both |
| All 3 boards fit in 900px with bottom margin | differs | Organização board extends to viewport bottom (bottom edge clipped) |

#### captures/board-checkout.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Rail (width/color/logo/nav/active Checkout) | differs | Same except missing BOARDS count, missing Estados (approved AD-008), board aria labels, plain Novo board (as global) |
| Filter bar counts 2,1,4,1 and "10 nodes" | same | Same counts/size |
| Filter bar extra "Limpar" | differs | "Limpar" shown though unfiltered |
| Canvas cream + dot grid, board floating (no white panel) | differs | Board drawn inside large white rounded panel (x≈290..1290) |
| Zoom 73% | differs | 78% |
| Board header kicker "Projeto · Board 01", title, desc, Excluir board; no meta line | differs | Kicker "Projeto · Board", adds meta "10 nodes · 7 relações" |
| Note card (beige, fold, serif title, 3 tags + "+4", source) | differs | Card larger with different padding/fold; tags and "+4" placement differ; title/card height differ |
| Document card (serif title, "Documento v2", excerpt, tags) | differs | Title rendered bold sans; larger card/padding; meta/excerpt spacing differ |
| Context card (purple, bullets, "2 fontes · ≈ 960 tokens", tags) | differs | Same content concept but different sizing/row heights/typography |
| Session cards (lavender, "Ao vivo", bubbles, composer, tags) | differs | Larger cards, different bubble/avatar/composer styling and clipping |
| Task cards (kicker icon, status badge, impediment, goal, criteria count, Abrir sala, tags) | differs | Larger/bolder title, different border radius/padding/metadata spacing |
| Approval card (orange border, seal, title/desc/requester/tags) | differs | Same content, different size/padding/border tint |
| Artifact card (preview bars, mini card, "Frete / Antes de pagar", meta, tags) | differs | Preview bars/colors and spacing differ; meta/tags sizing differs |
| Edges with labels/styles/arrows | same | Relation line styles/labels visible |
| Selection bar | same | Absent when nothing selected |
| All 10 nodes fit in window | same | All nodes visible within 900px, though panel and layout differ |

#### captures/board-checkout-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Plum topbar 48px: menu, logo, "Checkout" title | differs | 56px topbar, same elements, larger vertical padding |
| Filter bar one horizontal row (quick chips scroll, clipped at right) | differs | Wraps to 4 rows (quick chips 2 lines + "Todas as tags" + "Todos os tipos" + Limpar + "10 nodes") |
| Tag filter hidden on narrow | differs | Tag select shown |
| Board title + readable nodes directly on cream canvas (2-column layout) | differs | Whole 1160px board auto-fitted inside white panel at 31% zoom; nodes tiny/unreadable; large empty area above board |
| Note/Document/Task card text sizes | differs | Nodes rendered at ~31% (font ~3-4px) vs readable cards in capture |
| Node pan/scroll reachability | differs | Canvas can pan but starts as a tiny full-board overview, not the captured framing |
| Legend bottom row with 5 items | differs | Legend clipped after "produz" by viewport/dock |
| Tool dock/zoom controls | differs | Zoom pill "31%" and dark tool dock overlap legend at bottom; capture framing differs |
| No horizontal page overflow | same | `scrollWidth == innerWidth` |

#### captures/board-checkout-320.png (320×720)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Topbar 48px with menu/logo/title | differs | 56px topbar |
| Filter bar one clipped horizontal row (Tudo, Precisa de você 2, Impedidos…) | differs | Wrapped 5-row filter area including tag/type selects and Limpar |
| Board title at ~y=95, readable 2-column nodes | differs | Board starts ~y=390 as tiny white panel at 26% zoom; ~300px blank canvas above |
| Readable card text/cards | differs | ~26% scale, text unreadable |
| Legend + dock controls bottom | differs | Legend clipped, zoom pill "26%" + tool dock overlapped/partly below viewport |
| No horizontal overflow | same | `scrollWidth == innerWidth` |

#### captures/board-roadmap.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Rail/shell | differs | Same rail discrepancies as board-checkout |
| Filter counts 1,2,8,1 and "9 nodes" | differs | Counts 0,0,0,0 and "0 nodes" |
| Phase filter combobox "Todas as fases" | differs | Absent |
| Filtering hides non-matching roadmap deliverables | differs | Filters do nothing to roadmap tasks (`baseScopeNodes` empty for roadmap board) |
| Canvas cream + floating board (no white panel) | differs | White rounded panel frame with border |
| Zoom 85% | differs | 91% |
| Header kicker "Template · Roadmap · schema v1", title, desc, only Excluir board | differs | Kicker "Template · Roadmap de 3 fases", adds Abrir board button and "3 fases · 9 entregáveis" meta |
| Three phase columns (bordered cards, icon+label, name, goal, progress bar, "1 de 3 aceitas", red impediment pill) | differs | Columns without progress bar/icon; meta text "1/3 aceitos 1 impedimentos 4 nodes", "1 impedimentos" styling/spacing different |
| Deliverable rows with status pill, title, tags, inline red "Impedida · …" | differs | Only title + small state text; no tags; impediment text missing on rows |
| Phase 2 "Conciliação de pagamentos" shows impediment "Depende de modelo de idempotência" | differs | Row only shows "Em planejamento" |
| Phase note block "Nota da fase / Decisão · Webhooks idempotentes / …" (all 3 phases) | differs | Not rendered at all |
| Phase footer buttons "+ Entregável" (left) and "Abrir canvas →" (right) | differs | Reversed order: "Abrir canvas" left, "+ Entregável" right, no arrow |
| All 3 phases fit with margins | differs | Columns/frame bottom clipped/meets viewport bottom behind legend |

#### captures/board-organizacao.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Rail/shell | differs | Same rail discrepancies |
| Filter counts 0,0,0,0 and "2 nodes" | same | Same counts |
| Extra "Limpar" | differs | Always shown |
| Board floating on cream | differs | White rounded panel frame |
| Zoom 96% | differs | 95% |
| Header kicker "Template · Board 03", meta "2 nodes" | differs | Kicker "Template · Board", meta "2 nodes · 0 relações" |
| Kanban card header/tags "coordenação kanban" | same | Same content/layout (minor spacing) |
| Kanban columns/cards (checkbox tile + "TASK", title, impediment; dashed "+ Card") | differs | Cards show title + "Task" + visible X, no checkbox tile; "+ Card" plain text without dashed border; column/card heights differ |
| List card progress bar "1 de 4 itens" | differs | No progress bar |
| List row checked state (struck title, checkbox check + doc icon, type below title) | differs | Single-line title + type right + X; checked title not struck through/layout different |
| List footer ("Adicionar item..." + "+ Item", then "Vincular node" below) | differs | Adds "Novo item" label, button says "Item" without plus, "Vincular node" sits beside input, no separate link row below |
| Expand buttons top-right | same | Same expand affordance |

#### captures/focus-note.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Background canvas/board | differs | Shows selected-node toolbar "1 selecionados / Nova sessão / Criar contexto / Relacionar / Limpar" and white board panel behind overlay |
| Dialog header "Nota · Checkout", delete, close | differs | Delete button accessible name is "Excluir" (capture "Excluir nota: Pesquisa de checkout") |
| Dialog size/position 576×386 at y=252 | differs | 576×635 at y=132 |
| Title "Pesquisa de checkout" + "20/120 caracteres" | same | Same text/counter; title size/position slightly shifted |
| Text content quote | same | Same text |
| Textarea height/blank space | differs | Much taller blank text area |
| Tags row (7 small chips on one line) | differs | Adds "Tags" label and large bordered tag editor; chips 7 wrap to 2 lines and include "Adicionar tag e Enter..." input |
| Meta "≈ 320 tokens · versão 1 · Entrevistas · 5 participantes" | same | Same text (vertical position lower) |
| Explanation paragraph "As edições são salvas..." | same | Same text/wrap |
| Modal surface radius/size | differs | Same width/radius but taller |

#### captures/focus-document.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Background canvas/board | differs | Selection bar "1 selecionados ..." visible; white board panel |
| Header "Documento · Checkout" / delete / close | differs | Delete accessible name "Excluir" instead of "Excluir documento: PRD · ..." |
| Dialog 736px wide, y=260 | same | 736px wide, y=265 |
| Meta "Documento · v2 · ≈ 640 tokens" | differs | Appends "· versão 2" |
| Document body paper (white inset card with border) | differs | Full-width white body with top/bottom dividers, no inset card border |
| Sections "Problema / Resultado esperado / Fora do escopo" | same | Same headings/paragraphs/text |
| Tags chips "checkout produto" | same | Same chips |
| Delete/close controls styling | same | Same placement/icons |

#### captures/focus-context.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Background/overlay | differs | Selection bar visible behind overlay; white board panel |
| Header/delete/close | differs | Delete accessible name "Excluir" (capture "Excluir contexto: ...") |
| Dialog 576px wide | same | 576px wide (height 331 vs capture ~330) |
| Title + stat "2 fontes · ≈ 960 tokens" | same | Same text (bold split differs structurally, visual close) |
| Description "Este Context guarda referências..." | same | Same text/wrapping |
| Reference rows (48px rounded cards with bullet, strong title, "nota · ≈ 320 tokens", X) | differs | Rows 40px with doc/note icon, title button, only type label "Nota"/"Documento" (no token estimate per item, no bullet) |
| Tag "checkout" | same | Same chip |
| Estimate note "Estimativa informativa..." | same | Same text/icon |

#### captures/focus-session.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Background/overlay | differs | Selection bar visible; white board panel |
| Header/delete/close | differs | Delete accessible name "Excluir" (capture "Excluir sessão de agente: ...") |
| Dialog 960px wide, y=112, h=680 | differs | 960px wide, y=181, h=539 |
| Sidebar background lavender `#F0EAFE` | differs | Warm cream `#FAF6F0` |
| Sidebar heading/stat layout | differs | Heading and "2 fontes · ≈ 960 tokens" share one row and wrap; capture stacks stat below heading |
| Context item rows with "nota · ≈ 320 tokens" / "documento · ≈ 640 tokens" | differs | Only titles are shown; per-item type/token metadata omitted |
| Snapshot box "Snapshot ativo · ≈ 960 tokens / Versões fixadas..." | differs | Present with same text but positioned lower in a shorter dialog; sidebar spacing differs |
| Chat bubbles/avatars (dark plum assistant tile, lavender user tile) | differs | Assistant avatar is white outlined tile; user avatar is dark plum; bubble widths/positions differ |
| Header title/tags/status "Ao vivo" | same | Same content/placement |
| Composer + send icon | same | Same control/label (vertical position differs with dialog height) |

#### captures/focus-approval.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Background/overlay | differs | Selection bar visible; white board panel |
| Header/delete/close | differs | Delete accessible name "Excluir" (capture "Excluir aprovação: ...") |
| Dialog 544px wide, y=271, h=360 | same | 544px wide, y=268, h=364 |
| Kicker "Aguardando decisão" | same | Same icon/text/color |
| Title/description/meta/tags | same | Same copy/layout |
| Buttons "Pedir ajustes / Aprovar" | same | Same labels/icons/placement |
| Footer note "A aprovação registra..." | same | Same text (2 lines) |

#### captures/focus-artifact.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Background/overlay | differs | Selection bar visible; white board panel |
| Header/delete/close | differs | Delete accessible name "Excluir" (capture "Excluir artefato: ...") |
| Dialog 800px wide, y=273, h=360 | differs | 800px wide, y=211, h=479 |
| Left preview frame (cream inset panel, grey bars, white mini-card, Frete/Total rows) | differs | White bordered panel with mauve/orange bars, different mini-card/row layout and larger height |
| Title/meta/context text | same | Same copy |
| Tags "checkout protótipo" inline side-by-side chips | differs | Stacked full-width lavender bars (TagRow inside `<dl>` block) |
| "Abrir aprovação vinculada" button | same | Same dark full-width button, lower position due taller dialog |

#### captures/focus-kanban.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Background/overlay | differs | Selection bar visible; white board panel |
| Header/delete/close | differs | Delete accessible name "Excluir" instead of "Excluir kanban: ..." |
| Dialog 1024px wide, y=252, h≈450 | differs | 1024px wide, y=111, h=679 |
| Title "Fluxo de entregas" once with kicker above | differs | Large editable title at top plus a second duplicate kicker/title inside Kanban body |
| Tag chips + counter right of heading | differs | Adds large "Tags" editor box with removable chips and input |
| Columns/cards (column header "A fazer 2" + X, cards with checkbox tile + "TASK" + title, dashed "+ Card") | differs | "A fazer" / count split, cards title + "Task" + X, no checkbox tile, plain "+ Card" without dashed border; taller cards |
| Impediment line on "Checkout em uma etapa" | same | Present |
| Footer "Nova coluna" / "Arraste cards..." | differs | "+ Nova coluna" text; same hint; spacing differs |

#### captures/focus-list.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Background/overlay | differs | Selection bar visible; white board panel |
| Header/delete/close | differs | Delete accessible name "Excluir" instead of "Excluir lista: ..." |
| Dialog 960px wide, y=225, h≈450 | differs | 960px wide, y=111, h=679 |
| Duplicate heading issue | differs | Editable large title + duplicate Lista kicker/title below |
| Progress bar "1 de 4 itens" | differs | Absent |
| Large Tags editor vs capture inline chips | differs | Adds "Tags" box with chips + input |
| Rows (checkbox, icon tile, struck checked title, type under title, X) | differs | Single-line title, type on right, no strike-through, different spacing |
| Form ("Adicionar item..." + "+ Item", "Vincular node" below) | differs | "Novo item" label above, "Item" button without plus, "Vincular node" beside input |

#### captures/task-room.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Room size 1280×792 at x=80,y=56 | differs | 1344×837 at x=48,y=32 |
| Header title/status/Excluir/fullscreen/close | differs | State badge lacks play icon; title/badge spacing differs |
| Impediment red bar | same | Same copy/icon/red border |
| Left panel uppercase heading vs capture "Contexto da task" | differs | "CONTEXTO DA TASK" uppercase; capture mixed case |
| Goal block (flat on cream) | differs | White bordered rounded card |
| Document list row (flat, meta, X) | differs | White bordered card; remove X not visibly drawn in screenshot |
| Criteria rows (flat list rows, checkbox + text, X on right) | differs | Each criterion in a white bordered card; remove X not visibly drawn |
| Add criterion input + "+ Adicionar" | same | Same control/placement |
| Footer reason + buttons | differs | Reason below buttons; capture reason left/bottom; spacing differs |
| Right panel tabs + link/plus actions | differs | Tab underline present but link/plus action icons not visibly drawn at right of tab bar |
| Chat bubbles/avatars (dark assistant tile, lavender user tile) | differs | Assistant avatar white outlined tile, user tile dark plum; bubble sizes differ |
| Tray "Contexto desta conversa / 2 fontes · ≈ 960 tokens / Expandir" | same | Same header content/placement |
| Composer input + send | same | Same |

#### captures/task-room-reader.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Shared room geometry/header/right panel | differs | Same deltas as task-room (larger room, header icon, avatars, action icons) |
| Back link "← Contexto da task" | differs (spec-approved) | "← Voltar ao Contexto" (criterion 40 mandates "Voltar ao Contexto") |
| Reader document on inset white card with border | differs | Flat white pane without card border/padding |
| Editar button (top right) | same | Same secondary button with pencil |
| Document meta/title/sections/tags | same | Same content |
| Chat panel remains active at right | same | Present |

#### captures/task-room-390.png (390×844)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Full-screen room, white body | same | Full-screen, white body |
| Header: title + purple-outlined "Excluir" pill + close; state with icon on next row; impediment bar | differs | Title + inline state badge (no icon), plain text Excluir with trash, extra fullscreen button, close X; impediment bar with icon |
| Mobile tabs underline style with icon + label + count badge | differs | Dark-purple filled active segment + outlined inactive segment; count plain "1", no underline |
| Context section/goal card/docs/criteria | differs | Uppercase heading, white bordered goal/doc/criterion cards, no visible X on docs/criteria |
| Footer reason + buttons | differs | Buttons right-aligned stacked above reason text; capture reason above/left |
| Fits 844px without horizontal overflow | same | `scrollWidth == innerWidth`; footer visible |

#### captures/task-room-320.png (320×720)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Header compact layout (title + pill Excluir, state row, impediment bar) | differs | Title wraps with inline state badge, plain Excluir + extra fullscreen icon; impediment text wraps to 2 lines |
| Underline tabs with count badge | differs | Filled dark-purple segmented tabs, no count badge |
| Context/goal/docs/criteria | differs | Same white-card/uppercase/no-X differences as 390 |
| Criteria add form | differs | Input full width with "+ Adicionar" below (capture has input full width then centered "+ Adicionar" below too — same concept, spacing differs) |
| Footer buttons/reason | differs | Buttons stacked right with reason below; capture reason above buttons |
| No horizontal overflow | same | `scrollWidth == innerWidth` |

#### captures/confirm-delete-node.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Background focus note + overlay | differs | Background note dialog taller; selection bar and white board panel visible |
| Confirm dialog 480×224 centered | same | 480×224 at x=480,y=338 |
| Warning icon tile (red outline square on white) | differs | Filled pink rounded tile without outline |
| Title "Excluir a nota ...?" + description | same | Same copy |
| "Esta ação não pode ser desfeita." band (pink bg, red text, alert icon) | differs | Neutral mauve/grey band, muted text, no alert icon |
| "Manter nota" secondary (focused) + "Excluir nota" danger | differs | Same labels/order but danger button adds trash icon |
| Close X | same | Same |

#### captures/undo-toast.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Organização board state (0 de 3, remaining 3 items) | same | After removing PRD item: Lista 0 de 3 itens with Resumo/Pesquisa/Confirmar |
| Background board/cards/list styling | differs | Same white panel/dashed/progress/checkbox layout differences as board-organizacao/focus-list |
| Toast dark plum bar at bottom-center, height ~36, radius ~8, ~94px above bottom | differs | Toast ~24px above bottom (overlaps legend/tool dock), taller (~padding 10px 14px, radius 12), text/button larger spacing |
| Toast copy "Item removido da lista. O node vinculado permanece no board." | same | Same text |
| "Desfazer" button with refresh icon and thin outline | same | Same label/icon/border style |
| Does not steal focus | same | No focus shift observed |

#### captures/search-palette.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Dialog 660×589 at x=390,y=155 | differs | 704×623 at x=368,y=139 |
| Header title/description/close | same | Same copy/controls |
| Search combobox focused with purple ring | same | Same input/focus |
| Type/board filter selects + "24 nodes" count | same | Same labels/count |
| Result list rows (~88px cards with border, title/meta) | differs | ~72px rows; 8 rows visible instead of ~6 |
| Option icon (plain small icon) | differs | Icon inside 30px rounded grey tile |
| Selected row lavender highlight | same | Same highlight |
| Snapshot meta text "Sessão de agente · Checkout · snapshot ativo" | differs | Missing space: "Checkout· snapshot ativo" |
| Footer keyboard hints ↑/↓/Enter/Esc/Ctrl K | same | Same content/keys (vertical position differs) |
| Background canvas/board | differs | White board panel + selection? (board surface differs as above) |

#### captures/memory-page.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Rail/shell | differs | Same rail discrepancies (BOARDS count missing, Estados removed approved, gear active tile missing) |
| Heading "Memória" focused with 2px purple focus ring | differs | Heading has `outline:none`; no visible focus ring |
| Subtitle + stats "1 contexto 2 sessões 1 com snapshot" | same | Same copy/placement |
| Filter bar 48px high (input ~32px) | differs | Filter bar ~68px high with taller search input/padding |
| Search placeholder/label/board select/checkbox/Limpar | same | Same controls/labels |
| Section "CONTEXTOS REUTILIZÁVEIS" card + row + buttons | differs | Same contents/layout (slightly different padding/vertical positions) |
| Section "SESSÕES E SNAPSHOTS" rows/metas/buttons | same | Same contents/labels |
| Canvas/filter bar hidden on Memory | same | Hidden |
| Fits 900px without scroll | same | Fits |

#### captures/new-session-wizard.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Dialog 700px wide at y=295 | differs | 672px wide at y=298 |
| Header purple icon tile/title/description/close | same | Same content and layout |
| Step chips "1 Destino / 2 Contexto / 3 Agente e nome" | same | Same labels/active state |
| "Board ou fase de destino" label + select "Checkout" with purple focus ring | differs | Same label/value but select has default grey border, no visible focus ring; no control receives initial focus on step 1 |
| Hint paragraph | same | Same text/wrap |
| "Cancelar" secondary + "Continuar" primary | same | Same labels/placement |
| Background board/canvas | differs | White board panel/selection deltas |

#### captures/settings-page.png (1440×900)

| Thing drawn | Result | Running screen shows instead |
| --- | --- | --- |
| Rail/shell (active gear highlighted tile, BOARDS 3, Estados removed) | differs | Gear has no visible active tile; missing BOARDS count; Estados removed (approved AD-008); plain Novo board |
| Page aside heading/subtitle/back button/index | same | Same copy/controls, but outer sheet starts x=632 vs capture x=556 (narrower/wider gutter) |
| "Integrações" section harness rows OC/CC/CX, "Conectado"/"Não encontrado" | same | Same names/marks/status copy |
| Usage panel header/cycle/tokens/verdict/bar/marker | differs (approved AD-004/criterion 47) | Real mock values: "Ciclo 19 nov–19 dez 2026 · renova em 31 dez 2026", "1,5 mil tokens usados neste ciclo · 55% do limite mensal", "Dentro do limite projetado" (capture had fictitious 5,40 mi / 8,00 mi / 68% / "dados de exemplo") |
| Usage panel windows/budgets/stats rows ("Janela móvel", "Semanal", "Mensal", "Orçamento", sessions/prompts/cost) | differs (approved criterion 47) | Present (extra real data rows); capture only has 5 lines |
| Progress bar thickness/colors | differs | Thicker ~6px bar with different fill length (55%) and marker |
| "Verificação local" + "Verificar novamente" | same | Same controls/placement |
| "Idioma" section | same | Same copy/controls, but lower on page (y≈764 vs y≈598) because usage panel is taller |
| What fits in 900px (capture shows through "Dados locais / Exportar backup") | differs | Viewport cuts at the top of the "Idioma da interface" value; "Dados locais" is below fold |
| About content (v0.1.0 / DS v0.4) | differs (approved AD-009) | Below fold; app code uses 0.1.0 and DS v0.4 instead of capture v23 |

## Notes

- Static gates rerun on HEAD: `cargo fmt --check`, `cargo clippy -j 2 --workspace --all-targets -- -D warnings`, `cargo test -j 2 --workspace` (all passing), `tsc --noEmit`, `biome check .` (1 info: deprecated `recommended` config), `vitest run` (17/17 passed). Playwright e2e was not rerun to avoid writing outside `/tmp/polv-review` (its config uses `/tmp/polv-e2e.sqlite` and `/tmp/polv-e2e-sandboxes`).
- Packaging artefact exists: `.deb` data.tar lists `/usr/bin/polv`, AppImage `Polv.AppDir/usr/bin/polv` executes and prints `polv 0.1.0`; `tauri.conf.json` has minWidth 320 and restrictive CSP. App GUI binary/AppRun PATH were not launched interactively.
- `runtime_check` calls only `/api/info` and `/api/model`; criterion 43 also names `/api/session` (mock has no list endpoint; no list call in agent adapter).
- Wizard step 1 has no `data-step-focus` element (dropdown lacks trigger ref) and step 2 has none when context is empty; initial focus on those steps is unset (criterion 42 managed focus).
- Memory page `h1 { outline: none }` removes the visible focus ring; onboarding has no skip link and no live status region unlike capture.
- `SearchPalette` stores up to 5 recents in `localStorage` (`polv.searchRecent`) and workspace reset does not clear them (criterion 48 "limpar dados/preferências locais").
- `import_workspace` validates boards/nodes shapes but not that `node.board=="phase"` has an existing phase, nor edge endpoints/scope/duplicates; on import old agent tables (`agent_*`) and stale `pref:*` meta rows are not cleared (preferences part probe-confirmed).
- `resolve_active_ids`/isolation looks correct for task/standalone fingerprints, excluded context, sandbox path and deny-all-except-question policy; however `agent_runs` (PK local_session), `current_remote_id`, and pending asks on the shared session node are not scoped per Task, so the same chat open in two Tasks can show/reply to the latest run's ask from another scope.
- `reconcile_sessions` returns unchanged snapshot when OpenCode config is absent; a reload while the service is stopped leaves `typing:true`/polling until service returns, with no error shown.
- `send_message` with `updateContext:true` writes the new snapshot and context notice before the remote call succeeds; a persistent failure still leaves snapshot advanced.
- `update_snapshot` reads and rewrites the entire snapshot without a transaction spanning load+save; dev server handles requests on separate threads, so concurrent writes can lose an update (code read; not probed).
- Cross-board edges get scope `"global"` in `create_edge`, but `CanvasView` only draws edges whose scope matches a board/phase id, so cross-board relations persist but never appear in any view.
- `delete_node` also leaves remote-session mappings/runs/remote OpenCode session for a deleted session node (stale rows/server session).
- `RoadmapBoardNodeView` slices deliverables to 4 per phase and ignores filters; quick counts are 0 on roadmap (capture inventory rows).
- `update_node` patches are generic (`state`, approval decision, etc.) with no core transition/approval invariant; approval correctness relies on UI actions only (probe #2 demonstrates the same path accepts a forbidden task acceptance).
- Many visible strings remain hard-coded in components (`"node"/"nodes"`, `"fonte"/"fontes"`, `"coluna"/"colunas"`, `"itens"`, `"contexto"/"contextos"`, `"Enviando…"`, `"Criando…"`, default node titles in `lib.rs`), and CSS/code strings (`"ui.8px-10px"`, `"ui.v0-groupreset"` etc.) live in the i18n catalog; criterion 53 requires stable keys with no visible loose strings.
- CLI `demo` is an extra command outside the Landing contract; `apply/attach/evidence/export` only touch `cli_*` tables that the app snapshot never displays, so "alterações feitas pela CLI aparecem no app" is only meaningful via `demo`; CLI tests pass and `POLV_DB`/exit codes/16 MiB/atomic conflict behave as specified.
- Capture `focus-kanban`/`focus-list` show tag chips inline; app uses full `TagsEditor` (editable) and keeps tags in sync; the persisted version bump on tag edits works.
- Toast duration/role/one-at-a-time/undo-replacement and confirm-dialog focus return work as coded; capture differences are visual only.
