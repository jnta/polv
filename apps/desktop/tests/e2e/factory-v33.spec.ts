import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
}

async function pickOption(
  page: import("@playwright/test").Page,
  trigger: import("@playwright/test").Locator,
  optionName: string,
) {
  await trigger.click();
  await page.getByRole("option", { name: optionName, exact: true }).click();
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

async function writeFullOfsFactory(root: string) {
  await writePracticeFactory(root);
  const lineA = join(root, "lines", "a");
  await mkdir(join(lineA, "scorers", "codigo"), { recursive: true });
  await mkdir(join(lineA, "runners"), { recursive: true });
  await mkdir(join(lineA, "webhooks"), { recursive: true });
  await mkdir(join(lineA, "benchmarks", "bench", "tasks"), { recursive: true });
  await mkdir(join(lineA, "imports"), { recursive: true });
  await mkdir(join(lineA, "settings"), { recursive: true });
  await writeFile(
    join(lineA, "scorers", "codigo", "scorer.md"),
    [
      "---",
      "name: codigo",
      "description: Avalia o código",
      "stages:",
      "  - build",
      "passingScore: 0.7",
      "labels:",
      "  - value: ok",
      "    score: 1",
      "  - value: ruim",
      "    score: 0",
      "---",
      "Avalie se o código compila.",
      "",
    ].join("\n"),
  );
  await writeFile(join(lineA, "runners", "ubuntu.yaml"), "name: ubuntu\n");
  await writeFile(join(lineA, "webhooks", "hook.yaml"), "name: hook\n");
  await writeFile(join(lineA, "benchmarks", "bench", "suite.yaml"), "name: Bench\ntasks: []\n");
  await writeFile(join(lineA, "benchmarks", "bench", "tasks", "t1.yaml"), "name: T1\n");
  await writeFile(join(lineA, "imports", "shared.yaml"), "schemaVersion: 1\n");
  await writeFile(join(lineA, "settings", "core.yaml"), "schemaVersion: 1\n");
  await writeFile(
    join(lineA, "warp-factory-component-exports.yaml"),
    "schemaVersion: 1\ncomponents: []\n",
  );
  await writeFile(
    join(root, "warp-factory-component-exports.yaml"),
    "schemaVersion: 1\ncomponents: []\n",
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
  await expect(newDialog.getByLabel("Nome da fábrica")).toHaveValue("Nova fábrica");
  await newDialog.getByLabel("Nome da fábrica").fill("");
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
  const periodTrigger = page.getByRole("button", { name: /^Período:/ });
  await expect(periodTrigger).toBeVisible();
  await expect(periodTrigger).toContainText("–");
  await periodTrigger.click();
  const periodDialog = page.getByRole("dialog", { name: "Período" });
  await expect(periodDialog).toBeVisible();
  for (const preset of ["Hoje", "7 dias", "30 dias", "Este mês"]) {
    await expect(periodDialog.getByRole("button", { name: preset, exact: true })).toBeVisible();
  }
  await periodDialog.getByRole("button", { name: "Hoje", exact: true }).click();
  await expect(periodDialog).toHaveCount(0);
  await expect(periodTrigger).not.toContainText("–");
  await periodTrigger.click();
  const reopenedPeriod = page.getByRole("dialog", { name: "Período" });
  const todayIso = await page.evaluate(() => {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  });
  const todayButton = reopenedPeriod.locator(`button[data-day="${todayIso}"]`);
  const todayLabel = await todayButton.getAttribute("aria-label");
  await todayButton.click();
  await todayButton.click();
  await expect(reopenedPeriod).toHaveCount(0);
  expect(todayLabel).toBeTruthy();
  await expect(periodTrigger).toContainText(todayLabel ?? "");
  await periodTrigger.click();
  const reopenedForPreset = page.getByRole("dialog", { name: "Período" });
  await reopenedForPreset.getByRole("button", { name: "30 dias", exact: true }).click();
  await expect(reopenedForPreset).toHaveCount(0);
  await expect(periodTrigger).toContainText("–");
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
  const metricsSheet = page.locator('section[aria-labelledby="factoryMetricsTitle"]');
  const metricsSheetBox = await metricsSheet.boundingBox();
  const metricsLineBox = await page
    .getByRole("combobox", { name: "Linha", exact: true })
    .boundingBox();
  expect(metricsSheetBox && metricsLineBox?.x).toBeGreaterThan((metricsSheetBox?.x ?? 0) + 20);
  expect(metricsSheetBox && metricsLineBox?.y).toBeGreaterThan((metricsSheetBox?.y ?? 0) + 20);

  await expect(page.getByRole("button", { name: "Nova fábrica" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abrir pasta" })).toBeVisible();
  await page.getByRole("button", { name: "Ações da fábrica" }).click();
  const actions = page.getByRole("menu", { name: "Ações da fábrica" });
  await expect(actions.getByRole("menuitem", { name: "Nova fábrica" })).toHaveCount(0);
  await expect(actions.getByRole("menuitem", { name: "Abrir pasta" })).toHaveCount(0);
  await expect(
    actions.getByRole("menuitem", { name: "Adicionar instância ao board" }),
  ).toBeVisible();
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

  await page.getByRole("button", { name: "Abrir pasta" }).click();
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
  await expect(page.getByLabel("Conteúdo de factory.yaml")).toBeVisible();
  await expect(viewTabs.getByRole("tab", { name: "Blueprint" })).toBeVisible();
  await expect(viewTabs.getByRole("tab", { name: "Métricas" })).toBeVisible();
  await expect(viewTabs.getByRole("tab", { name: "Arquivos" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await viewTabs.getByRole("tab", { name: "Blueprint" }).click();
  await expect(viewTabs.getByRole("tab", { name: "Blueprint" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: "Blueprint" }).click();
  await noOverflow(page);
  await page.getByRole("tab", { name: "Métricas" }).click();
  await noOverflow(page);
  const mobilePeriod = page.getByRole("button", { name: /^Período:/ });
  await expect(mobilePeriod).toBeVisible();
  await mobilePeriod.click();
  const mobilePeriodDialog = page.getByRole("dialog", { name: "Período" });
  await expect(mobilePeriodDialog).toBeVisible();
  const mobilePeriodBox = await mobilePeriodDialog.boundingBox();
  if (mobilePeriodBox) {
    expect(mobilePeriodBox.x).toBeGreaterThanOrEqual(0);
    expect(mobilePeriodBox.x + mobilePeriodBox.width).toBeLessThanOrEqual(390);
  }
  await page.keyboard.press("Escape");
  await expect(mobilePeriodDialog).toHaveCount(0);
  const mobileMetricsSheetBox = await page
    .locator('section[aria-labelledby="factoryMetricsTitle"]')
    .boundingBox();
  const mobileMetricsLineBox = await page
    .getByRole("combobox", { name: "Linha", exact: true })
    .boundingBox();
  expect(mobileMetricsSheetBox && mobileMetricsLineBox?.x).toBeGreaterThan(
    (mobileMetricsSheetBox?.x ?? 0) + 10,
  );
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
    await pickOption(page, instanceDialog.getByRole("combobox", { name: "Board" }), "Checkout");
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
    await pickOption(
      page,
      room.getByRole("combobox", { name: "Task vinculada (opcional)" }),
      "Checkout em uma etapa",
    );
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
    const lineSelect = room.getByRole("combobox", { name: "Linha de produção" });
    await lineSelect.click();
    await expect(page.getByRole("option")).toHaveText(["Linha A", "Linha B"]);
    await page.keyboard.press("Escape");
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
    await pickOption(page, lineSelect, "Linha B");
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

test("S6 + menu instancia fábrica existente no board atual", async ({ page, request }) => {
  const root = await mkdtemp(join(tmpdir(), "polv-plus-factory-"));
  try {
    await writePracticeFactory(root);
    await registerPracticeFactory(page, root);
    await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
    await page.getByRole("button", { name: "Novo node" }).click();
    await page.getByRole("menuitem", { name: "Instanciar fábrica" }).click();
    const dialog = page.getByRole("dialog", { name: "Instanciar fábrica" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: "Fábrica" })).toContainText(
      "Fábrica Prática",
    );
    await pickOption(page, dialog.getByRole("combobox", { name: "Linha de produção" }), "Linha B");
    await expect(dialog.getByLabel("Nome da instância")).toHaveValue("Fábrica Prática · Linha B");
    await pickOption(page, dialog.getByRole("combobox", { name: "Board" }), "Checkout");
    await dialog.getByLabel("Nome da instância").fill("Operação Plus");
    await dialog.getByRole("button", { name: "Adicionar ao board" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(/Instância “Operação Plus” adicionada ao board/)).toBeVisible();
    const node = page.locator(".polvNode", { hasText: "Operação Plus" });
    await expect(node).toBeVisible();
    await expect(node.getByText(/Fábrica Prática/)).toBeVisible();

    const data = await loadWorkspace(request);
    const created = data.nodes.find(
      (item: { type: string; title: string }) =>
        item.type === "factory" && item.title === "Operação Plus",
    );
    expect(created).toBeTruthy();
    expect(created.board).toBe("checkout");
    expect(created.lineId).toBe("linha-b");
    expect(typeof created.factoryId).toBe("string");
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
    await pickOption(page, instanceDialog.getByRole("combobox", { name: "Board" }), "Checkout");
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

test("S7 Arquivos OFS modo foco, arvore, rascunho, salvar, descartar e diagnosticos", async ({
  page,
  request,
}) => {
  const root = await mkdtemp(join(tmpdir(), "polv-files-"));
  try {
    await writeFullOfsFactory(root);
    const ipcCalls: Array<{ command: string; args: Record<string, unknown> }> = [];
    page.on("request", (req) => {
      if (!req.url().includes("/__ipc/")) return;
      const command = req.url().split("/__ipc/")[1]?.split("?")[0] ?? "";
      try {
        ipcCalls.push({ command, args: (req.postDataJSON() ?? {}) as Record<string, unknown> });
      } catch {
        // requisição sem JSON
      }
    });
    await registerPracticeFactory(page, root);
    await page.getByRole("tab", { name: "Arquivos" }).click();
    await expect(page.getByRole("main", { name: "Fábrica" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Blueprint" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Métricas" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Arquivos" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const sidebar = page.getByRole("complementary", { name: "Arquivos da linha" });
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByRole("button", { name: "factory.yaml", exact: true })).toBeVisible();

    const textarea = page.getByLabel("Conteúdo de factory.yaml");
    await expect(textarea).toBeVisible();
    const original = await textarea.inputValue();
    expect(original).toContain("Linha A");
    await expect(page.getByText("Sem alterações").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar arquivo" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Descartar alterações" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Mais ações do editor" })).toBeVisible();

    const tree = sidebar;
    await expect(tree.getByRole("button", { name: "polv-factory.yaml" })).toBeVisible();
    await expect(tree.getByRole("button", { name: "factory.yaml", exact: true })).toBeVisible();
    await expect(
      tree.getByRole("button", { name: "warp-factory-component-exports.yaml" }).first(),
    ).toBeVisible();
    for (const group of [
      "workers/",
      "automations/",
      "scorers/",
      "runners/",
      "webhooks/",
      "benchmarks/",
      "imports/",
      "settings/",
    ]) {
      await expect(tree.getByText(group, { exact: true })).toBeVisible();
    }
    await expect(tree.getByText(root, { exact: true })).toBeVisible();
    await expect(tree.getByRole("button", { name: "foreman" })).toBeVisible();
    await expect(tree.getByRole("button", { name: "Revisão diária" })).toBeVisible();

    await tree.getByRole("button", { name: "foreman" }).click();
    const workerArea = page.getByLabel("Conteúdo de workers/foreman/worker.md");
    await expect(workerArea).toBeVisible();
    await expect(workerArea).toHaveValue(/Você coordena a linha A/);
    expect(
      ipcCalls.some(
        (call) =>
          call.command === "factory_file_read" &&
          call.args.path === "lines/a/workers/foreman/worker.md",
      ),
    ).toBe(true);

    await tree.getByRole("button", { name: "factory.yaml", exact: true }).click();
    const ta = page.getByLabel("Conteúdo de factory.yaml");
    const edited = `${original}\n# alteração local e2e\n`;
    await ta.fill(edited);
    await expect(page.getByText("Alterações não salvas").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar arquivo" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Descartar alterações" })).toBeEnabled();

    const dirtyItem = tree.getByRole("button", { name: "factory.yaml", exact: true });
    await expect(dirtyItem).toHaveAttribute("data-dirty", "true");
    await tree.getByRole("button", { name: "foreman" }).click();
    await expect(page.getByLabel("Conteúdo de workers/foreman/worker.md")).toBeVisible();
    await tree.getByRole("button", { name: "factory.yaml", exact: true }).click();
    await expect(page.getByLabel("Conteúdo de factory.yaml")).toHaveValue(edited);

    await page.getByRole("tab", { name: "Blueprint" }).click();
    await expect(page.getByRole("tab", { name: "Arquivos" })).toBeVisible();
    await page.getByRole("tab", { name: "Arquivos" }).click();
    await expect(page.getByLabel("Conteúdo de factory.yaml")).toHaveValue(edited);
    await expect(page.getByText("Alterações não salvas").first()).toBeVisible();

    await page.getByRole("button", { name: "Descartar alterações" }).click();
    await expect(page.getByLabel("Conteúdo de factory.yaml")).toHaveValue(original);
    await expect(page.getByText("Sem alterações").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar arquivo" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Descartar alterações" })).toBeDisabled();

    const savedByShortcut = `${original}\n# salvo ctrl s\n`;
    const shortcutArea = page.getByLabel("Conteúdo de factory.yaml");
    await shortcutArea.fill(savedByShortcut);
    await shortcutArea.focus();
    await page.keyboard.press("Control+s");
    await expect(page.getByText("Arquivo salvo: factory.yaml")).toBeVisible();
    await expect(page.getByText("Sem alterações").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar arquivo" })).toBeDisabled();
    const fs = await import("node:fs");
    expect(fs.readFileSync(join(root, "lines", "a", "factory.yaml"), "utf8")).toBe(savedByShortcut);
    expect(
      ipcCalls.some(
        (call) =>
          call.command === "factory_file_write" &&
          call.args.path === "lines/a/factory.yaml" &&
          String(call.args.expectedVersion).startsWith("sha256:"),
      ),
    ).toBe(true);

    // Salvar worker reflete em Recursos.
    await tree.getByRole("button", { name: "foreman" }).click();
    const workerEdit = page.getByLabel("Conteúdo de workers/foreman/worker.md");
    const workerOriginal = await workerEdit.inputValue();
    await workerEdit.fill(`${workerOriginal}\nPrompt atualizado pelo editor e2e.\n`);
    await page.getByRole("button", { name: "Salvar arquivo" }).click();
    await expect(page.getByText("Arquivo salvo: workers/foreman/worker.md")).toBeVisible();
    await page.getByRole("tab", { name: "Blueprint" }).click();
    await page.getByRole("tab", { name: "Recursos" }).click();
    await expect(page.getByText(/Prompt atualizado pelo editor e2e/)).toBeVisible();

    // Salvar factory.yaml reflete no Blueprint.
    await page.getByRole("tab", { name: "Arquivos" }).click();
    await tree.getByRole("button", { name: "factory.yaml", exact: true }).click();
    const blueprintArea = page.getByLabel("Conteúdo de factory.yaml");
    const blueprintContent = await blueprintArea.inputValue();
    await blueprintArea.fill(
      blueprintContent.replace("displayName: Triagem", "displayName: Triagem E2E"),
    );
    await page.getByRole("button", { name: "Salvar arquivo" }).click();
    await expect(page.getByText("Arquivo salvo: factory.yaml")).toBeVisible();
    await page.getByRole("tab", { name: "Blueprint" }).click();
    await expect(page.getByRole("button", { name: /Triagem E2E/ }).first()).toBeVisible();

    // YAML inválido é gravado, diagnosticado e bloqueia novas ordens.
    await page.getByRole("tab", { name: "Arquivos" }).click();
    const invalidArea = page.getByLabel("Conteúdo de factory.yaml");
    const invalid = 'schemaVersion: "0.2.0"\nblueprint: [\n';
    await invalidArea.fill(invalid);
    await page.getByRole("button", { name: "Salvar arquivo" }).click();
    await expect(page.getByText("Arquivo salvo: factory.yaml")).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "YAML inválido" }).first(),
    ).toBeVisible();
    await expect(page.getByLabel("Conteúdo de factory.yaml")).toHaveValue(invalid);
    await expect(page.getByRole("button", { name: "Salvar arquivo" })).toBeDisabled();
    expect(fs.readFileSync(join(root, "lines", "a", "factory.yaml"), "utf8")).toBe(invalid);
    const factoriesRes = await request.post("http://127.0.0.1:4174/__ipc/factory_list", {
      data: {},
    });
    const factoryId = (await factoriesRes.json()).data.factories[0].id as string;
    const runRes = await request.post("http://127.0.0.1:4174/__ipc/factory_run_start", {
      data: { factoryId, lineId: "linha-a", prompt: "Ordem bloqueada por YAML inválido" },
    });
    expect(runRes.status()).toBe(400);
    expect((await runRes.json()).code).toBe("factory_invalid");

    // Manifesto inválido também é preservado, diagnosticado e reparável no editor.
    await tree.getByRole("button", { name: "polv-factory.yaml" }).click();
    const manifestArea = page.getByLabel("Conteúdo de polv-factory.yaml");
    const originalManifest = await manifestArea.inputValue();
    const brokenManifest = "schemaVersion: 1\nlines: [\n";
    await manifestArea.fill(brokenManifest);
    await page.getByRole("button", { name: "Salvar arquivo" }).click();
    await expect(page.getByText("Arquivo salvo: polv-factory.yaml")).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "YAML inválido" }).first(),
    ).toBeVisible();
    await expect(page.getByLabel("Conteúdo de polv-factory.yaml")).toHaveValue(brokenManifest);
    expect(fs.readFileSync(join(root, "polv-factory.yaml"), "utf8")).toBe(brokenManifest);
    await page.getByLabel("Conteúdo de polv-factory.yaml").fill(originalManifest);
    await page.getByRole("button", { name: "Salvar arquivo" }).click();
    await expect(page.getByText("Arquivo salvo: polv-factory.yaml")).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "polv-factory.yaml" })).toHaveCount(0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("S7 menu do editor, ajuda, abrir pasta, estagio no arquivo OFS e mobile", async ({ page }) => {
  const root = await mkdtemp(join(tmpdir(), "polv-files-menu-"));
  try {
    await writePracticeFactory(root);
    await registerPracticeFactory(page, root);
    await page.getByRole("tab", { name: "Arquivos" }).click();
    const area = page.getByLabel("Conteúdo de factory.yaml");
    await expect(area).toBeVisible();
    const original = await area.inputValue();
    await area.fill(`${original}\n# rascunho preservado\n`);
    await page.getByRole("tab", { name: "Blueprint" }).click();
    await expect(page.getByRole("complementary", { name: /Detalhes do estágio/ })).toBeVisible();
    await page.getByRole("button", { name: "Abrir este estágio no arquivo OFS" }).click();
    const stageArea = page.getByLabel("Conteúdo de factory.yaml");
    await expect(stageArea).toBeVisible();
    await expect(stageArea).toHaveValue(/# rascunho preservado/);
    await expect(page.getByText("Alterações não salvas").first()).toBeVisible();
    await expect(stageArea).toBeFocused();
    const selected = await stageArea.evaluate((el) => {
      const textarea = el as HTMLTextAreaElement;
      return textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
    });
    expect(selected).toBe("build");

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

    await page.getByRole("button", { name: "Mais ações do editor" }).click();
    const menu = page.getByRole("menu", { name: "Mais ações do editor" });
    await expect(menu.getByRole("menuitem", { name: "Abrir pasta no gerenciador" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Ver blueprint" })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Como a edição funciona" }).click();
    const help = page.getByRole("dialog", { name: "Como a edição funciona" });
    await expect(help).toBeVisible();
    await expect(help.getByText("Os arquivos OFS são a fonte de verdade da linha.")).toBeVisible();
    await expect(help.getByText(/define estágios, prompts, gates e transições/)).toBeVisible();
    await expect(help.getByText(/guarda o papel, o modelo e o prompt do worker/)).toBeVisible();
    await expect(
      help.getByText(/Automações e scorers ficam nos arquivos correspondentes/),
    ).toBeVisible();
    await help.getByRole("button", { name: "Entendi" }).click();
    await expect(help).toHaveCount(0);

    await page.getByRole("button", { name: "Mais ações do editor" }).click();
    await page
      .getByRole("menu", { name: "Mais ações do editor" })
      .getByRole("menuitem", { name: "Abrir pasta no gerenciador" })
      .click();
    await expect(page.getByText(new RegExp(`Pasta aberta no gerenciador:.*${root}`))).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await noOverflow(page);
    await expect(page.getByLabel("Conteúdo de factory.yaml")).toBeVisible();
    await page.getByRole("button", { name: "factory.yaml", exact: true }).click();
    const tree = page.getByRole("dialog", { name: "Arquivos da linha" });
    await expect(tree).toBeVisible();
    await expect(tree.getByText("workers/", { exact: true })).toBeVisible();
    const treeWidth = await tree.evaluate((el) => el.getBoundingClientRect().width);
    expect(treeWidth).toBeLessThanOrEqual(300);
    await tree.getByRole("button", { name: "Fechar arquivos" }).click();
    await page.setViewportSize({ width: 320, height: 720 });
    await noOverflow(page);
    await expect(page.getByLabel("Conteúdo de factory.yaml")).toBeVisible();
    await page.getByRole("button", { name: "factory.yaml", exact: true }).click();
    const narrowTree = page.getByRole("dialog", { name: "Arquivos da linha" });
    await expect(narrowTree.getByText("workers/", { exact: true })).toBeVisible();
    const narrowWidth = await narrowTree.evaluate((el) => el.getBoundingClientRect().width);
    expect(narrowWidth).toBeLessThanOrEqual(300);
    await noOverflow(page);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("S7 rascunho durante save em voo, conflito externo, reload e overwrite", async ({ page }) => {
  const root = await mkdtemp(join(tmpdir(), "polv-files-save-"));
  try {
    await writePracticeFactory(root);
    await registerPracticeFactory(page, root);
    await page.getByRole("tab", { name: "Arquivos" }).click();
    const area = page.getByLabel("Conteúdo de factory.yaml");
    const original = await area.inputValue();
    const firstSave = `${original}\n# primeiro save\n`;
    const typedDuring = `${firstSave}# digitado durante o save\n`;
    let writeRequests = 0;
    let releaseWrite: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    await page.route("**/__ipc/factory_file_write", async (route) => {
      writeRequests += 1;
      await gate;
      await route.continue();
    });
    await area.fill(firstSave);
    await page.getByRole("button", { name: "Salvar arquivo" }).click();
    await expect.poll(() => writeRequests).toBe(1);
    await page.keyboard.press("Control+s");
    await page.keyboard.press("Control+s");
    expect(writeRequests).toBe(1);
    await expect(area).toBeEnabled();
    await area.fill(typedDuring);
    releaseWrite();
    await expect(page.getByText("Arquivo salvo: factory.yaml").first()).toBeVisible();
    await expect(page.getByText("Alterações não salvas").first()).toBeVisible();
    await expect(area).toHaveValue(typedDuring);
    const fs = await import("node:fs");
    expect(fs.readFileSync(join(root, "lines", "a", "factory.yaml"), "utf8")).toBe(firstSave);
    await page.unroute("**/__ipc/factory_file_write");
    await page.getByRole("button", { name: "Salvar arquivo" }).click();
    await expect(page.getByText("Sem alterações").first()).toBeVisible();
    expect(fs.readFileSync(join(root, "lines", "a", "factory.yaml"), "utf8")).toBe(typedDuring);

    // Conflito externo: mantém rascunho, oferece recarregar ou salvar por cima.
    const external = `${typedDuring}# externo\n`;
    fs.writeFileSync(join(root, "lines", "a", "factory.yaml"), external);
    const local = `${typedDuring}# local\n`;
    await area.fill(local);
    await page.getByRole("button", { name: "Salvar arquivo" }).click();
    await expect(page.getByText("O arquivo mudou no disco").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Recarregar do disco" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar por cima" })).toBeVisible();
    await expect(area).toHaveValue(local);
    expect(fs.readFileSync(join(root, "lines", "a", "factory.yaml"), "utf8")).toBe(external);
    await page.getByRole("button", { name: "Salvar por cima" }).click();
    await expect(page.getByText("Arquivo salvo: factory.yaml").first()).toBeVisible();
    await expect(page.getByText("Sem alterações").first()).toBeVisible();
    expect(fs.readFileSync(join(root, "lines", "a", "factory.yaml"), "utf8")).toBe(local);

    // Novo conflito: recarregar do disco confirma e descarta o rascunho.
    const external2 = `${local}# externo 2\n`;
    fs.writeFileSync(join(root, "lines", "a", "factory.yaml"), external2);
    await area.fill(`${local}# local 2\n`);
    await page.getByRole("button", { name: "Salvar arquivo" }).click();
    await expect(page.getByText("O arquivo mudou no disco").first()).toBeVisible();
    await page.getByRole("button", { name: "Recarregar do disco" }).click();
    const confirm = page.getByRole("dialog", { name: "Recarregar do disco?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Descartar rascunho e recarregar" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(area).toHaveValue(external2);
    await expect(page.getByText("Sem alterações").first()).toBeVisible();
    await expect(page.getByText("O arquivo mudou no disco")).toHaveCount(0);

    // Descartar relê o conteúdo atual do disco (não restaura base antiga).
    const external3 = `${external2}# externo 3\n`;
    fs.writeFileSync(join(root, "lines", "a", "factory.yaml"), external3);
    await area.fill(`${external2}# rascunho local 3\n`);
    await page.getByRole("button", { name: "Descartar alterações" }).click();
    await expect(area).toHaveValue(external3);
    await expect(page.getByText("Sem alterações").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar arquivo" })).toBeDisabled();
  } finally {
    await page.unroute("**/__ipc/factory_file_write").catch(() => {});
    await rm(root, { recursive: true, force: true });
  }
});

test("S7 IPC de arquivos: allowlist, conflito concorrente, 413, 404, symlink, pasta e guarda dev-server", async ({
  request,
}) => {
  const root = await mkdtemp(join(tmpdir(), "polv-files-ipc-"));
  const outside = await mkdtemp(join(tmpdir(), "polv-files-out-"));
  try {
    await writePracticeFactory(root);
    const fs = await import("node:fs");
    const http = await import("node:http");
    const register = await request.post("http://127.0.0.1:4174/__ipc/factory_register", {
      data: { path: root },
    });
    expect(register.status()).toBe(200);
    const factoryId = (await register.json()).data.registration.id as string;
    const list = await request.post("http://127.0.0.1:4174/__ipc/factory_files_list", {
      data: { factoryId },
    });
    expect(list.status()).toBe(200);
    const files = (await list.json()).data.files as Array<{
      path: string;
      displayPath: string;
      lineId?: string | null;
    }>;
    expect(files.some((file) => file.path === "polv-factory.yaml")).toBe(true);
    const factoryPath = files.find((file) => file.path === "lines/a/factory.yaml");
    expect(factoryPath?.displayPath).toBe("factory.yaml");
    expect(factoryPath?.lineId).toBe("linha-a");

    const read = await request.post("http://127.0.0.1:4174/__ipc/factory_file_read", {
      data: { factoryId, path: "lines/a/factory.yaml" },
    });
    expect(read.status()).toBe(200);
    const readData = (await read.json()).data as { content: string; version: string };
    expect(readData.version).toMatch(/^sha256:[0-9a-f]{64}$/);

    for (const badPath of ["../fora.yaml", "/etc/passwd", "lines/.oculto/x.yaml", "README.md"]) {
      const bad = await request.post("http://127.0.0.1:4174/__ipc/factory_file_read", {
        data: { factoryId, path: badPath },
      });
      expect(bad.status()).toBe(400);
      expect((await bad.json()).code).toBe("path_not_allowed");
    }
    const missing = await request.post("http://127.0.0.1:4174/__ipc/factory_file_read", {
      data: { factoryId, path: "lines/a/runners/nao-existe.yaml" },
    });
    expect(missing.status()).toBe(404);
    expect((await missing.json()).code).toBe("not_found");

    // 413 too_large.
    const tooLarge = await request.post("http://127.0.0.1:4174/__ipc/factory_file_write", {
      data: {
        factoryId,
        path: "lines/a/workers/foreman/worker.md",
        content: "x".repeat(1024 * 1024 + 1),
        expectedVersion: "sha256:0",
      },
    });
    expect(tooLarge.status()).toBe(413);
    expect((await tooLarge.json()).code).toBe("too_large");

    // Conflito externo e sobrescrita explícita.
    fs.writeFileSync(join(root, "lines/a/factory.yaml"), `${readData.content}# externo\n`);
    const conflict = await request.post("http://127.0.0.1:4174/__ipc/factory_file_write", {
      data: {
        factoryId,
        path: "lines/a/factory.yaml",
        content: `${readData.content}# local\n`,
        expectedVersion: readData.version,
      },
    });
    expect(conflict.status()).toBe(409);
    expect((await conflict.json()).code).toBe("conflict");
    expect(fs.readFileSync(join(root, "lines/a/factory.yaml"), "utf8")).toBe(
      `${readData.content}# externo\n`,
    );
    const freshRead = await request.post("http://127.0.0.1:4174/__ipc/factory_file_read", {
      data: { factoryId, path: "lines/a/factory.yaml" },
    });
    const fresh = (await freshRead.json()).data as { version: string; content: string };
    const overwritten = await request.post("http://127.0.0.1:4174/__ipc/factory_file_write", {
      data: {
        factoryId,
        path: "lines/a/factory.yaml",
        content: `${fresh.content}# por cima\n`,
        expectedVersion: fresh.version,
      },
    });
    expect(overwritten.status()).toBe(200);
    const overwrittenData = (await overwritten.json()).data as { version: string };
    expect(overwrittenData.version).toMatch(/^sha256:/);
    const oldAgain = await request.post("http://127.0.0.1:4174/__ipc/factory_file_write", {
      data: {
        factoryId,
        path: "lines/a/factory.yaml",
        content: "antigo",
        expectedVersion: fresh.version,
      },
    });
    expect(oldAgain.status()).toBe(409);

    // Dois escritores concorrentes com mesmo expectedVersion: um 200, outro 409.
    const currentRead = await request.post("http://127.0.0.1:4174/__ipc/factory_file_read", {
      data: { factoryId, path: "lines/a/factory.yaml" },
    });
    const current = (await currentRead.json()).data as { content: string; version: string };
    const contentA = `${current.content}# escritor A\n`;
    const contentB = `${current.content}# escritor B\n`;
    const [resA, resB] = await Promise.all([
      request.post("http://127.0.0.1:4174/__ipc/factory_file_write", {
        data: {
          factoryId,
          path: "lines/a/factory.yaml",
          content: contentA,
          expectedVersion: current.version,
        },
      }),
      request.post("http://127.0.0.1:4174/__ipc/factory_file_write", {
        data: {
          factoryId,
          path: "lines/a/factory.yaml",
          content: contentB,
          expectedVersion: current.version,
        },
      }),
    ]);
    const statuses = [resA.status(), resB.status()].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    const winner = resA.status() === 200 ? resA : resB;
    const winnerData = (await winner.json()).data as { version: string };
    const diskNow = fs.readFileSync(join(root, "lines/a/factory.yaml"), "utf8");
    expect(diskNow).toBe(contentA === diskNow ? contentA : contentB);
    const verified = await request.post("http://127.0.0.1:4174/__ipc/factory_file_read", {
      data: { factoryId, path: "lines/a/factory.yaml" },
    });
    expect((await verified.json()).data.version).toBe(winnerData.version);

    // Alvo removido: 404.
    const workerPath = "lines/a/workers/foreman/worker.md";
    const workerRead = await request.post("http://127.0.0.1:4174/__ipc/factory_file_read", {
      data: { factoryId, path: workerPath },
    });
    const workerVersion = (await workerRead.json()).data.version as string;
    fs.unlinkSync(join(root, workerPath));
    const deletedWrite = await request.post("http://127.0.0.1:4174/__ipc/factory_file_write", {
      data: { factoryId, path: workerPath, content: "x", expectedVersion: workerVersion },
    });
    expect(deletedWrite.status()).toBe(404);
    expect((await deletedWrite.json()).code).toBe("not_found");

    // Symlink em diretório conhecido rejeita leitura, escrita, listagem e inspeção.
    const outsideDir = join(outside, "scorers");
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(join(outsideDir, "x.md"), "fora");
    fs.symlinkSync(outsideDir, join(root, "lines/a/runners-link"));
    fs.rmSync(join(root, "lines/a/scorers"), { recursive: true, force: true });
    fs.symlinkSync(outsideDir, join(root, "lines/a/scorers"));
    for (const [command, data] of [
      ["factory_files_list", { factoryId }],
      ["factory_file_read", { factoryId, path: "lines/a/factory.yaml" }],
      [
        "factory_file_write",
        {
          factoryId,
          path: "lines/a/factory.yaml",
          content: "x",
          expectedVersion: winnerData.version,
        },
      ],
      ["factory_detail", { factoryId }],
    ] as const) {
      const response = await request.post(`http://127.0.0.1:4174/__ipc/${command}`, { data });
      expect(response.status()).toBe(400);
      expect((await response.json()).code).toBe("path_not_allowed");
    }
    fs.unlinkSync(join(root, "lines/a/scorers"));
    fs.mkdirSync(join(root, "lines/a/scorers"), { recursive: true });
    fs.unlinkSync(join(root, "lines/a/runners-link"));
    const linkRoot = `${root}-link`;
    fs.symlinkSync(root, linkRoot);
    const linkedRegister = await request.post("http://127.0.0.1:4174/__ipc/factory_register", {
      data: { path: linkRoot },
    });
    expect(linkedRegister.status()).toBe(400);
    expect((await linkedRegister.json()).code).toBe("path_not_allowed");
    fs.unlinkSync(linkRoot);

    // Manifesto apontando para linha inexistente não bloqueia a fábrica nem a correção.
    const manifestRead = await request.post("http://127.0.0.1:4174/__ipc/factory_file_read", {
      data: { factoryId, path: "polv-factory.yaml" },
    });
    const manifest = (await manifestRead.json()).data as { content: string; version: string };
    const missingLineManifest = manifest.content.replace("path: lines/a", "path: lines/missing");
    const brokenManifest = await request.post("http://127.0.0.1:4174/__ipc/factory_file_write", {
      data: {
        factoryId,
        path: "polv-factory.yaml",
        content: missingLineManifest,
        expectedVersion: manifest.version,
      },
    });
    expect(brokenManifest.status()).toBe(200);
    const brokenBody = (await brokenManifest.json()).data as {
      version: string;
      detail: { view: { lines: Array<{ diagnostics: Array<{ message: string }> }> } };
    };
    expect(
      brokenBody.detail.view.lines.some((line) =>
        line.diagnostics.some((issue) =>
          issue.message.includes("diretório da linha não encontrado"),
        ),
      ),
    ).toBe(true);
    const detailMissing = await request.post("http://127.0.0.1:4174/__ipc/factory_detail", {
      data: { factoryId },
    });
    expect(detailMissing.status()).toBe(200);
    const listMissing = await request.post("http://127.0.0.1:4174/__ipc/factory_files_list", {
      data: { factoryId },
    });
    expect(listMissing.status()).toBe(200);
    const manifestMissing = await request.post("http://127.0.0.1:4174/__ipc/factory_file_read", {
      data: { factoryId, path: "polv-factory.yaml" },
    });
    expect(manifestMissing.status()).toBe(200);
    const currentManifest = (await manifestMissing.json()).data as {
      content: string;
      version: string;
    };
    const repaired = await request.post("http://127.0.0.1:4174/__ipc/factory_file_write", {
      data: {
        factoryId,
        path: "polv-factory.yaml",
        content: currentManifest.content.replace("path: lines/missing", "path: lines/a"),
        expectedVersion: currentManifest.version,
      },
    });
    expect(repaired.status()).toBe(200);

    // Abrir pasta: não registrada e ausente dão 404; registrada retorna o caminho canônico.
    const unregistered = await request.post("http://127.0.0.1:4174/__ipc/factory_open_folder", {
      data: { factoryId: "factory-inexistente" },
    });
    expect(unregistered.status()).toBe(404);
    fs.renameSync(root, `${root}-movida`);
    const missingFolder = await request.post("http://127.0.0.1:4174/__ipc/factory_open_folder", {
      data: { factoryId },
    });
    expect(missingFolder.status()).toBe(404);
    fs.renameSync(`${root}-movida`, root);
    const opened = await request.post("http://127.0.0.1:4174/__ipc/factory_open_folder", {
      data: { factoryId },
    });
    expect(opened.status()).toBe(200);
    expect((await opened.json()).data.path).toBe(fs.realpathSync(root));

    // Guarda do dev-server: Host/Origin/Content-Type inválidos recebem 403 sem dispatch.
    const evilOrigin = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", {
      headers: { Origin: "http://evil.example" },
      data: {},
    });
    expect(evilOrigin.status()).toBe(403);
    expect((await evilOrigin.json()).code).toBe("origin_not_allowed");
    const plain = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", {
      headers: { "Content-Type": "text/plain" },
      data: "{}",
    });
    expect(plain.status()).toBe(403);
    const localOrigin = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", {
      headers: { Origin: "http://127.0.0.1:1420" },
      data: {},
    });
    expect(localOrigin.status()).toBe(200);
    const rawStatus = await new Promise<number>((resolve, reject) => {
      const body = "{}";
      const req = http.request(
        {
          host: "127.0.0.1",
          port: 4174,
          path: "/__ipc/workspace_load",
          method: "POST",
          headers: {
            Host: "evil.example",
            Origin: "http://127.0.0.1:1420",
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(body),
          },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      req.on("error", reject);
      req.end(body);
    });
    expect(rawStatus).toBe(403);
  } finally {
    await rm(root, { recursive: true, force: true }).catch(() => {});
    await rm(outside, { recursive: true, force: true }).catch(() => {});
  }
});
