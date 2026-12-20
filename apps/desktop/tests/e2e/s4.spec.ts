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

test("S4 note focus edits title with validation and version", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.locator('.polvNode[data-node-id="note-research"]').click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Título da nota")).toHaveValue("Pesquisa de checkout");

  await dialog.getByLabel("Título da nota").fill("");
  await dialog.getByLabel("Texto da nota").click();
  await expect(dialog.getByText("O título não pode ficar vazio.")).toBeVisible();

  const title = dialog.getByLabel("Título da nota");
  await title.fill("Pesquisa de checkout atualizada");
  await dialog.getByLabel("Texto da nota").click();
  await expect(page.getByText("Nota atualizado · versão 2.")).toBeVisible();
  const data = await loadData(request);
  const note = data.nodes.find((n: { id: string }) => n.id === "note-research");
  expect(note.title).toBe("Pesquisa de checkout atualizada");
  expect(note.version).toBe(2);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("S4 document reader, context remove with undo and approval/artifact", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();

  await page.locator('.polvNode[data-node-id="doc-prd"]').click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "PRD · Checkout em uma etapa" })).toBeVisible();
  await expect(dialog.getByText("Problema")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.locator('.polvNode[data-node-id="ctx-checkout"]').click();
  await expect(
    dialog.getByRole("heading", { name: "Contexto · Redesenho do checkout" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Remover Pesquisa de checkout do contexto" }).click();
  await expect(
    page.getByText("“Pesquisa de checkout” removido do contexto. O node permanece no board."),
  ).toBeVisible();
  let data = await loadData(request);
  expect(data.nodes.find((n: { id: string }) => n.id === "ctx-checkout").refs).toEqual(["doc-prd"]);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("Ação desfeita.")).toBeVisible();
  data = await loadData(request);
  expect(data.nodes.find((n: { id: string }) => n.id === "ctx-checkout").refs).toEqual([
    "note-research",
    "doc-prd",
  ]);
  await page.keyboard.press("Escape");

  await page.locator('.polvNode[data-node-id="approval-release"]').click();
  await expect(dialog.getByRole("heading", { name: "Publicar em 5% dos usuários" })).toBeVisible();
  await dialog.getByRole("button", { name: "Aprovar" }).click();
  await expect(page.getByText("Aprovação registrada.")).toBeVisible();
  await expect(dialog.getByText("Aprovada · decisão registrada")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.locator('.polvNode[data-node-id="artifact-preview"]').click();
  await expect(dialog.getByRole("heading", { name: "Prévia · Resumo do pedido" })).toBeVisible();
  await dialog.getByRole("button", { name: "Abrir aprovação vinculada" }).click();
  await expect(dialog.getByRole("heading", { name: "Publicar em 5% dos usuários" })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("S4 kanban and list focus interactions, undo and local checkbox", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Organização", exact: true }).click();

  await page.getByRole("button", { name: "Expandir quadro Kanban: Fluxo de entregas" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox", { name: "Título do quadro" })).toHaveValue(
    "Fluxo de entregas",
  );
  await dialog.getByRole("button", { name: "+ Nova coluna" }).click();
  const prompt = page.getByRole("dialog");
  await prompt.getByLabel("Nome da coluna").fill("Validação");
  await prompt.getByRole("button", { name: "Adicionar coluna" }).click();
  await expect(dialog.getByRole("button", { name: "Validação", exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: "+ Card" }).first().click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: /Pesquisa de checkout/ }).click();
  await expect(
    dialog.getByRole("button", { name: "Remover Pesquisa de checkout do quadro", exact: true }),
  ).toBeVisible();

  await dialog
    .getByRole("button", { name: "Remover Pesquisa de checkout do quadro", exact: true })
    .click();
  await expect(
    page.getByText("Card “Pesquisa de checkout” removido do quadro. O node permanece no board."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(
    dialog.getByRole("button", { name: "Remover Pesquisa de checkout do quadro", exact: true }),
  ).toBeVisible();

  await dialog.getByRole("button", { name: "Remover coluna Validação" }).click();
  await expect(
    page.getByText("Coluna “Validação” removida. Os nodes continuam no board."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(dialog.getByRole("button", { name: "Validação", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  const beforeTask = (await loadData(request)).nodes.find(
    (n: { id: string }) => n.id === "task-resumo",
  );
  await page.getByRole("button", { name: "Expandir lista: Checklist de revisão" }).click();
  const listDialog = page.getByRole("dialog");
  await expect(listDialog.getByRole("textbox", { name: "Título da lista" })).toHaveValue(
    "Checklist de revisão",
  );
  const itemCheckbox = listDialog.getByRole("checkbox", { name: /Resumo do pedido com frete/ });
  await itemCheckbox.click();
  await expect(itemCheckbox).toBeChecked();
  const afterTask = (await loadData(request)).nodes.find(
    (n: { id: string }) => n.id === "task-resumo",
  );
  expect(afterTask.state).toBe(beforeTask.state);
  const list = (await loadData(request)).nodes.find((n: { id: string }) => n.id === "list-revisao");
  expect(
    list.items.find((i: { nodeId: string | null }) => i.nodeId === "task-resumo").checked,
  ).toBe(true);

  await listDialog.getByLabel("Adicionar item à lista").fill("Novo item livre");
  await listDialog.getByLabel("Adicionar item à lista").press("Enter");
  await expect(listDialog.getByText("Novo item livre")).toBeVisible();
  await listDialog.getByRole("button", { name: "Vincular node" }).click();
  const linkDialog = page.getByRole("dialog");
  await linkDialog.getByRole("button", { name: /Contratos de webhook/ }).click();
  await expect(listDialog.getByText("Contratos de webhook")).toBeVisible();
  await page.keyboard.press("Escape");
});
