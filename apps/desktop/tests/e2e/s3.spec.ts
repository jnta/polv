import { expect, test } from "@playwright/test";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  const payload = await res.json();
  return payload.data as {
    nodes: { id: string; title: string; x: number; y: number; type: string }[];
  };
}

test.beforeEach(async ({ request }) => {
  await seedExample(request);
});

test("S3 filters intersect, preserve positions and clear restores", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await expect(page.locator(".polvNode")).toHaveCount(10);

  await page.getByRole("button", { name: "Filtros" }).click();
  await expect(page.getByRole("button", { name: "Fechar filtros" })).toBeVisible();
  await page.getByRole("button", { name: /Precisa de você/ }).click();
  await expect(page.locator(".polvNode")).toHaveCount(2);
  await page.getByRole("combobox", { name: "Filtrar por tipo de node" }).click();
  await page.getByRole("option", { name: "Nota", exact: true }).click();
  await expect(page.locator(".polvNode")).toHaveCount(0);

  await page.getByRole("combobox", { name: "Filtrar por tipo de node" }).click();
  await page.getByRole("option", { name: "Todos os tipos" }).click();
  await page.getByRole("button", { name: "Limpar" }).click();
  await expect(page.locator(".polvNode")).toHaveCount(10);

  await page.getByRole("combobox", { name: "Filtrar por tag" }).click();
  await page.getByRole("option", { name: "pesquisa", exact: true }).click();
  await expect(page.locator(".polvNode")).toHaveCount(1);
  await page.getByRole("button", { name: "Limpar" }).click();
  await expect(page.locator(".polvNode")).toHaveCount(10);
  await page.getByRole("button", { name: "Fechar filtros" }).click();
});

test("S3 selection bar creates context and relation", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.locator('.polvNode[data-node-id="note-research"]').click({ modifiers: ["Shift"] });
  await expect(page.getByText("1 selecionado")).toBeVisible();
  await page.locator('.polvNode[data-node-id="doc-prd"]').click({ modifiers: ["Shift"] });
  await expect(page.getByText("2 selecionados")).toBeVisible();

  await page.getByRole("button", { name: "Criar contexto" }).click();
  await expect(page.getByText("Contexto criado com 2 fontes.")).toBeVisible();
  await expect(page.locator(".polvNode")).toHaveCount(11);
  await page.getByRole("button", { name: "Limpar", exact: true }).last().click();

  await page.locator('.polvNode[data-node-id="note-research"]').click({ modifiers: ["Shift"] });
  await page.locator('.polvNode[data-node-id="doc-prd"]').click({ modifiers: ["Shift"] });
  await page.getByRole("button", { name: "Relacionar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Relacionar nodes" })).toBeVisible();
  await page.getByRole("button", { name: "Criar relação" }).click();
  await expect(page.getByText("Relação criada.")).toBeVisible();

  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  const data = (await res.json()).data;
  expect(data.edges).toHaveLength(11);
  expect(
    data.edges.some(
      (e: { from: string; to: string; type: string }) =>
        e.from === "note-research" && e.to === "doc-prd" && e.type === "context",
    ),
  ).toBe(true);
});

test("S3 node drag persists and + menu creates node at center", async ({ page, request }) => {
  const before = await seedExample(request);
  const noteBefore = before.nodes.find((n: { id: string }) => n.id === "note-research") as
    | { x: number; y: number }
    | undefined;
  if (!noteBefore) throw new Error("nota do exemplo ausente");
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const node = page.locator('.polvNode[data-node-id="note-research"]');
  const box = await node.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 70, box.y + box.height / 2 + 45, { steps: 8 });
    await page.mouse.up();
  }
  await expect
    .poll(async () => {
      const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
      const n = (await res.json()).data.nodes.find((x: { id: string }) => x.id === "note-research");
      return { x: n.x, y: n.y };
    })
    .not.toEqual({ x: noteBefore.x, y: noteBefore.y });

  await page.getByRole("button", { name: "Novo node" }).click();
  await page.getByRole("menuitem", { name: "Nota" }).click();
  await expect(page.locator(".polvNode")).toHaveCount(11);
  await expect(page.locator(".polvNode").last()).toContainText("Nova nota");
  await page.reload();
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await expect(page.locator(".polvNode")).toHaveCount(11);
});

test("S3 + menu creates a task and opens its room, then Escape returns to the board", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Novo node" }).click();
  await page.getByRole("menuitem", { name: "Task" }).click();
  const room = page.getByRole("dialog", { name: "Nova task" });
  await expect(room).toBeVisible();
  await expect(
    page.getByText("Task criada. Defina o objetivo e os critérios na Sala."),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(room).toHaveCount(0);
  await expect(
    page.locator(".polvNode-task[data-node-id]").filter({ hasText: "Nova task" }),
  ).toHaveCount(1);

  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  const data = (await res.json()).data;
  const created = data.nodes.find((n: { title: string }) => n.title === "Nova task");
  expect(created.type).toBe("task");
  expect(created.board).toBe("checkout");
  expect(created.state).toBe("plan");
  expect(created.needs).toBe(false);
  expect(created.criteria).toHaveLength(1);
});

test("S3 canvas cursor follows tool and H toggles hand panning", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const pane = page.locator(".react-flow__pane");
  const hand = page.getByRole("button", { name: "Mão" });
  const select = page.getByRole("button", { name: "Selecionar" });
  const cursor = () => pane.evaluate((el) => getComputedStyle(el).cursor);
  const viewport = page.locator(".react-flow__viewport");

  await expect(select).toHaveAttribute("aria-pressed", "true");
  await expect(hand).toHaveAttribute("aria-pressed", "false");
  await expect.poll(cursor).toBe("default");
  await hand.click();
  await expect(hand).toHaveAttribute("aria-pressed", "true");
  await expect(select).toHaveAttribute("aria-pressed", "false");
  await expect.poll(cursor).toBe("grab");
  await select.click();
  await expect(select).toHaveAttribute("aria-pressed", "true");
  await expect.poll(cursor).toBe("default");

  const before = await viewport.evaluate((el) => (el as HTMLElement).style.transform);
  await page.keyboard.press("h");
  await expect(hand).toHaveAttribute("aria-pressed", "true");
  await expect(select).toHaveAttribute("aria-pressed", "false");
  await expect.poll(cursor).toBe("grab");
  await page.mouse.move(1340, 260);
  await page.mouse.down();
  await page.mouse.move(1290, 220, { steps: 6 });
  await page.mouse.up();
  const after = await viewport.evaluate((el) => (el as HTMLElement).style.transform);
  expect(after).not.toBe(before);
  await page.keyboard.press("h");
  await expect(hand).toHaveAttribute("aria-pressed", "false");
  await expect(select).toHaveAttribute("aria-pressed", "true");
  await expect.poll(cursor).toBe("default");
});

test("S3 H toggles hand after closing a dialog and from toolbar focus", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.locator('.polvNode[data-node-id="note-research"] .polvExpandBtn').click();
  await expect(page.getByRole("dialog", { name: "Pesquisa de checkout" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const pane = page.locator(".react-flow__pane");
  const hand = page.getByRole("button", { name: "Mão" });
  const select = page.getByRole("button", { name: "Selecionar" });
  const viewport = page.locator(".react-flow__viewport");
  const cursor = () => pane.evaluate((el) => getComputedStyle(el).cursor);

  await page.keyboard.press("h");
  await expect(hand).toHaveAttribute("aria-pressed", "true");
  await expect(select).toHaveAttribute("aria-pressed", "false");
  await expect.poll(cursor).toBe("grab");
  const before = await viewport.evaluate((el) => (el as HTMLElement).style.transform);
  const node = page.locator('.polvNode[data-node-id="note-research"]');
  const box = await node.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40, {
      steps: 6,
    });
    await page.mouse.up();
  }
  const after = await viewport.evaluate((el) => (el as HTMLElement).style.transform);
  expect(after).not.toBe(before);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("h");
  await expect(hand).toHaveAttribute("aria-pressed", "false");
  await expect(select).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Filtros" }).focus();
  await page.keyboard.press("h");
  await expect(hand).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Fechar filtros" })).toHaveCount(0);
  await page.keyboard.press("h");
  await expect(select).toHaveAttribute("aria-pressed", "true");
});

test("S3 node drag is not limited to the invisible board rectangle", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const node = page.locator('.polvNode[data-node-id="note-research"]');
  const box = await node.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    const startY = box.y + box.height / 2;
    const endY = Math.max(2, startY - 230);
    await page.mouse.move(box.x + box.width / 2, startY);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, endY, { steps: 10 });
    await page.mouse.up();
  }
  await expect
    .poll(async () => {
      const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
      const n = (await res.json()).data.nodes.find(
        (item: { id: string }) => item.id === "note-research",
      );
      return n.y as number;
    })
    .toBeLessThan(0);
});

test("S3 + menu inicia nova sessão e redireciona fábrica ausente para configuração", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Novo node" }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Nova sessão" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Instanciar fábrica" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Nova sessão" }).click();
  const wizard = page.getByRole("dialog", { name: "Nova sessão" });
  await expect(wizard).toBeVisible();
  await expect(wizard.getByRole("combobox", { name: "Board ou fase de destino" })).toContainText(
    "Checkout",
  );
  await page.keyboard.press("Escape");
  await expect(wizard).toHaveCount(0);

  await page.getByRole("button", { name: "Novo node" }).click();
  await page.getByRole("menuitem", { name: "Instanciar fábrica" }).click();
  await expect(page.getByRole("heading", { name: "Fábrica", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nova fábrica" })).toBeVisible();
});
