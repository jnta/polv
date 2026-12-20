import { expect, test } from "@playwright/test";

async function resetBackend(request: import("@playwright/test").APIRequestContext) {
  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  expect(res.ok()).toBeTruthy();
}

test.beforeEach(async ({ request }) => {
  await resetBackend(request);
});

test("S1 onboarding, first board, first note and persistence", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Comece pelo seu próximo objetivo." }),
  ).toBeVisible();
  await expect(page.getByText("Seu workspace local", { exact: true })).toBeVisible();
  const primary = page.getByRole("button", { name: "Criar meu primeiro board" }).first();
  await expect(primary).toBeFocused();

  await primary.click();
  const nameInput = page.getByLabel("Nome do board");
  await expect(nameInput).toHaveValue("Meu primeiro board");
  await expect(nameInput).toBeFocused();
  await nameInput.fill("");
  await page.getByRole("button", { name: "Criar board" }).click();
  await expect(
    page.getByText("Dê um nome ao board para continuar.", { exact: true }),
  ).toBeVisible();
  await expect(nameInput).toHaveAttribute("aria-invalid", "true");

  await nameInput.fill("Meu primeiro board");
  await page.getByRole("button", { name: "Criar board" }).click();
  await expect(page.getByRole("heading", { name: "Seu board está pronto" })).toBeVisible();
  await expect(page.getByText("Board “Meu primeiro board” criado.")).toBeVisible();

  await page.getByRole("button", { name: "Criar primeira nota" }).click();
  const note = page.locator("[data-node-id]").first();
  await expect(note).toBeVisible();
  await expect(note).toContainText("Nova nota");
  await expect(
    page.getByText("Primeira nota criada. Arraste para organizar ou abra para editar."),
  ).toBeVisible();

  await page.reload();
  await page
    .getByRole("button", { name: /Meu primeiro board/ })
    .first()
    .click();
  await expect(page.locator("[data-node-id]").first()).toContainText("Nova nota");
});

test("S1 skip shows empty workspace and example loader seeds 3 boards", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Pular por agora" }).click();
  await expect(page.getByRole("heading", { name: "Seu workspace está pronto" })).toBeVisible();
  const newSession = page
    .locator('button[aria-label="Crie um board para abrir uma sessão."]')
    .first();
  await expect(newSession).toBeDisabled();

  await page.getByRole("button", { name: "Carregar workspace de exemplo" }).click();
  await expect(page.getByText("Workspace de exemplo carregado.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Abrir board Checkout", exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Abrir board Roadmap de integrações", exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Abrir board Organização", exact: true }).first(),
  ).toBeVisible();
  await expect(page.locator('[data-nav="global"]')).toBeFocused();
});

test("S1 onboarding works at 390 and 320 without horizontal overflow", async ({
  page,
  request,
}) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await resetBackend(request);
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Comece pelo seu próximo objetivo." }),
    ).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    await expect(
      page.getByRole("button", { name: "Criar meu primeiro board" }).first(),
    ).toBeVisible();
  }
});
