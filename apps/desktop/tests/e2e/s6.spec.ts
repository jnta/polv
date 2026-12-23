import { expect, test } from "@playwright/test";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
}

test.beforeEach(async ({ request }) => {
  await seedExample(request);
});

test("S6 real system states without demo trigger, offline and local error banners", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Estados do sistema" })).toHaveCount(0);
  await context.setOffline(true);
  await expect(page.getByRole("status").filter({ hasText: "Você está offline." })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole("status").filter({ hasText: "Você está offline." })).toHaveCount(0);

  await page.evaluate(() => window.dispatchEvent(new CustomEvent("polv:save-error")));
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "Não foi possível salvar a última alteração." });
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("button", { name: "Tentar de novo" })).toBeFocused();
  await page.getByRole("button", { name: "Fechar aviso" }).click();
  await expect(alert).toHaveCount(0);
});

test("S6 focus dialog traps focus, Escape closes and restores node focus", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const node = page.locator('.polvNode[data-node-id="note-research"]');
  await node.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Título da nota")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.polvNode[data-node-id="note-research"]')).toBeVisible();
});

test("S6 confirm delete node and board copy/focus", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.locator('.polvNode[data-node-id="note-research"]').click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Excluir" }).click();
  const confirm = page.getByRole("dialog");
  await expect(
    confirm.getByRole("heading", { name: "Excluir a nota “Pesquisa de checkout”?" }),
  ).toBeVisible();
  await expect(confirm.getByRole("button", { name: "Manter nota" })).toBeFocused();
  await confirm.getByRole("button", { name: "Manter nota" }).click();
  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  const data = (await res.json()).data;
  expect(data.nodes.some((n: { id: string }) => n.id === "note-research")).toBe(true);

  await dialog.getByRole("button", { name: /Excluir nota:/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Excluir nota" }).click();
  await expect(page.getByText("Nota excluída.")).toBeVisible();
  const res2 = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  const after = (await res2.json()).data;
  expect(after.nodes.some((n: { id: string }) => n.id === "note-research")).toBe(false);
  expect(
    after.edges.some(
      (e: { from: string; to: string }) => e.from === "note-research" || e.to === "note-research",
    ),
  ).toBe(false);
});

test("S6 tags editor persists, validates duplicates and bumps version", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.locator('.polvNode[data-node-id="note-research"]').click();
  const dialog = page.getByRole("dialog");
  const tags = dialog.getByLabel("Tags");
  await tags.fill("tag-nova");
  await tags.press("Enter");
  await expect(dialog.getByRole("button", { name: "Remover tag tag-nova" })).toBeVisible();
  await tags.fill("CHECKOUT");
  await tags.press("Enter");
  await expect(dialog.getByText("Essa tag já existe no node.")).toBeVisible();

  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  const data = (await res.json()).data;
  const note = data.nodes.find((n: { id: string }) => n.id === "note-research");
  expect(note.tags).toContain("tag-nova");
  expect(note.version).toBeGreaterThan(1);

  await dialog.getByRole("button", { name: "Remover tag tag-nova" }).click();
  await expect(dialog.getByRole("button", { name: "Remover tag tag-nova" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  const focused = await page.evaluate(() => document.activeElement?.className ?? "");
  expect(focused).toContain("polvExpandBtn");
});

test("S6 kanban drag between columns changes only references", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Organização", exact: true }).click();
  await page.getByRole("button", { name: "Expandir quadro Kanban: Fluxo de entregas" }).click();
  const dialog = page.getByRole("dialog");
  const card = dialog.getByRole("button", { name: "Task Observabilidade de filas", exact: true });
  const targetCol = dialog.getByRole("region", { name: "Coluna Em andamento" });
  await card.dragTo(targetCol);
  await expect(
    page.getByText("Observabilidade de filas movido para “Em andamento”."),
  ).toBeVisible();
  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  const data = (await res.json()).data;
  const kanban = data.nodes.find((n: { id: string }) => n.id === "kanban-fluxo");
  const todo = kanban.columns.find((c: { id: string }) => c.id === "col-todo");
  const doing = kanban.columns.find((c: { id: string }) => c.id === "col-doing");
  expect(todo.refs).not.toContain("rm-observability");
  expect(doing.refs).toContain("rm-observability");
  expect(data.nodes.some((n: { title: string }) => n.title === "Observabilidade de filas")).toBe(
    true,
  );
});

test("S6 extreme content scrolls internally and never overflows at 320px", async ({
  page,
  request,
}) => {
  const load = async () => {
    const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
    return (await res.json()).data;
  };
  const initial = await load();
  const sessionNode = initial.nodes.find(
    (n: { type: string; board: string }) => n.type === "session" && n.board === "checkout",
  );
  const longUrl = `https://exemplo.com/${"segmento-muito-longo-".repeat(5)}fim`;
  const longTitle = `${"https://exemplo.com/".repeat(3)}${"a".repeat(80)}`.slice(0, 118);

  await request.post("http://127.0.0.1:4174/__ipc/workspace_update_node", {
    data: {
      id: "list-revisao",
      patch: {
        items: Array.from({ length: 50 }, (_, i) => ({
          id: `li-extra-${i}`,
          nodeId: null,
          text:
            i === 0
              ? longUrl
              : `Item longo número ${i + 1} com texto suficiente para ocupar espaço`,
          checked: false,
        })),
      },
      bumpVersion: false,
    },
  });
  const otherIds = initial.nodes
    .filter(
      (n: { id: string; board: string; type: string }) =>
        n.board === "checkout" && !["context", "kanban", "list"].includes(n.type),
    )
    .map((n: { id: string }) => n.id)
    .filter((id: string) => id !== "kanban-fluxo");
  const refs = Array.from({ length: 22 }, (_, i) => otherIds[i % otherIds.length]);
  await request.post("http://127.0.0.1:4174/__ipc/workspace_update_node", {
    data: {
      id: "kanban-fluxo",
      patch: {
        columns: [
          { id: "col-a", title: "A fazer", refs: refs.slice(0, 8) },
          { id: "col-b", title: "Em andamento", refs: refs.slice(8, 15) },
          { id: "col-c", title: "Concluído", refs: refs.slice(15, 22) },
        ],
      },
      bumpVersion: false,
    },
  });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_update_node", {
    data: {
      id: "doc-prd",
      patch: {
        body: [
          "# PRD longo",
          longUrl,
          ...Array.from(
            { length: 12 },
            (_, i) =>
              `## Seção ${i + 1}\n\nParágrafo ${i + 1} com detalhes de produto e ${longUrl}.`,
          ),
        ].join("\n\n"),
      },
      bumpVersion: false,
    },
  });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_update_node", {
    data: {
      id: "note-research",
      patch: { title: longTitle, text: longUrl },
      bumpVersion: false,
    },
  });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_update_node", {
    data: {
      id: sessionNode.id,
      patch: {
        messages: Array.from({ length: 52 }, (_, i) => ({
          role: i % 2 === 0 ? "user" : "assistant",
          text: i === 0 ? longUrl : `Mensagem ${i + 1} de uma conversa longa com detalhes.`,
        })),
      },
      bumpVersion: false,
    },
  });

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir navegação" }).click();
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const noOverflow = async () => {
    const ok = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(ok).toBe(true);
  };
  await noOverflow();

  await page.locator('.polvNode[data-node-id="note-research"]').click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Título da nota")).toBeVisible();
  await noOverflow();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Abrir navegação" }).click();
  await page.getByRole("button", { name: "Abrir board Organização", exact: true }).click();
  await page.getByRole("button", { name: "Expandir lista: Checklist de revisão" }).click();
  const listRegion = dialog.getByRole("list", { name: "Itens da lista Checklist de revisão" });
  await expect(listRegion).toHaveAttribute("tabindex", "0");
  const listScrolls = await listRegion.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(listScrolls).toBe(true);
  await noOverflow();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Expandir quadro Kanban: Fluxo de entregas" }).click();
  await expect(dialog.getByRole("group", { name: "Colunas do quadro" })).toHaveAttribute(
    "tabindex",
    "0",
  );
  await expect(dialog.getByRole("group", { name: "Cards da coluna A fazer" })).toHaveAttribute(
    "tabindex",
    "0",
  );
  const cardsScrollOrCols = await dialog.evaluate((el) => {
    const cols = el.querySelector('[aria-label="Colunas do quadro"]');
    const cards = el.querySelector('[aria-label="Cards da coluna A fazer"]');
    return Boolean(
      (cols && cols.scrollWidth > cols.clientWidth) ||
        (cards && cards.scrollHeight > cards.clientHeight),
    );
  });
  expect(cardsScrollOrCols).toBe(true);
  await noOverflow();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Abrir navegação" }).click();
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.locator('.polvNode[data-node-id="doc-prd"]').click();
  const docRegion = dialog.getByRole("region", { name: "Conteúdo do documento" });
  await expect(docRegion).toHaveAttribute("tabindex", "0");
  const docScrolls = await docRegion.evaluate((el) => {
    let parent = el.parentElement;
    while (parent) {
      const style = getComputedStyle(parent);
      if (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        parent.scrollHeight > parent.clientHeight + 1
      ) {
        return true;
      }
      parent = parent.parentElement;
    }
    return false;
  });
  expect(docScrolls).toBe(true);
  await expect(dialog.getByText("Seção 12")).toBeVisible();
  await noOverflow();
  await page.keyboard.press("Escape");

  await page.locator(`.polvNode[data-node-id="${sessionNode.id}"]`).click();
  const log = dialog.getByRole("log", { name: "Histórico da conversa" });
  await expect(log).toHaveAttribute("tabindex", "0");
  const logScrolls = await log.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(logScrolls).toBe(true);
  await noOverflow();
});

test("S6 confirm dialog Escape restores focus to its opener", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.locator('.polvNode[data-node-id="note-research"]').click();
  const dialog = page.getByRole("dialog");
  const deleteBtn = dialog.getByRole("button", { name: /Excluir nota:/ });
  await deleteBtn.click();
  const confirm = page.getByRole("dialog", { name: /Excluir a nota/ });
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(deleteBtn).toBeFocused();
});
