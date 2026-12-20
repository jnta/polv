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

test("S7 search opens by Ctrl+K, slash and rail, searches FTS accent-insensitively with filters, snippets and keyboard", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Buscar nodes" })).toBeEnabled();

  await page.keyboard.press("Control+k");
  let dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Buscar nodes" })).toBeVisible();
  const input = dialog.getByRole("combobox", { name: "Buscar nodes" });
  await expect(input).toBeFocused();
  await expect(dialog.getByRole("status").filter({ hasText: "24 nodes" })).toBeVisible();
  await expect(dialog.getByRole("option")).toHaveCount(24);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.keyboard.press("/");
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Buscar nodes" }).click();
  dialog = page.getByRole("dialog");
  const searchInput = dialog.getByRole("combobox", { name: "Buscar nodes" });
  await searchInput.fill("cotacao");
  await expect(dialog.getByRole("option", { name: /Cotação de frete por CEP/ })).toBeVisible();

  await searchInput.fill("frete");
  await expect(dialog.getByRole("option", { name: /Sessão · Ideação de checkout/ })).toContainText(
    "snapshot ativo",
  );
  await expect(dialog.locator("mark").first()).toBeVisible();

  await searchInput.fill("idempotencia");
  await expect(dialog.getByRole("option", { name: /Modelo de idempotência/ })).toBeVisible();

  await dialog.getByRole("combobox", { name: "Filtrar busca por tipo" }).click();
  await page.getByRole("option", { name: "Task", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("1 node");
  await dialog.getByRole("combobox", { name: "Filtrar busca por board" }).click();
  await page.getByRole("option", { name: "Roadmap · Fundação" }).click();
  await expect(dialog.getByRole("option")).toHaveCount(1);
  await expect(dialog.getByRole("option", { name: /Modelo de idempotência/ })).toBeVisible();

  await searchInput.fill("termo sem resultado xyz");
  await expect(dialog.getByText("Nenhum node encontrado")).toBeVisible();
  await dialog.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(searchInput).toHaveValue("");
  await expect(dialog.getByRole("status").filter({ hasText: "24 nodes" })).toBeVisible();
  await expect(searchInput).toBeFocused();

  await searchInput.fill("descobri");
  const firstOption = dialog.getByRole("option", { name: /Pesquisa de checkout/ });
  await expect(firstOption).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Pesquisa de checkout" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Buscar nodes" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Buscas recentes")).toBeVisible();
  const recent = dialog.getByRole("button", { name: "descobri", exact: true });
  await expect(recent).toBeVisible();
  await recent.click();
  await expect(dialog.getByRole("combobox", { name: "Buscar nodes" })).toHaveValue("descobri");
  await page.keyboard.press("Escape");
});

test("S7 search covers loading, error with retry, empty workspace and stays navigable by Tab", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Buscar nodes" })).toBeVisible();
  await page.route("**/__ipc/workspace_search", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Buscando em títulos, textos e tags…")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("status").filter({ hasText: "24 nodes" })).toBeVisible();
  await page.unroute("**/__ipc/workspace_search");
  await page.keyboard.press("Escape");

  await page.route("**/__ipc/workspace_search", async (route) => {
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, code: "store", message: "Índice local indisponível." }),
    });
  });
  await page.keyboard.press("Control+k");
  const errorDialog = page.getByRole("dialog");
  await expect(errorDialog.getByRole("alert")).toContainText("Não foi possível buscar agora.");
  await page.unroute("**/__ipc/workspace_search");
  await errorDialog.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(errorDialog.getByRole("status").filter({ hasText: "24 nodes" })).toBeVisible();
  await page.keyboard.press("Escape");

  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_set_onboarded", {
    data: { value: true },
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Buscar nodes" })).toBeVisible();
  await page.keyboard.press("Control+k");
  const emptyDialog = page.getByRole("dialog");
  await expect(emptyDialog.getByText("Nenhum node no workspace")).toBeVisible();
});

test("S7 memory page filters contexts and sessions, keeps focus while typing and opens node focus", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Memória de contextos" }).click();
  await expect(page.getByRole("button", { name: "Memória de contextos" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const heading = page.getByRole("heading", { name: "Memória", level: 1 });
  await expect(heading).toBeFocused();
  await expect(page.locator(".react-flow")).toHaveCount(0);
  const stats = page.locator("header");
  await expect(stats.getByText("1 contexto")).toBeVisible();
  await expect(stats.getByText("2 sessões")).toBeVisible();
  await expect(stats.getByText("1 com snapshot")).toBeVisible();
  await expect(page.getByRole("region", { name: "Contextos reutilizáveis" })).toBeVisible();

  const filter = page.getByRole("searchbox", { name: "Filtrar contextos e sessões" });
  await filter.fill("revisão");
  await expect(filter).toBeFocused();
  await expect(page.getByText("Sessão · Revisão de critérios")).toBeVisible();
  await expect(page.getByRole("region", { name: "Contextos reutilizáveis" })).toHaveCount(0);
  await filter.fill("termo sem resultado xyz");
  await expect(page.getByText("Nenhum resultado com estes filtros")).toBeVisible();
  await expect(page.getByRole("button", { name: "Limpar filtros" }).first()).toBeEnabled();
  await page.getByRole("button", { name: "Limpar filtros" }).first().click();
  await expect(filter).toHaveValue("");
  await expect(filter).toBeFocused();
  await expect(page.getByText("Contexto · Redesenho do checkout")).toBeVisible();

  await page.getByRole("checkbox", { name: "Só sessões com snapshot" }).click();
  await expect(page.getByRole("region", { name: "Contextos reutilizáveis" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Sessões e snapshots" })).toContainText(
    "Snapshot ativo (2)",
  );
  await expect(page.getByText("Sem snapshot")).toHaveCount(0);
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await page.getByRole("combobox", { name: "Filtrar memória por board" }).click();
  await page.getByRole("option", { name: "Checkout", exact: true }).click();
  await expect(page.getByText("Contexto · Redesenho do checkout")).toBeVisible();

  await page.getByRole("button", { name: "Abrir contexto" }).click();
  const focus = page.getByRole("dialog");
  await expect(
    focus.getByRole("heading", { name: "Contexto · Redesenho do checkout" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Memória", level: 1 })).toBeFocused();
});

test("S7 memory new session wizard opens on step 2 prefilled, creates session and closes memory", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Memória de contextos" }).click();
  await page.getByRole("button", { name: "Nova sessão com contexto" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Nova sessão" })).toBeVisible();
  await expect(dialog.getByText(/Passo 2 de 3 · Contexto/)).toBeVisible();
  await expect(dialog.getByText("Pesquisa de checkout")).toBeVisible();
  await expect(dialog.getByText("PRD · Checkout em uma etapa")).toBeVisible();
  await dialog.getByRole("button", { name: "Remover Pesquisa de checkout do contexto" }).click();
  await expect(
    dialog.getByRole("button", { name: "Remover Pesquisa de checkout do contexto" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Continuar" }).click();
  await expect(dialog.getByText(/Passo 3 de 3 · Agente e nome/)).toBeVisible();
  const title = dialog.getByLabel("Nome da sessão");
  await expect(title).toHaveValue("Sessão · Redesenho do checkout");
  await title.fill("");
  await dialog.getByRole("button", { name: "Criar sessão" }).click();
  await expect(dialog.getByText("Dê um nome à sessão.").first()).toBeVisible();
  await title.fill("Sessão · Nova descoberta");
  await dialog.getByRole("button", { name: "Criar sessão" }).click();
  await expect(page.getByText("Sessão criada com 1 fonte de contexto.")).toBeVisible();
  const focus = page.getByRole("dialog");
  await expect(focus.getByRole("heading", { name: "Sessão · Nova descoberta" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Abrir board Checkout", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  const data = await loadData(request);
  const session = data.nodes.find((n: { title: string }) => n.title === "Sessão · Nova descoberta");
  expect(session.type).toBe("session");
  expect(session.context).toEqual(["doc-prd"]);
  expect(session.snapshot).toEqual({ "doc-prd": session.snapshot["doc-prd"] });
  expect(session.tags).toEqual(["ia", "checkout"]);
});

test("S7 FTS index reflects edits in the same workspace", async ({ page, request }) => {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_update_node", {
    data: {
      id: "note-research",
      patch: { title: "Pesquisa Original XYZ" },
      bumpVersion: true,
    },
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Buscar nodes" })).toBeVisible();
  await page.keyboard.press("Control+k");
  let dialog = page.getByRole("dialog");
  let input = dialog.getByRole("combobox", { name: "Buscar nodes" });
  await input.fill("original xyz");
  await expect(dialog.getByRole("option", { name: /Original XYZ/ })).toBeVisible();
  await page.keyboard.press("Escape");

  await request.post("http://127.0.0.1:4174/__ipc/workspace_update_node", {
    data: {
      id: "note-research",
      patch: { title: "Cupom Único" },
      bumpVersion: true,
    },
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Buscar nodes" })).toBeVisible();
  await page.keyboard.press("Control+k");
  dialog = page.getByRole("dialog");
  input = dialog.getByRole("combobox", { name: "Buscar nodes" });
  await input.fill("original xyz");
  await expect(dialog.getByText("Nenhum node encontrado")).toBeVisible();
  await input.fill("cupom unico");
  await expect(dialog.getByRole("option", { name: /Cupom Único/ })).toBeVisible();
});
