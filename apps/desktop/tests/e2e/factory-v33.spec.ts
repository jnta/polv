import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
}

async function loadWorkspace(request: import("@playwright/test").APIRequestContext) {
  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  return (await res.json()).data;
}

async function noOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ request }) => {
  await request.post("http://127.0.0.1:4199/__mock/reset", { data: {} }).catch(() => {});
  await seedExample(request);
});

async function writePracticeFactory(root: string) {
  await mkdir(join(root, "lines", "a", "workers", "foreman"), { recursive: true });
  await mkdir(join(root, "lines", "a", "automations", "revisao"), { recursive: true });
  await mkdir(join(root, "lines", "b", "workers", "foreman"), { recursive: true });
  await writeFile(
    join(root, "polv-factory.yaml"),
    [
      "schemaVersion: 1",
      'name: "Fábrica Prática"',
      "lines:",
      "  - id: linha-a",
      '    name: "Linha A"',
      "    path: lines/a",
      "  - id: linha-b",
      '    name: "Linha B"',
      "    path: lines/b",
      "",
    ].join("\n"),
  );
  await writeFile(
    join(root, "lines", "a", "factory.yaml"),
    [
      'schemaVersion: "0.2.0"',
      'name: "Linha A"',
      "description: Linha com gate real.",
      "repositories: []",
      "workerDefaults: {}",
      "blueprint:",
      "  worker: foreman",
      "  start:",
      "    to: triagem",
      "  stages:",
      "    triagem:",
      "      displayName: Triagem",
      "      description: Classifique a solicitação.",
      "      worker: foreman",
      "      prompt: |",
      "        Classifique a solicitação recebida.",
      "      to: build",
      "    build:",
      "      displayName: Construir",
      "      description: Construa a entrega e pare no gate.",
      "      worker: foreman",
      "      prompt: |",
      "        Construa a entrega solicitada.",
      "      gates:",
      "        Aprovar escopo:",
      "          prompt: Aprovar o escopo proposto para a entrega?",
      "          outputs: Sim ou não, com justificativa.",
      "      to: end",
      "",
    ].join("\n"),
  );
  await writeFile(
    join(root, "lines", "a", "workers", "foreman", "worker.md"),
    [
      "---",
      "workerRole: foreman",
      "description: Coordena a linha A",
      "---",
      "Você coordena a linha A e entrega o resultado.",
      "",
    ].join("\n"),
  );
  await writeFile(
    join(root, "lines", "a", "automations", "revisao", "automation.md"),
    [
      "---",
      "displayName: Revisão diária",
      "enabled: true",
      "stage: triagem",
      "triggers:",
      "  - provider: schedule",
      "    event: cron_fired",
      "    schedule:",
      '      cron: "0 9 * * 1-5"',
      "---",
      "Revise as pendências abertas e prepare o resumo diário.",
      "",
    ].join("\n"),
  );
  await writeFile(
    join(root, "lines", "b", "factory.yaml"),
    [
      'schemaVersion: "0.2.0"',
      'name: "Linha B"',
      "description: Linha alternativa.",
      "repositories: []",
      "workerDefaults: {}",
      "blueprint:",
      "  worker: foreman",
      "  start:",
      "    to: build",
      "  stages:",
      "    build:",
      "      displayName: Entregar",
      "      description: Entregue pela linha B.",
      "      worker: foreman",
      "      prompt: |",
      "        Entregue o resultado pela linha B.",
      "      to: end",
      "",
    ].join("\n"),
  );
  await writeFile(
    join(root, "lines", "b", "workers", "foreman", "worker.md"),
    [
      "---",
      "workerRole: foreman",
      "description: Coordena a linha B",
      "---",
      "Você coordena a linha B e entrega o resultado.",
      "",
    ].join("\n"),
  );
}

async function registerPracticeFactory(page: import("@playwright/test").Page, root: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Fábrica", exact: true }).click();
  await page.getByRole("button", { name: "Abrir pasta" }).click();
  const dialog = page.getByRole("dialog", { name: "Abrir pasta" });
  await dialog.getByLabel("Caminho da pasta").fill(root);
  await dialog.getByRole("button", { name: "Vincular pasta" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Fábrica Prática", exact: true })).toBeVisible();
}

test("S5 definição OFS canvas-first, recursos, métricas reais e ações sem executar", async ({
  page,
  request,
}) => {
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto("/");
  await page.getByRole("button", { name: "Fábrica", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Fábrica", level: 1 })).toBeVisible();
  await expect(page.getByText("Sua fábrica começa pela primeira linha OFS")).toBeVisible();
  await expect(page.getByText("Fábrica de Produto")).toHaveCount(0);
  await expect(page.getByText("Fábrica de Suporte")).toHaveCount(0);

  await page.getByRole("button", { name: "Nova fábrica" }).click();
  const newDialog = page.getByRole("dialog", { name: "Nova fábrica" });
  await expect(newDialog).toBeVisible();
  await expect(
    newDialog.getByText("Cria uma pasta OFS padrão com uma linha mínima executável."),
  ).toBeVisible();
  await expect(
    newDialog.getByText("A pasta fica em ~/.local/share/polv/factories/."),
  ).toBeVisible();
  await newDialog.getByRole("button", { name: "Criar fábrica" }).click();
  await expect(newDialog.getByRole("alert")).toHaveText(
    "Informe o nome da fábrica para continuar.",
  );
  await expect(newDialog.getByLabel("Nome da fábrica")).toBeFocused();
  await newDialog.getByLabel("Nome da fábrica").fill("Fábrica E2E");
  await newDialog.getByRole("button", { name: "Criar fábrica" }).click();
  await expect(newDialog).toHaveCount(0);

  await expect(page.getByRole("button", { name: "Fábrica E2E", exact: true })).toBeVisible();
  await expect(page.getByRole("tablist", { name: "Linha de produção" })).toBeVisible();
  const viewTabs = page.getByRole("tablist", { name: "Definição da linha" });
  await expect(viewTabs.getByRole("tab")).toHaveText([
    "Blueprint",
    "Arquivos",
    "Recursos",
    "Métricas",
  ]);
  await expect(viewTabs.getByRole("tab", { name: "Blueprint" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByText("Executável localmente").first()).toBeVisible();
  await expect(page.getByText("Nenhuma instância em board")).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar execução" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nova ordem" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Responder gate" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Cancelar ordem|Repetir estágio/ })).toHaveCount(0);

  await expect(page.getByRole("region", { name: /Blueprint da Fábrica E2E/ })).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Blueprint da linha, percorra para os lados" }),
  ).toBeVisible();
  await expect(page.locator(".react-flow__node", { hasText: "Construir" }).first()).toBeVisible();
  await expect(page.getByText(/config [0-9a-f]{8}/)).toBeVisible();
  await expect(page.getByText("condicional")).toBeVisible();
  await expect(page.getByText("gate depois do estágio")).toBeVisible();
  const inspector = page.getByRole("complementary", { name: "Detalhes do estágio Construir" });
  await expect(inspector.getByRole("heading", { name: "Construir", level: 2 })).toBeVisible();
  await expect(inspector.getByText("Prompt")).toBeVisible();
  await expect(inspector.getByText("Worker")).toBeVisible();
  await expect(inspector.getByText("foreman")).toBeVisible();
  await expect(
    inspector.getByRole("button", { name: "Abrir este estágio no arquivo OFS" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Ver arquivo OFS" })).toBeVisible();
  await expect(page.getByText("Não executável localmente")).toHaveCount(0);

  await viewTabs.getByRole("tab", { name: "Recursos" }).click();
  await expect(page.getByRole("heading", { name: "Recursos da linha", level: 2 })).toBeVisible();
  await expect(page.getByText("Quem executa e o que dispara ordens nesta linha.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Workers", level: 3 })).toBeVisible();
  await expect(page.getByText("Nenhuma automação declarada.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Avisos da linha", level: 3 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar execução" })).toHaveCount(0);

  await viewTabs.getByRole("tab", { name: "Métricas" }).click();
  await expect(page.getByRole("heading", { name: "Métricas", level: 2 })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Linha", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "De", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Até", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Atualizar métricas" }).click();
  await expect(page.getByText("Ordens", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Taxa de conclusão")).toBeVisible();
  await expect(page.getByText("Espera média em gate")).toBeVisible();
  await expect(page.getByText("Retentativas").first()).toBeVisible();
  await expect(
    page.getByText(
      "Indisponível — o OpenCode não expõe tokens/custo por sessão nesta integração. Nada é estimado.",
    ),
  ).toBeVisible();
  await expect(page.getByText("Sem dados no período selecionado.").first()).toBeVisible();

  await page.getByRole("button", { name: "Ações da fábrica" }).click();
  const actions = page.getByRole("menu", { name: "Ações da fábrica" });
  await expect(actions.getByRole("menuitem", { name: "Nova fábrica" })).toBeVisible();
  await expect(actions.getByRole("menuitem", { name: "Abrir pasta" })).toBeVisible();
  await expect(actions.getByRole("menuitem", { name: "Remover vínculo" })).toBeVisible();
  const concurrency = actions.getByLabel("Execuções simultâneas (global)");
  await expect(concurrency).toHaveValue("1");
  await concurrency.fill("9");
  await concurrency.press("Enter");
  await expect(actions.getByRole("alert")).toHaveText("Use um número inteiro de 1 a 8.");
  let snapshot = await loadWorkspace(request);
  expect(snapshot.preferences.factoryMaxConcurrentRuns).toBeUndefined();
  await concurrency.fill("2");
  await concurrency.press("Enter");
  await expect(page.getByText("Execuções simultâneas globais salvas: 2.")).toBeVisible();
  snapshot = await loadWorkspace(request);
  expect(snapshot.preferences.factoryMaxConcurrentRuns).toBe("2");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Fábrica E2E", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Fábricas no workspace" });
  await expect(menu).toBeVisible();
  const item = menu.getByRole("menuitemradio");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("Fábrica E2E");
  await expect(item).toContainText("/tmp/polv-e2e-factories/");
  await expect(item).toContainText("1 linha · válida · sem instância");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Ações da fábrica" }).click();
  await page.getByRole("menuitem", { name: "Abrir pasta" }).click();
  const openDialog = page.getByRole("dialog", { name: "Abrir pasta" });
  await expect(openDialog).toBeVisible();
  await expect(
    openDialog.getByText(
      "Vincule uma pasta existente com arquivos OFS. Nada é movido nem copiado.",
    ),
  ).toBeVisible();
  await expect(
    openDialog.getByText("A pasta precisa conter factory.yaml ou polv-factory.yaml."),
  ).toBeVisible();
  await openDialog.getByRole("button", { name: "Vincular pasta" }).click();
  await expect(openDialog.getByRole("alert")).toHaveText(
    "Informe o caminho da pasta para continuar.",
  );
  await openDialog.getByLabel("Caminho da pasta").fill("/caminho/que/nao/existe/polv");
  await openDialog.getByRole("button", { name: "Vincular pasta" }).click();
  await expect(openDialog.getByRole("alert")).toContainText(/past|pasta|encontrad|inválid/i);
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: "Blueprint" }).click();
  await page.getByRole("button", { name: "Ver arquivo OFS" }).click();
  await expect(viewTabs.getByRole("tab", { name: "Arquivos" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: "Blueprint" }).click();
  await noOverflow(page);
  await page.setViewportSize({ width: 320, height: 720 });
  await noOverflow(page);
  await expect(page.getByRole("tab", { name: "Métricas" })).toBeVisible();

  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    serious.map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
  expect(consoleErrors).toEqual([]);

  const res = await request.post("http://127.0.0.1:4174/__ipc/factory_list", { data: {} });
  const list = (await res.json()).data.factories as Array<{ path: string; name: string }>;
  expect(list).toHaveLength(1);
  const factoryPath = list[0].path;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Ações da fábrica" }).click();
  await page.getByRole("menuitem", { name: "Remover vínculo" }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText("Remover vínculo com a fábrica?");
  await confirm.getByRole("button", { name: "Remover vínculo" }).click();
  await expect(page.getByText("Vínculo com a fábrica removido.")).toBeVisible();
  await expect(page.getByText("Sua fábrica começa pela primeira linha OFS")).toBeVisible();
  const fs = await import("node:fs");
  expect(fs.existsSync(join(factoryPath, "polv-factory.yaml"))).toBe(true);
});

test("S5 pasta registrada mostra avisos, bloqueios, automação real e layout mobile", async ({
  page,
}) => {
  const root = await mkdtemp(join(tmpdir(), "polv-ofs-"));
  try {
    await mkdir(join(root, "workers", "foreman"), { recursive: true });
    await mkdir(join(root, "automations", "revisao"), { recursive: true });
    await mkdir(join(root, "scorers", "codigo"), { recursive: true });
    await writeFile(
      join(root, "factory.yaml"),
      [
        'schemaVersion: "0.2.0"',
        'name: "Fábrica com avisos"',
        "description: Linha real registrada.",
        "repositories:",
        "  - https://example.com/repo",
        "workerDefaults: {}",
        "blueprint:",
        "  worker: foreman",
        "  start:",
        "    to: build",
        "  stages:",
        "    build:",
        "      displayName: Construir",
        "      description: Execute a solicitação recebida e entregue o resultado.",
        "      worker: foreman",
        "      prompt: |",
        "        Execute a solicitação recebida, registre o resultado final e encerre com um resumo objetivo.",
        "      to: end",
        "",
      ].join("\n"),
    );
    await writeFile(
      join(root, "workers", "foreman", "worker.md"),
      [
        "---",
        "workerRole: foreman",
        "description: Coordena a linha de produção",
        "---",
        "Você coordena a linha e registra o resultado final.",
        "",
      ].join("\n"),
    );
    await writeFile(
      join(root, "automations", "revisao", "automation.md"),
      [
        "---",
        "displayName: Revisão diária",
        "enabled: true",
        "stage: build",
        "triggers:",
        "  - provider: schedule",
        "    event: cron_fired",
        "    schedule:",
        '      cron: "0 9 * * 1-5"',
        "---",
        "Revise as pendências abertas e prepare o resumo diário.",
        "",
      ].join("\n"),
    );
    await writeFile(
      join(root, "scorers", "codigo", "scorer.md"),
      [
        "---",
        "name: codigo",
        "description: Avalia o código entregue",
        "stages:",
        "  - build",
        "passingScore: 0.7",
        "labels:",
        "  - value: ok",
        "    score: 1",
        "  - value: ruim",
        "    score: 0",
        "---",
        "Avalie se o código compila e resolve a solicitação.",
        "",
      ].join("\n"),
    );

    await page.goto("/");
    await page.getByRole("button", { name: "Fábrica", exact: true }).click();
    await page.getByRole("button", { name: "Abrir pasta" }).click();
    const dialog = page.getByRole("dialog", { name: "Abrir pasta" });
    await dialog.getByLabel("Caminho da pasta").fill(root);
    await dialog.getByRole("button", { name: "Vincular pasta" }).click();
    await expect(dialog).toHaveCount(0);

    await expect(
      page.getByRole("button", { name: "Fábrica com avisos", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Não executável localmente").first()).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "Não executável localmente" }),
    ).toContainText("repositories");
    await page.getByRole("button", { name: /^\d+ avisos?$/ }).click();
    const pop = page.getByText("Avisos da linha").last();
    await expect(pop).toBeVisible();
    await expect(page.getByText(/scorers\/codigo\/scorer\.md/).first()).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("tab", { name: "Recursos" }).click();
    await expect(page.getByText("foreman", { exact: true })).toBeVisible();
    await expect(page.getByText("Revisão diária")).toBeVisible();
    await expect(page.getByText("ativa", { exact: true })).toBeVisible();
    await expect(page.getByText(/agenda 0 9 \* \* 1-5/)).toBeVisible();
    await expect(page.getByText(/estágio: build/)).toBeVisible();
    await expect(
      page.getByText("Revise as pendências abertas e prepare o resumo diário."),
    ).toBeVisible();
    await expect(page.getByText(/scorers\/codigo\/scorer\.md/).first()).toBeVisible();
    await expect(page.getByText("avaliação automática por scorers")).toBeVisible();
    await expect(page.getByRole("button", { name: "Iniciar execução" })).toHaveCount(0);

    await page.getByRole("tab", { name: "Blueprint" }).click();
    await expect(page.getByRole("button", { name: /Construir/ }).first()).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await noOverflow(page);
    await page.setViewportSize({ width: 320, height: 720 });
    await noOverflow(page);
    await page.getByRole("tab", { name: "Recursos" }).click();
    await noOverflow(page);
    await page.getByRole("tab", { name: "Métricas" }).click();
    await noOverflow(page);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("S6 instância no board e Sala priorizam gate, ordem real, ajustes e vínculos", async ({
  page,
  request,
}) => {
  const root = await mkdtemp(join(tmpdir(), "polv-practice-"));
  try {
    await writePracticeFactory(root);
    const snapshot = await loadWorkspace(request);
    const boards = Object.values(snapshot.boards) as Array<{ id: string; name: string }>;
    const checkout = boards.find((board) => board.name === "Checkout");
    expect(checkout).toBeTruthy();
    if (!checkout) return;

    await registerPracticeFactory(page, root);
    await page.getByRole("button", { name: "Ações da fábrica" }).click();
    await page.getByRole("menuitem", { name: "Adicionar instância ao board" }).click();
    const instanceDialog = page.getByRole("dialog", { name: "Adicionar instância ao board" });
    await instanceDialog.locator("select").selectOption(checkout.id);
    await instanceDialog.getByLabel("Nome da instância").fill("Operação Prática");
    await instanceDialog.getByRole("button", { name: "Adicionar ao board" }).click();
    await expect(page.getByText(/Instância “Operação Prática” adicionada ao board/)).toBeVisible();

    const node = page.locator(".polvNode", { hasText: "Operação Prática" });
    await expect(node).toBeVisible();
    await expect(node.getByText("Operação Prática", { exact: true }).first()).toBeVisible();
    await expect(node.getByRole("button", { name: "Linha A", exact: true })).toBeVisible();
    await expect(node.getByText(/Fábrica Prática/)).toBeVisible();
    await expect(node.getByText(/config [0-9a-f]{8}/)).toBeVisible();
    await expect(node.getByRole("button", { name: "Abrir Sala", exact: true })).toBeVisible();
    await expect(node.getByText("Fila", { exact: true }).first()).toBeVisible();
    await expect(node.getByText("Triagem", { exact: true }).first()).toBeVisible();
    await expect(node.getByText("Construir", { exact: true }).first()).toBeVisible();
    await expect(node.getByText("Encerradas", { exact: true })).toBeVisible();
    await expect(node.getByText("Concluídas: 0")).toBeVisible();
    await expect(node.getByText("Canceladas: 0")).toBeVisible();

    await node.getByRole("button", { name: "Abrir Sala", exact: true }).click();
    const room = page.getByRole("dialog", { name: "Operação Prática" });
    await expect(room).toBeVisible();
    await expect(room.getByRole("button", { name: "Linha A", exact: true })).toBeVisible();
    await expect(room.getByText(/Fábrica Prática/)).toBeVisible();
    await expect(room.getByText(/config [0-9a-f]{8}/)).toBeVisible();
    await expect(room.getByText("0 ativas")).toBeVisible();
    await expect(room.getByRole("button", { name: "Nova ordem" }).first()).toBeEnabled();
    await expect(room.getByRole("button", { name: "Fechar Sala da Fábrica" })).toBeVisible();
    await expect(room.getByRole("tab", { name: "Estações" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(room.getByRole("tab", { name: "Ajustes da instância" })).toBeVisible();
    await expect(room.getByRole("complementary", { name: "Ordem selecionada" })).toBeVisible();
    await expect(room.getByRole("heading", { name: "Nenhuma ordem", level: 3 })).toBeVisible();
    await expect(room.getByText("Fila vazia")).toBeVisible();
    await expect(room.getByText("Sem ordens").first()).toBeVisible();

    await room.getByRole("button", { name: "Nova ordem" }).first().click();
    await room.getByLabel("Solicitação da execução").fill("Criar entrega com gate");
    await room
      .getByLabel("Task vinculada (opcional)")
      .selectOption({ label: "Checkout em uma etapa" });
    await room.getByRole("button", { name: "Criar ordem" }).click();
    await expect(page.getByText("Ordem criada.")).toBeVisible();
    await expect(room.getByText("Aguardando seu gate · Aprovar escopo").first()).toBeVisible({
      timeout: 15_000,
    });
    const inspector = room.getByRole("complementary", { name: "Ordem selecionada" });
    await expect(inspector.getByText("Aguardando gate")).toBeVisible();
    await expect(inspector.getByText("Aprovar escopo", { exact: true })).toBeVisible();
    await expect(inspector.getByText("Aprovar o escopo proposto para a entrega?")).toBeVisible();
    await expect(
      inspector.getByText("Resposta esperada: Sim ou não, com justificativa."),
    ).toBeVisible();
    await expect(
      inspector.getByText("Resposta esperada: Sim ou não, com justificativa."),
    ).toBeVisible();
    const answer = inspector.getByLabel("Sua resposta");
    await expect(answer).toHaveAttribute("placeholder", "Responda para liberar a execução…");
    await expect(inspector.getByRole("button", { name: "Responder gate" })).toBeDisabled();
    await expect(inspector.getByRole("button", { name: "Cancelar ordem" })).toBeVisible();
    await expect(inspector.getByText("Detalhes da ordem")).toBeVisible();
    await expect(inspector.getByText(/Config da ordem:/)).toBeHidden();
    await answer.fill("Sim, escopo aprovado");
    await inspector.getByRole("button", { name: "Responder gate" }).click();
    await expect(room.getByText("Concluída", { exact: true }).first()).toBeVisible({
      timeout: 15_000,
    });
    await inspector.getByText("Detalhes da ordem").click();
    await expect(inspector.getByText(/Config da ordem:/)).toBeVisible();
    await expect(inspector.getByText("Percurso")).toBeVisible();
    await expect(inspector.getByText(/Task:.*Checkout em uma etapa/)).toBeVisible();

    const reconciled = await request
      .post("http://127.0.0.1:4174/__ipc/factory_reconcile", { data: {} })
      .then((res) => res.json());
    const run = reconciled.data.runs.find(
      (item: { run: { instanceNodeId: string } }) => item.run.instanceNodeId,
    );
    expect(run.run.status).toBe("succeeded");
    expect(run.run.taskNodeId).toBeTruthy();
    const originalLineId = run.run.lineId as string;
    const originalConfigHash = run.run.configHash as string;
    expect(originalLineId).toBeTruthy();
    expect(originalConfigHash).toBeTruthy();

    await room.getByRole("tab", { name: "Ajustes da instância" }).click();
    await expect(room.getByText("Instância", { exact: true })).toBeVisible();
    await expect(room.getByText(/Operação Prática · Linha A · Fábrica Prática/)).toBeVisible();
    const nameInput = room.getByLabel("Nome da instância");
    await expect(nameInput).toHaveValue("Operação Prática");
    const lineSelect = room.getByLabel("Linha de produção");
    await expect(lineSelect.locator("option")).toHaveText(["Linha A", "Linha B"]);
    await expect(room.getByText("Trocar a linha afeta apenas novas ordens.")).toBeVisible();
    await expect(room.getByLabel("Prompt padrão")).toHaveValue("");
    const contextGroup = room.getByRole("group", { name: "Contexto inicial do board" });
    const contextChecks = contextGroup.getByRole("checkbox");
    expect(await contextChecks.count()).toBeGreaterThan(0);
    await contextChecks.first().check();
    const automationsGroup = room.getByRole("group", { name: "Automações da linha" });
    const automation = automationsGroup.getByRole("checkbox", {
      name: /Revisão diária · agenda 0 9 \* \* 1-5/,
    });
    await expect(automation).toBeChecked();
    await automation.uncheck();
    await nameInput.fill("Operação Ajustada");
    await lineSelect.selectOption({ label: "Linha B" });
    await expect(room.getByLabel("Prompt padrão")).toHaveValue("");
    await room.getByLabel("Prompt padrão").fill("Planeje a entrega pela linha B.");
    await room.getByRole("button", { name: "Salvar ajustes" }).click();
    await expect(page.getByText("Ajustes da instância salvos.")).toBeVisible();
    const roomRenamed = page.getByRole("dialog", { name: "Operação Ajustada" });
    await expect(roomRenamed.getByRole("heading", { name: "Operação Ajustada" })).toBeVisible();
    await expect(roomRenamed.getByRole("button", { name: "Linha B", exact: true })).toBeVisible();

    const afterSave = await loadWorkspace(request);
    const savedNode = afterSave.nodes.find(
      (item: { id: string; type: string; title: string }) =>
        item.type === "factory" && item.title === "Operação Ajustada",
    );
    expect(savedNode.lineId).toBe("linha-b");
    expect(savedNode.defaultPrompt).toBe("Planeje a entrega pela linha B.");
    expect(savedNode.automations.revisao).toBe(false);
    const contexts = afterSave.nodes.filter(
      (item: { id: string; board: string; type: string }) =>
        item.board === checkout.id && !["factory", "task", "approval"].includes(item.type),
    );
    expect(contexts.length).toBeGreaterThan(0);
    const reconciledAfter = await request
      .post("http://127.0.0.1:4174/__ipc/factory_reconcile", { data: {} })
      .then((res) => res.json());
    const unchangedRun = reconciledAfter.data.runs.find(
      (item: { run: { id: string } }) => item.run.id === run.run.id,
    );
    expect(unchangedRun.run.lineId).toBe(originalLineId);
    expect(unchangedRun.run.configHash).toBe(originalConfigHash);

    await roomRenamed.getByRole("tab", { name: "Estações" }).click();
    await roomRenamed.getByText("Detalhes da ordem").click();
    await roomRenamed.getByRole("button", { name: "Checkout em uma etapa", exact: true }).click();
    await expect(roomRenamed).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: /Checkout em uma etapa/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);

    const nodeAfter = page.locator(".polvNode", { hasText: "Operação Ajustada" });
    await expect(nodeAfter).toBeVisible();
    await expect(nodeAfter.getByRole("button", { name: "Linha B", exact: true })).toBeVisible();
    await nodeAfter.getByRole("button", { name: "Abrir Sala", exact: true }).click();
    const room2 = page.getByRole("dialog", { name: "Operação Ajustada" });
    await expect(room2).toBeVisible();
    await room2.getByRole("button", { name: "Linha B", exact: true }).click();
    await expect(room2).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Fábrica Prática", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: /Blueprint da Linha B/ })).toBeVisible();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("S6 Sala sem linha, cancelar, repetir e mobile sem overflow", async ({ page, request }) => {
  const snapshot = await loadWorkspace(request);
  const boards = Object.values(snapshot.boards) as Array<{ id: string; name: string }>;
  const checkout = boards.find((board) => board.name === "Checkout");
  expect(checkout).toBeTruthy();
  if (!checkout) return;

  await request.post("http://127.0.0.1:4174/__ipc/workspace_create_node", {
    data: {
      kind: "factory",
      board: checkout.id,
      title: "Instância sem linha",
      x: 80,
      y: 80,
      w: 900,
      h: 400,
      factoryId: "factory-inexistente",
      lineId: "",
    },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const missingNode = page.locator(".polvNode", { hasText: "Instância sem linha" });
  await expect(missingNode).toBeVisible();
  await expect(missingNode.getByText("Definição indisponível").first()).toBeVisible();
  await missingNode.getByRole("button", { name: "Abrir Sala", exact: true }).click();
  const missingRoom = page.getByRole("dialog", { name: "Instância sem linha" });
  await expect(missingRoom).toBeVisible();
  await expect(missingRoom.getByText("Não vinculada")).toBeVisible();
  await expect(
    missingRoom.getByText("Vincule uma linha OFS válida para criar ordens.").first(),
  ).toBeVisible();
  await expect(missingRoom.getByRole("button", { name: "Nova ordem" }).first()).toBeDisabled();
  await expect(
    missingRoom.getByRole("heading", { name: "Definição indisponível", level: 3 }),
  ).toBeVisible();
  await expect(missingRoom.getByText("Fila vazia")).toHaveCount(0);
  await missingRoom.getByRole("button", { name: "Fechar Sala da Fábrica" }).click();
  await expect(missingRoom).toHaveCount(0);
  await expect(missingNode.getByRole("button", { name: "Abrir Sala", exact: true })).toBeFocused();

  const root = await mkdtemp(join(tmpdir(), "polv-commands-"));
  try {
    await writePracticeFactory(root);
    await registerPracticeFactory(page, root);
    await page.getByRole("button", { name: "Ações da fábrica" }).click();
    await page.getByRole("menuitem", { name: "Adicionar instância ao board" }).click();
    const instanceDialog = page.getByRole("dialog", { name: "Adicionar instância ao board" });
    await instanceDialog.locator("select").selectOption(checkout.id);
    await instanceDialog.getByLabel("Nome da instância").fill("Operação Comandos");
    await instanceDialog.getByRole("button", { name: "Adicionar ao board" }).click();
    await expect(page.getByText(/Instância “Operação Comandos” adicionada ao board/)).toBeVisible();
    const node = page.locator(".polvNode", { hasText: "Operação Comandos" });
    await node.getByRole("button", { name: "Abrir Sala", exact: true }).click();
    const room = page.getByRole("dialog", { name: "Operação Comandos" });
    await expect(room).toBeVisible();
    const inspector = room.getByRole("complementary", { name: "Ordem selecionada" });

    await request.post("http://127.0.0.1:4199/__mock/config", { data: { delayMs: 3000 } });
    await room.getByRole("button", { name: "Nova ordem" }).first().click();
    await room.getByLabel("Solicitação da execução").fill("Ordem que será cancelada");
    await room.getByRole("button", { name: "Criar ordem" }).click();
    await expect(inspector.getByRole("button", { name: "Cancelar ordem" })).toBeVisible({
      timeout: 10_000,
    });
    await inspector.getByRole("button", { name: "Cancelar ordem" }).click();
    await expect(room.getByText("Canceladas: 1")).toBeVisible({ timeout: 10_000 });
    let reconciled = await request
      .post("http://127.0.0.1:4174/__ipc/factory_reconcile", { data: {} })
      .then((res) => res.json());
    const cancelled = reconciled.data.runs.find(
      (item: { run: { prompt: string } }) => item.run.prompt === "Ordem que será cancelada",
    );
    expect(cancelled.run.status).toBe("cancelled");

    await request.post("http://127.0.0.1:4199/__mock/reset", { data: {} });
    await request.post("http://127.0.0.1:4199/__mock/config", { data: { failPrompt: true } });
    await room.getByRole("button", { name: "Nova ordem" }).first().click();
    await room.getByLabel("Solicitação da execução").fill("Ordem que falha e repete");
    await room.getByRole("button", { name: "Criar ordem" }).click();
    await expect(inspector.getByRole("button", { name: "Repetir estágio" })).toBeVisible({
      timeout: 15_000,
    });
    reconciled = await request
      .post("http://127.0.0.1:4174/__ipc/factory_reconcile", { data: {} })
      .then((res) => res.json());
    const failed = reconciled.data.runs.find(
      (item: { run: { prompt: string } }) => item.run.prompt === "Ordem que falha e repete",
    );
    expect(failed.run.status).toBe("failed");
    await request.post("http://127.0.0.1:4199/__mock/reset", { data: {} });
    await inspector.getByRole("button", { name: "Repetir estágio" }).click();
    await expect(room.getByText("Aguardando seu gate · Aprovar escopo").first()).toBeVisible({
      timeout: 15_000,
    });
    await inspector.getByLabel("Sua resposta").fill("Sim, aprovado");
    await inspector.getByRole("button", { name: "Responder gate" }).click();
    await expect(room.getByText("Concluída", { exact: true }).first()).toBeVisible({
      timeout: 15_000,
    });
    reconciled = await request
      .post("http://127.0.0.1:4174/__ipc/factory_reconcile", { data: {} })
      .then((res) => res.json());
    const retried = reconciled.data.runs.find(
      (item: { run: { prompt: string } }) => item.run.prompt === "Ordem que falha e repete",
    );
    expect(retried.run.status).toBe("succeeded");
    expect(retried.run.taskNodeId ?? null).toBeNull();

    const axe = await new AxeBuilder({ page }).analyze();
    const serious = axe.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    expect(
      serious.map((violation) => ({
        id: violation.id,
        nodes: violation.nodes.map((node) => node.target),
      })),
    ).toEqual([]);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(room).toBeVisible();
    await noOverflow(page);
    await page.setViewportSize({ width: 320, height: 720 });
    await noOverflow(page);
    await room.getByRole("button", { name: "Fechar Sala da Fábrica" }).click();
    await expect(room).toHaveCount(0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
