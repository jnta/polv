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
  await seedExample(request);
});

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
