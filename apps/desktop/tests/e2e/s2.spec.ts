import { expect, test } from "@playwright/test";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
}

test.beforeEach(async ({ request }) => {
  await seedExample(request);
});

test("S2 shell, global view and board views render example workspace", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("24 nodes")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Abrir board Checkout", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Abrir board Roadmap de integrações", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Abrir board Organização", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".react-flow__node-board, .react-flow__node-roadmapBoard")).toHaveCount(
    3,
  );
  await expect(page.locator(".react-flow__node-polvNode")).toHaveCount(12);

  await expect(page.getByRole("button", { name: "Excluir board" })).toHaveCount(0);
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
  await expect(page.locator(".polvNode")).toHaveCount(10);
  await expect(page.locator(".react-flow__edge")).toHaveCount(7);
  await expect(page.getByRole("button", { name: "contexto", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "contexto", exact: true }).click();
  await expect(page.getByRole("button", { name: "contexto", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.locator(".react-flow__edge")).toHaveCount(6);

  await page
    .getByRole("button", { name: "Abrir board Roadmap de integrações", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Roadmap de integrações" })).toBeVisible();
  await expect(page.getByText("Template · Roadmap · schema v1")).toBeVisible();
  await expect(page.locator(".phaseNote")).toHaveCount(3);
  await expect(page.getByText("Fase 01")).toBeVisible();
  await expect(page.getByText("Fundação", { exact: true })).toBeVisible();
  await expect(page.getByText("9 nodes", { exact: true })).toBeVisible();
  await expect(page.locator(".phaseTask")).toHaveCount(9);
  await page.getByRole("button", { name: "Impedidos" }).click();
  await expect(page.locator(".phaseTask")).toHaveCount(2);
  await page.getByRole("combobox", { name: "Filtrar por fase" }).click();
  await page.getByRole("option", { name: "Fundação" }).click();
  await expect(page.locator(".phaseTask")).toHaveCount(1);
  await expect(page.getByText(/^1 node · /)).toBeVisible();
  await page.getByRole("button", { name: "Limpar" }).click();
  await expect(page.locator(".phaseTask")).toHaveCount(9);
  await page.getByRole("button", { name: "Abrir canvas" }).first().click();
  await expect(page.getByText("Contratos de webhook").first()).toBeVisible();

  await page.getByRole("button", { name: "Abrir board Organização", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Organização" })).toBeVisible();
  await expect(page.getByText("Fluxo de entregas")).toBeVisible();
  await expect(page.getByText("Checklist de revisão")).toBeVisible();
});

test("S2 rail collapse persists and board deletion confirms", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Recolher menu lateral" }).click();
  await expect(page.getByRole("button", { name: "Expandir menu lateral" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Expandir menu lateral" })).toBeVisible();
  await page.getByRole("button", { name: "Expandir menu lateral" }).click();

  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Excluir board" }).click();
  await expect(page.getByRole("heading", { name: "Excluir o board “Checkout”?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Manter board" })).toBeFocused();
  await page.getByRole("button", { name: "Manter board" }).click();
  await expect(
    page.getByRole("button", { name: "Abrir board Checkout", exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Excluir board" }).click();
  await page.getByRole("button", { name: "Excluir board" }).last().click();
  await expect(page.getByRole("button", { name: "Abrir board Checkout", exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Abrir board Organização", exact: true }),
  ).toBeVisible();
});

test("S2 board view works at 390 and 320 without horizontal overflow", async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(
      page.getByRole("button", { name: "Abrir board Checkout", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Filtrar por tag" })).toBeHidden();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  }
});

test("S2 related relations are drawn and filterable from the legend", async ({ page, request }) => {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_create_edge", {
    data: { from: "note-research", to: "doc-prd", kind: "related" },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const related = page.getByRole("button", { name: "relacionado", exact: true });
  await expect(related).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".react-flow__edge")).toHaveCount(8);
  await related.click();
  await expect(related).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".react-flow__edge")).toHaveCount(7);
  await related.click();
  await expect(page.locator(".react-flow__edge")).toHaveCount(8);
});
