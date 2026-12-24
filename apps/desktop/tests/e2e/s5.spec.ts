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

test("S5 board creation is always canvas and appearance can be edited", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Novo board" }).click();
  const dialog = page.getByRole("dialog", { name: "Novo board" });
  await dialog.getByLabel("Nome do board").fill("Meu board");
  await expect(dialog.getByRole("radio", { name: "PET" })).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "Sem ícone" })).toBeVisible();
  await dialog.locator('label[title="PET"]').click();
  await dialog.locator('label[title="Verde"]').click();
  await dialog.getByRole("button", { name: "Criar board" }).click();
  await expect(page.getByText("Board “Meu board” criado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Meu board" })).toBeVisible();

  let data = await loadData(request);
  const board = Object.values(
    data.boards as Record<
      string,
      { id: string; name: string; layout: string; color: string; icon: string }
    >,
  ).find((b) => b.name === "Meu board") as {
    id: string;
    name: string;
    layout: string;
    color: string;
    icon: string;
  };
  expect(board.layout).toBe("canvas");
  expect(board.color).toBe("forest");
  expect(board.icon).toBe("paw");
  await expect(page.locator(".polvBoardHead .polvBoardIcon")).toHaveAttribute(
    "data-board-icon",
    "paw",
  );
  expect(data.nodes.filter((n: { board: string }) => n.board === board.id)).toHaveLength(0);

  await page.getByRole("button", { name: "Editar board Meu board" }).click();
  const edit = page.getByRole("dialog", { name: "Editar board" });
  await edit.getByLabel("Nome do board").fill("Meu board editado");
  await edit.locator('label[title="Areia"]').click();
  await edit.locator('label[title="Escudo"]').click();
  await edit.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Board “Meu board editado” atualizado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Meu board editado" })).toBeVisible();
  await expect(page.locator(".polvBoardHead .polvBoardIcon")).toHaveAttribute(
    "data-board-color",
    "sand",
  );
  await expect(page.locator(".polvBoardHead .polvBoardIcon")).toHaveAttribute(
    "data-board-icon",
    "shield",
  );

  data = await loadData(request);
  const updated = data.boards[board.id];
  expect(updated.name).toBe("Meu board editado");
  expect(updated.color).toBe("sand");
  expect(updated.icon).toBe("shield");
  expect(updated.layout).toBe("canvas");

  await page.getByRole("button", { name: "Visão global" }).click();
  const card = page.locator(`article[data-board="${board.id}"]`);
  await expect(card.locator(".boardBadge")).toHaveAttribute("data-board-color", "sand");
  await expect(card.locator(".boardBadge")).toHaveAttribute("data-board-icon", "shield");
  await expect(
    page.getByRole("button", { name: "Abrir board Meu board editado", exact: true }),
  ).toBeVisible();

  // Editar pela visão global e deixar sem ícone: usa a inicial do nome.
  await page.getByRole("button", { name: "Editar board Meu board editado" }).click();
  const editFromCard = page.getByRole("dialog", { name: "Editar board" });
  await editFromCard.locator('label[title="Sem ícone"]').click();
  await editFromCard.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(card.locator(".boardBadge")).toHaveAttribute("data-board-icon", "letter");
  await expect(card.locator(".boardBadge")).toHaveText("M");
  data = await loadData(request);
  expect(data.boards[board.id].icon).toBe("");
});
