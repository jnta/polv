import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function pickOption(
  page: import("@playwright/test").Page,
  trigger: import("@playwright/test").Locator,
  optionName: string,
) {
  await trigger.click();
  await page.getByRole("option", { name: optionName, exact: true }).click();
}

test.beforeEach(async ({ request }) => {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
});

test("S11 factory definition creates a line, adds a board instance, runs an order in the Room with real OpenCode adapter and shows metrics", async ({
  page,
  request,
}) => {
  const snapshotRes = await request
    .post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} })
    .then((response) => response.json());
  const boards = Object.values(snapshotRes.data.boards) as Array<{
    id: string;
    name: string;
    layout?: string;
  }>;
  const sortedBoards = [...boards].sort(
    (a, b) => (a.layout === "roadmap" ? 1 : 0) - (b.layout === "roadmap" ? 1 : 0),
  );
  const board = sortedBoards[0];
  expect(board).toBeTruthy();
  const boardTasks = (
    snapshotRes.data.nodes as Array<{ id: string; board: string; type: string; title: string }>
  ).filter((node) => node.board === board.id && node.type === "task");
  const linkedTask = boardTasks[0] ?? null;

  await page.goto("/");
  await page.getByRole("button", { name: "Fábrica", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Fábrica", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "Nova fábrica" }).click();
  await page.getByLabel("Nome da fábrica").fill("Fábrica E2E");
  await page.getByRole("button", { name: "Criar fábrica" }).click();
  await expect(page.getByRole("button", { name: "Fábrica E2E", exact: true })).toBeVisible();
  await expect(page.getByText("Executável localmente").first()).toBeVisible();
  await expect(page.locator(".react-flow__node", { hasText: "Construir" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar execução" })).toHaveCount(0);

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

  await page.getByRole("button", { name: "Ações da fábrica" }).click();
  await page.getByRole("menuitem", { name: "Adicionar instância ao board" }).click();
  const instanceDialog = page.getByRole("dialog", { name: "Adicionar instância ao board" });
  await pickOption(page, instanceDialog.getByRole("combobox", { name: "Board" }), board.name);
  await instanceDialog.getByLabel("Nome da instância").fill("Operação E2E");
  await instanceDialog.getByRole("button", { name: "Adicionar ao board" }).click();
  await expect(page.getByText(/Instância “Operação E2E” adicionada ao board/)).toBeVisible();

  const afterInstance = await request
    .post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} })
    .then((response) => response.json());
  const factoryNodes = afterInstance.data.nodes.filter(
    (node: { type: string }) => node.type === "factory",
  );
  expect(factoryNodes).toHaveLength(1);
  expect(factoryNodes[0].title).toBe("Operação E2E");
  expect(typeof factoryNodes[0].factoryId).toBe("string");
  expect(factoryNodes[0].lineId).toBeTruthy();

  await expect(page.getByText("Operação E2E").first()).toBeVisible();
  await page.getByRole("button", { name: "Abrir Sala", exact: true }).first().click();
  const room = page.getByRole("dialog", { name: "Operação E2E" });
  await expect(room).toBeVisible();

  await room.getByRole("button", { name: "Nova ordem" }).first().click();
  await room.getByLabel("Solicitação da execução").fill("Faça um hello world e2e");
  if (linkedTask) {
    await pickOption(
      page,
      room.getByRole("combobox", { name: "Task vinculada (opcional)" }),
      linkedTask.title,
    );
  }
  await room.getByRole("button", { name: "Criar ordem" }).click();

  await expect(room.getByText("Concluída", { exact: true }).first()).toBeVisible({
    timeout: 15_000,
  });
  await room.getByText("Detalhes da ordem").click();
  await expect(room.getByText("build", { exact: true }).first()).toBeVisible();
  await expect(room.getByText(/Config da ordem:/).first()).toBeVisible();

  if (linkedTask) {
    await expect(room.getByText(new RegExp(`Task:.*${linkedTask.title}`)).first()).toBeVisible();
  }

  await room.getByRole("button", { name: "Fechar Sala da Fábrica" }).click();

  if (linkedTask) {
    await expect(page.getByText(/Na fábrica ·/).first()).toBeVisible();
  }

  await page.getByRole("button", { name: "Fábrica", exact: true }).click();
  await expect(page.getByRole("button", { name: "Fábrica E2E", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Métricas" }).click();
  await expect(page.getByText("Taxa de conclusão")).toBeVisible();
  await expect(page.getByText("100%").first()).toBeVisible();
  await expect(
    page.getByText("Indisponível — o OpenCode não expõe tokens/custo").first(),
  ).toBeVisible();
});
