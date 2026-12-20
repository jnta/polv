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
