import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
}

async function noOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function seriousViolations(page: import("@playwright/test").Page) {
  const axe = await new AxeBuilder({ page }).analyze();
  return axe.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }));
}

test.beforeEach(async ({ request }) => {
  await request.post("http://127.0.0.1:4199/__mock/reset", { data: {} }).catch(() => {});
  await seedExample(request);
});

test("S8 memória com cabeçalho compacto, abas reais, filtros e mobile", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Memória de contextos" }).click();
  const main = page.getByRole("main", { name: "Memória de contextos" });
  await expect(main.getByRole("heading", { name: "Memória", level: 1 })).toBeVisible();
  await expect(main.getByText("1 contexto · 2 sessões · 1 com snapshot")).toBeVisible();

  const filters = main.getByRole("group", { name: "Filtros da memória" });
  await expect(
    filters.getByRole("searchbox", { name: "Filtrar contextos e sessões" }),
  ).toBeVisible();
  await expect(filters.getByRole("combobox", { name: "Filtrar memória por board" })).toBeVisible();
  await expect(filters.getByRole("checkbox", { name: "Só sessões com snapshot" })).toBeVisible();
  await expect(filters.getByRole("button", { name: "Limpar filtros" })).toBeDisabled();

  const tabs = main.getByRole("tablist", { name: "Tipo de memória" });
  await expect(tabs.getByRole("tab")).toContainText(["Tudo 3", "Contextos 1", "Sessões 2"]);
  await expect(tabs.getByRole("tab", { name: /Tudo/ })).toHaveAttribute("aria-selected", "true");
  await expect(main.getByText("3 itens")).toBeVisible();
  const contexts = main.getByRole("region", { name: "Contextos reutilizáveis" });
  const sessions = main.getByRole("region", { name: "Sessões e snapshots" });
  await expect(contexts).toBeVisible();
  await expect(sessions).toBeVisible();

  await tabs.getByRole("tab", { name: /Sessões/ }).click();
  await expect(contexts).toHaveCount(0);
  await expect(sessions).toBeVisible();
  await expect(main.getByText("3 itens")).toBeVisible();
  await expect(tabs.getByRole("tab", { name: /Sessões/ })).toHaveAttribute("aria-selected", "true");

  await tabs.getByRole("tab", { name: /Contextos/ }).click();
  await expect(contexts).toBeVisible();
  await expect(sessions).toHaveCount(0);
  await expect(main.getByText("3 itens")).toBeVisible();
  await expect(main.getByRole("button", { name: "Nova sessão com contexto" })).toBeVisible();

  await filters.getByRole("checkbox", { name: "Só sessões com snapshot" }).check();
  await expect(tabs.getByRole("tab", { name: /Tudo/ })).toContainText("1");
  await expect(tabs.getByRole("tab", { name: /Contextos/ })).toContainText("0");
  await expect(main.getByText("Nenhum resultado com estes filtros")).toBeVisible();
  await expect(filters.getByRole("button", { name: "Limpar filtros" })).toBeEnabled();
  await filters.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(filters.getByRole("button", { name: "Limpar filtros" })).toBeDisabled();
  await expect(tabs.getByRole("tab", { name: /Contextos/ })).toContainText("1");

  const desktopViolations = await seriousViolations(page);
  expect(desktopViolations).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await expect(main.getByRole("heading", { name: "Memória", level: 1 })).toBeVisible();
  await expect(tabs.getByRole("tab", { name: /Sessões/ })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  await noOverflow(page);
  await expect(filters.getByRole("searchbox")).toBeVisible();
});

test("S8 busca ancorada no topo, 56rem, input 72px e mobile full-screen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Buscar nodes" }).click();
  const dialog = page.getByRole("dialog", { name: "Buscar nodes" });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).toBeTruthy();
  if (box) {
    expect(Math.round(box.width)).toBeLessThanOrEqual(900);
    expect(Math.round(box.width)).toBeGreaterThan(840);
    expect(box.y).toBeLessThan(160);
  }
  const input = dialog.getByRole("combobox", { name: "Buscar nodes" });
  const inputBox = await input.boundingBox();
  expect(inputBox?.height).toBeGreaterThanOrEqual(70);
  await expect(dialog.getByRole("button", { name: "Fechar busca" })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Filtrar busca por tipo" })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Filtrar busca por board" })).toBeVisible();
  await expect(dialog.getByRole("status")).toContainText(/\d+ nodes/);
  await expect(dialog.getByRole("listbox", { name: "Resultados da busca" })).toBeVisible();
  await expect(dialog.getByRole("option").first()).toBeVisible();
  const hints = dialog.locator('[aria-hidden="true"]').filter({ hasText: "navegar" });
  await expect(hints).toContainText("abrir");
  await expect(hints).toContainText("fechar");

  await input.fill("checkout");
  await expect(dialog.getByRole("option", { name: /Checkout em uma etapa/ }).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Buscas recentes após usar a busca.
  await page.getByRole("button", { name: "Buscar nodes" }).click();
  const recentDialog = page.getByRole("dialog", { name: "Buscar nodes" });
  await expect(recentDialog.getByText("Buscas recentes")).toBeVisible();
  await expect(recentDialog.getByRole("button", { name: /checkout/ }).first()).toBeVisible();
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Control+k");
  const mobileDialog = page.getByRole("dialog", { name: "Buscar nodes" });
  await expect(mobileDialog).toBeVisible();
  const mobileBox = await mobileDialog.boundingBox();
  expect(mobileBox && Math.round(mobileBox.x)).toBe(0);
  expect(mobileBox && Math.round(mobileBox.y)).toBe(0);
  expect(mobileBox && Math.round(mobileBox.width)).toBe(390);
  expect(mobileBox && Math.round(mobileBox.height)).toBe(844);
  await noOverflow(page);
  await expect(
    mobileDialog.getByRole("combobox", { name: "Filtrar busca por tipo" }),
  ).toBeVisible();
  await expect(mobileDialog.getByRole("option").first()).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  await page.keyboard.press("Escape");
});

test("S8 nova sessão em tela única com avançado recolhido, validação e mobile", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Nova sessão", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nova sessão" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText("Escolha destino e contexto. Agente e nome ficam como padrão até você mudar."),
  ).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Destino", level: 3 })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Board ou fase de destino" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: /Contexto/ })).toBeVisible();
  await expect(
    dialog.getByText("Sem contexto por enquanto. Você pode adicionar nodes agora ou depois."),
  ).toBeVisible();
  await expect(dialog.getByText("Adicionar contexto")).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Adicionar node ao contexto" })).toBeVisible();

  const summary = dialog.getByRole("button", { name: /Agente e nome/ });
  await expect(summary).toContainText("Agente e nome");
  await expect(summary).toContainText("OpenCode");
  await expect(summary).not.toContainText("Mock Model");
  await expect(dialog.getByRole("heading", { name: "Agente" })).toBeHidden();
  await expect(dialog.getByLabel("Nome da sessão")).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Criar sessão" })).toBeVisible();
  await expect(summary).toHaveAttribute("aria-expanded", "false");

  await summary.click();
  await expect(summary).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.getByRole("heading", { name: "Agente" })).toBeVisible();
  const providers = dialog.getByRole("radiogroup", { name: "Agente" });
  await expect(providers.getByRole("radio")).toHaveCount(3);
  await expect(providers.getByRole("radio", { name: /OpenCode/ })).toBeChecked();
  await expect(providers.getByRole("radio", { name: /Claude Code/ })).toBeDisabled();
  await expect(providers.getByRole("radio", { name: /Codex/ })).toBeDisabled();
  await expect(dialog.getByText(/Mock Model/)).toHaveCount(0);
  await expect(dialog.getByRole("heading", { name: "Nome", level: 3 })).toBeVisible();
  const title = dialog.getByLabel("Nome da sessão");
  await expect(title).toHaveAttribute("required", "");
  await title.fill("");
  await dialog.getByRole("button", { name: "Criar sessão" }).click();
  await expect(dialog.getByText("Dê um nome à sessão.").first()).toBeVisible();
  await expect(title).toBeFocused();
  expect(await seriousViolations(page)).toEqual([]);
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Nova sessão", exact: true }).last().click();
  const mobile = page.getByRole("dialog", { name: "Nova sessão" });
  await expect(mobile).toBeVisible();
  await expect(mobile.getByRole("button", { name: /Agente e nome/ })).toContainText(
    "Agente e nome",
  );
  await expect(mobile.getByRole("button", { name: "Criar sessão" })).toBeVisible();
  await expect(mobile.getByRole("button", { name: "Cancelar" })).toBeVisible();
  await noOverflow(page);

  await mobile.getByRole("button", { name: /Agente e nome/ }).click();
  await expect(mobile.getByRole("heading", { name: "Agente" })).toBeVisible();
  const mobileBody = mobile.locator("form > div").first();
  await expect
    .poll(() => mobileBody.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(0);
  const dialogBox = await mobile.boundingBox();
  if (dialogBox) {
    await page.mouse.move(dialogBox.x + dialogBox.width / 2, dialogBox.y + dialogBox.height / 2);
    await page.mouse.wheel(0, 500);
  }
  await expect.poll(() => mobileBody.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const bodyBox = await mobileBody.boundingBox();
  const titleBox = await mobile.getByLabel("Nome da sessão").boundingBox();
  if (bodyBox && titleBox) {
    expect(titleBox.y).toBeGreaterThanOrEqual(bodyBox.y);
    expect(titleBox.y + titleBox.height).toBeLessThanOrEqual(bodyBox.y + bodyBox.height + 1);
  }
  await noOverflow(page);
});
