import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
});

test("S11 factory module creates a line, runs it with real OpenCode adapter, gates metrics and pins a board node", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Fábrica", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Fábrica", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "Nova fábrica" }).click();
  await page.getByLabel("Nome da fábrica").fill("Fábrica E2E");
  await page.getByRole("button", { name: "Criar fábrica" }).click();
  await expect(
    page.getByRole("heading", { name: "Fábrica E2E", exact: true, level: 2 }),
  ).toBeVisible();
  await expect(page.getByText("Executável localmente").first()).toBeVisible();
  await expect(page.locator(".react-flow__node", { hasText: "Construir" }).first()).toBeVisible();

  await page.getByLabel("Solicitação da execução").fill("Faça um hello world e2e");
  await page.getByRole("button", { name: "Iniciar execução" }).click();
  await expect(page.getByText("Concluída").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("build", { exact: true }).first()).toBeVisible();

  await page.getByRole("tab", { name: "Métricas" }).click();
  await expect(page.getByText("Taxa de sucesso")).toBeVisible();
  await expect(page.getByText("100%").first()).toBeVisible();
  await expect(
    page.getByText("Indisponível — o OpenCode não expõe tokens/custo").first(),
  ).toBeVisible();

  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    serious.map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);

  await page.setViewportSize({ width: 320, height: 720 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole("button", { name: "Fixar em um board" }).click();
  await expect(page.getByText(/Nó de fábrica criado no board/)).toBeVisible();

  const snapshot = await request
    .post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} })
    .then((response) => response.json());
  const factoryNodes = snapshot.data.nodes.filter(
    (node: { type: string }) => node.type === "factory",
  );
  expect(factoryNodes).toHaveLength(1);
  expect(factoryNodes[0].title).toBe("Fábrica E2E");
  expect(typeof factoryNodes[0].factoryId).toBe("string");
});
