import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  await request.post("http://127.0.0.1:4199/__mock/reset", { data: {} }).catch(() => {});
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
});

test("S9 nenhuma tela renderiza dados demo do protótipo e estados reais permanecem", async ({
  page,
}) => {
  const forbidden = [
    "Fábrica de Produto",
    "Fábrica de Suporte",
    "Estados do sistema",
    "dados de exemplo",
    "Polv v0.4",
  ];
  const assertNoDemo = async () => {
    for (const text of forbidden) {
      await expect(page.getByText(text)).toHaveCount(0);
    }
  };

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Visão global", level: 1 })).toBeVisible();
  await assertNoDemo();

  await page.getByRole("button", { name: "Fábrica", exact: true }).click();
  await expect(page.getByText("Sua fábrica começa pela primeira linha OFS")).toBeVisible();
  await assertNoDemo();

  await page.getByRole("button", { name: "Memória de contextos" }).click();
  await expect(page.getByRole("heading", { name: "Memória", level: 1 })).toBeVisible();
  await expect(page.getByText("1 contexto · 2 sessões · 1 com snapshot")).toBeVisible();
  await assertNoDemo();

  await page.getByRole("button", { name: "Configurações" }).click();
  const main = page.getByRole("main", { name: "Configurações" });
  await expect(main.getByRole("heading", { name: "Integrações", level: 2 })).toBeVisible();
  await expect(main.getByText("Conectado")).toBeVisible();
  await expect(main.getByText(/^Ciclo /)).toBeVisible();
  await assertNoDemo();
  await main.getByRole("tab", { name: "Sobre" }).click();
  await expect(main.getByText("Design System Polv v0.5")).toBeVisible();
  await expect(main.getByText("0.2.0", { exact: true })).toBeVisible();
  await assertNoDemo();

  // Workspace sem boards mostra estado vazio real, sem dados fabricados.
  await page.getByRole("button", { name: "Voltar ao workspace" }).click();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("polv:save-error")));
  await expect(
    page.getByRole("alert").filter({ hasText: "Não foi possível salvar a última alteração." }),
  ).toBeVisible();
});
