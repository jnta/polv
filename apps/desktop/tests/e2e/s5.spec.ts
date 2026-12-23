import { expect, test } from "@playwright/test";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
}

async function loadData(request: import("@playwright/test").APIRequestContext) {
  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  return (await res.json()).data;
}

test.beforeEach(async ({ request }) => {
  await seedExample(request);
});

test("S5 roadmap adds deliverable, opens phase canvas and moves task between phases", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Abrir board Roadmap de integrações", exact: true })
    .click();
  await expect(page.getByText("Template · Roadmap · schema v1")).toBeVisible();
  await expect(page.locator(".polvRoadmapPhase")).toHaveCount(3);

  await page.getByRole("button", { name: "Entregável" }).first().click();
  await expect(page.getByText("Entregável adicionado em Fundação.")).toBeVisible();
  let data = await loadData(request);
  const created = data.nodes.find(
    (n: { title: string; board: string }) => n.title === "Novo entregável" && n.board === "phase",
  );
  expect(created.phase).toBe("foundation");
  expect(created.type).toBe("task");

  await page.getByRole("button", { name: "Abrir canvas" }).first().click();
  await expect(page.getByRole("heading", { name: "Fundação" })).toBeVisible();
  await expect(page.locator(".polvNode")).toHaveCount(5);
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);

  await page
    .getByRole("button", { name: "Abrir board Roadmap de integrações", exact: true })
    .click();
  const source = page.locator('.polvRoadmapPhase[aria-label="Fundação"] .phaseTask', {
    hasText: "Contratos de webhook",
  });
  const target = page.locator('.polvRoadmapPhase[aria-label="Integrações essenciais"]');
  await source.dragTo(target);
  await expect(page.getByText("Entregável movido de fase.")).toBeVisible();
  data = await loadData(request);
  const moved = data.nodes.find((n: { id: string }) => n.id === "rm-contracts");
  expect(moved.phase).toBe("integrations");
  expect(data.nodes.filter((n: { id: string }) => n.id === "rm-contracts")).toHaveLength(1);
});

test("S5 initial board templates create independent instances", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Novo board" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome do board").fill("Meu Kanban");
  await dialog.getByText("Kanban", { exact: true }).click();
  await expect(dialog.getByRole("radio", { name: "Kanban" })).toBeChecked();
  await dialog.getByRole("button", { name: "Criar board" }).click();
  await expect(page.getByRole("heading", { name: "Meu Kanban" })).toBeVisible();
  await expect(page.locator(".polvNode-kanban")).toHaveCount(1);

  const data = await loadData(request);
  const board = Object.values(data.boards as Record<string, { id: string; name: string }>).find(
    (b) => b.name === "Meu Kanban",
  ) as { id: string };
  expect(board.id).toBeTruthy();
  const newKanban = data.nodes.find(
    (n: { board: string; type: string }) => n.board === board.id && n.type === "kanban",
  );
  expect(newKanban.columns).toHaveLength(3);
  const exampleKanban = data.nodes.find((n: { id: string }) => n.id === "kanban-fluxo");
  expect(exampleKanban.columns.map((c: { id: string }) => c.id)).toEqual([
    "col-todo",
    "col-doing",
    "col-done",
  ]);
});
