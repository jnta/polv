import { expect, test } from "@playwright/test";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
}

test.beforeEach(async ({ request }) => {
  await seedExample(request);
});

test("exclusão acessível por barra de seleção, menu de contexto, teclado e rótulos", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();

  // 1) Barra de seleção: selecionar uma nota com Shift e excluir pelo botão rotulado
  const note = page.locator('.polvNode[data-node-id="note-research"]');
  await note.click({ modifiers: ["Shift"] });
  const toolbar = page.getByRole("toolbar", { name: "Seleção" });
  await expect(toolbar).toBeVisible();
  await toolbar.getByRole("button", { name: "Excluir" }).click();
  const confirmNote = page.getByRole("dialog", { name: "Excluir a nota “Pesquisa de checkout”?" });
  await expect(confirmNote).toBeVisible();
  await confirmNote.getByRole("button", { name: "Excluir nota" }).click();
  await expect(page.getByText("Nota excluída.")).toBeVisible();
  await expect(note).toHaveCount(0);

  // 2) Clique direito abre menu de contexto com Abrir/Excluir
  const doc = page.locator('.polvNode[data-node-id="doc-prd"]');
  await doc.click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Ações do node" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Abrir" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Excluir" }).click();
  const confirmDoc = page.getByRole("dialog", {
    name: "Excluir o documento “PRD · Checkout em uma etapa”?",
  });
  await expect(confirmDoc).toBeVisible();
  await confirmDoc.getByRole("button", { name: "Manter documento" }).click();
  await expect(doc).toBeVisible();
  await page.keyboard.press("Escape");

  // 3) Tecla Delete exclui o node selecionado (com confirmação)
  const approval = page.locator('.polvNode[data-node-id="approval-release"]');
  await approval.click({ modifiers: ["Shift"] });
  await page.keyboard.press("Delete");
  const confirmApproval = page.getByRole("dialog", {
    name: "Excluir a aprovação “Publicar em 5% dos usuários”?",
  });
  await expect(confirmApproval).toBeVisible();
  await confirmApproval.getByRole("button", { name: "Excluir aprovação" }).click();
  await expect(page.getByText("Aprovação excluída.")).toBeVisible();
  await expect(approval).toHaveCount(0);

  // 4) Exclusão múltipla pela barra de seleção
  const session = page.locator('.polvNode[data-node-id="session-review"]');
  const taskCotacao = page.locator('.polvNode[data-node-id="task-cotacao"]');
  await session.click({ modifiers: ["Shift"] });
  await taskCotacao.click({ modifiers: ["Shift"] });
  await expect(toolbar).toContainText("2 selecionados");
  await toolbar.getByRole("button", { name: "Excluir" }).click();
  const confirmMany = page.getByRole("dialog", { name: "Excluir 2 nodes?" });
  await expect(confirmMany).toBeVisible();
  await confirmMany.getByRole("button", { name: "Excluir 2 nodes" }).click();
  await expect(page.getByText("2 nodes excluídos.")).toBeVisible();
  await expect(session).toHaveCount(0);
  await expect(taskCotacao).toHaveCount(0);

  // 5) Sala da Task: botão "Excluir" rotulado e tecla Delete
  await page
    .getByRole("button", { name: "Abrir Sala da task: Resumo do pedido com frete" })
    .click();
  const room = page.getByRole("dialog", { name: "Resumo do pedido com frete" });
  const roomDelete = room.getByRole("button", { name: "Excluir task: Resumo do pedido com frete" });
  await expect(roomDelete).toBeVisible();
  await expect(roomDelete).toContainText("Excluir");
  await page.keyboard.press("Delete");
  const confirmTaskKey = page.getByRole("dialog", {
    name: "Excluir a task “Resumo do pedido com frete”?",
  });
  await expect(confirmTaskKey).toBeVisible();
  await confirmTaskKey.getByRole("button", { name: "Manter task" }).click();
  await roomDelete.click();
  const confirmTask = page.getByRole("dialog", {
    name: "Excluir a task “Resumo do pedido com frete”?",
  });
  await confirmTask.getByRole("button", { name: "Excluir task" }).click();
  await expect(page.getByText("Task excluída.")).toBeVisible();
  await expect(page.locator('.polvNode[data-node-id="task-resumo"]')).toHaveCount(0);

  // 6) Foco expandido: botão Excluir rotulado e atalho Delete
  await page.locator('.polvNode[data-node-id="doc-prd"] .polvExpandBtn').click();
  const focus = page.getByRole("dialog", { name: "PRD · Checkout em uma etapa" });
  const focusDelete = focus.getByRole("button", {
    name: "Excluir documento: PRD · Checkout em uma etapa",
  });
  await expect(focusDelete).toBeVisible();
  await expect(focusDelete).toContainText("Excluir");
  await page.keyboard.press("Delete");
  const confirmFocus = page.getByRole("dialog", {
    name: "Excluir o documento “PRD · Checkout em uma etapa”?",
  });
  await expect(confirmFocus).toBeVisible();
  await confirmFocus.getByRole("button", { name: "Manter documento" }).click();
  await page.keyboard.press("Escape");
  await expect(focus).toHaveCount(0);

  // 7) Visão global: excluir board pelo card (com confirmação)
  await page.getByRole("button", { name: "Visão global" }).click();
  const card = page.locator('article[data-board="organizacao"]');
  await card.getByRole("button", { name: "Excluir board Organização" }).click();
  const confirmBoard = page.getByRole("dialog", { name: "Excluir o board “Organização”?" });
  await expect(confirmBoard).toBeVisible();
  await confirmBoard.getByRole("button", { name: "Manter board" }).click();
  await expect(card).toBeVisible();
});
