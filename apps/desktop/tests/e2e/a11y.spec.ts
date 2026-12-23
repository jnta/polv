import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
});

test("workspace, focus dialog and 320px have no serious or critical axe violations", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const board = await new AxeBuilder({ page }).analyze();
  const boardSerious = board.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(
    boardSerious.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => ({ target: n.target, html: n.html, summary: n.failureSummary })),
    })),
  ).toEqual([]);

  await page.locator('.polvNode[data-node-id="note-research"]').click();
  const focus = await new AxeBuilder({ page }).analyze();
  const focusSerious = focus.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(focusSerious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Abrir Sala da task: Checkout em uma etapa" }).click();
  const room = await new AxeBuilder({ page }).analyze();
  const roomSerious = room.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(roomSerious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Configurações" }).click();
  const settings = await new AxeBuilder({ page }).analyze();
  const settingsSerious = settings.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(settingsSerious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  await page.getByRole("button", { name: "Voltar ao workspace" }).click();

  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole("button", { name: "Abrir navegação" }).click();
  await page.getByRole("button", { name: "Abrir board Organização", exact: true }).click();
  const mobile = await new AxeBuilder({ page }).analyze();
  const mobileSerious = mobile.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(mobileSerious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});

test("board creation and edit dialogs have no axe violations and fit small screens", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Novo board" }).click();
  const dialog = page.getByRole("dialog", { name: "Novo board" });
  await expect(dialog).toBeVisible();
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth))
      .toBe(false);
    const result = await new AxeBuilder({ page }).analyze();
    const serious = result.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  }
  await dialog.getByRole("button", { name: "Cancelar" }).click();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Editar board Checkout" }).click();
  const edit = page.getByRole("dialog", { name: "Editar board" });
  await expect(edit).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth))
    .toBe(false);
  const editResult = await new AxeBuilder({ page }).analyze();
  const editSerious = editResult.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(editSerious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});
