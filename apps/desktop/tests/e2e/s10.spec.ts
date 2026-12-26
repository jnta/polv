import fs from "node:fs";
import { expect, test } from "@playwright/test";

const MOCK = "http://127.0.0.1:4199";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
}

async function loadData(request: import("@playwright/test").APIRequestContext) {
  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  return (await res.json()).data;
}

async function configureMock(
  request: import("@playwright/test").APIRequestContext,
  config: Record<string, unknown>,
) {
  await request.post(`${MOCK}/__mock/config`, { data: config });
}

async function requestCount(
  request: import("@playwright/test").APIRequestContext,
  pathPart: string,
) {
  const res = await request.get(`${MOCK}/__mock/requests`);
  const body = (await res.json()) as { requests: { path: string }[] };
  return body.requests.filter((r) => r.path.includes(pathPart)).length;
}

function monthBounds(nowMs = Date.now()) {
  const now = new Date(nowMs);
  return {
    start: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
    end: new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime(),
  };
}

function buildLimits(monthlyPercent: number) {
  const now = Date.now();
  const { end } = monthBounds(now);
  return {
    workspace: { id: "wrk_mock", name: "Mock Workspace" },
    go: {
      rolling: { percent: 5, limited: false, resetsAt: now + 3_600_000 },
      weekly: { percent: 8, limited: false, resetsAt: now + 3 * 86_400_000 },
      monthly: { percent: monthlyPercent, limited: false, resetsAt: end },
    },
    budgets: [{ id: "budget_1", limit: 50, spent: 12.5, scope: "combined", resetsAt: end }],
  };
}

function buildStats() {
  const now = Date.now();
  const { start } = monthBounds(now);
  return {
    range: { from: start, to: now },
    sessions: 2,
    prompts: 4,
    tokens: { input: 1000, output: 500, reasoning: 0, cache: { read: 0, write: 0 } },
    cost: 0.42,
  };
}

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK}/__mock/reset`, { data: {} });
  await seedExample(request);
});

test("S10 settings page opens from rail, navigates tabs with focus, shows about and is responsive", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const gear = page.getByRole("button", { name: "Configurações" });
  await gear.click();
  await expect(gear).toHaveAttribute("aria-current", "page");
  const main = page.getByRole("main", { name: "Configurações" });
  await expect(main).toBeVisible();
  await expect(page.getByRole("region", { name: "Filtros do canvas" })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Sobre Configurações" })).toHaveCount(0);
  await expect(main.getByText("Integrações, idioma, atalhos e dados locais.")).toBeVisible();
  const tabs = main.getByRole("tablist", { name: "Seções de Configurações" });
  await expect(tabs.getByRole("tab")).toHaveText([
    "Integrações",
    "Idioma",
    "Dados locais",
    "Atalhos",
    "Sobre",
  ]);
  await expect(tabs.getByRole("tab", { name: "Integrações" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(main.getByRole("region", { name: "Integrações" })).toBeVisible();
  await expect(main.getByRole("tabpanel").getByRole("heading", { level: 2 })).toHaveCount(1);

  await tabs.getByRole("tab", { name: "Sobre" }).click();
  const aboutHeading = main.getByRole("heading", { level: 2, name: "Sobre" });
  await expect(aboutHeading).toBeFocused();
  await expect(tabs.getByRole("tab", { name: "Sobre" })).toHaveAttribute("aria-selected", "true");
  await expect(tabs.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
  await expect(main.getByText("Polv · Workspace espacial")).toBeVisible();
  await expect(main.getByText("0.3.1", { exact: true })).toBeVisible();
  await expect(main.getByText("Design System Polv v0.5", { exact: true })).toBeVisible();
  await expect(main.getByText(/local first/)).toBeVisible();
  await expect(main.getByText(/v0\.4|tema escuro/i)).toHaveCount(0);

  await tabs.getByRole("tab", { name: "Dados locais" }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Dados locais" })).toBeFocused();
  await expect(main.getByText(/\d+ boards · \d+ nodes neste workspace/)).toBeVisible();
  await expect(main.getByRole("button", { name: "Exportar JSON" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Importar JSON" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Resetar dados" })).toBeVisible();
  await tabs.getByRole("tab", { name: "Atalhos" }).click();
  const keysHeading = main.getByRole("heading", { level: 2, name: "Atalhos de teclado" });
  await expect(keysHeading).toBeFocused();
  await expect(main.getByText("Ctrl")).toBeVisible();

  // Teclado: setas mudam a aba ativa.
  await tabs.getByRole("tab", { name: "Idioma" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.getByRole("tab", { name: "Dados locais" })).toBeFocused();
  await expect(tabs.getByRole("tab", { name: "Dados locais" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  for (const width of [1440, 900, 640, 320]) {
    await page.setViewportSize({ width, height: 860 });
    await expect(main).toBeVisible();
    const metrics = await page.evaluate(() => {
      const pageEl = document.querySelector<HTMLElement>('main[aria-label="Configurações"]');
      return {
        doc: document.documentElement.scrollWidth,
        win: window.innerWidth,
        main: pageEl?.scrollWidth ?? 0,
        client: pageEl?.clientWidth ?? 0,
      };
    });
    expect(metrics.doc).toBeLessThanOrEqual(metrics.win);
    expect(metrics.main).toBeLessThanOrEqual(metrics.client);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await main.getByRole("button", { name: "Voltar ao workspace" }).click();
  await expect(
    page.getByRole("button", { name: "Abrir board Checkout", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(gear).toBeFocused();
});

test("S10 integrations reads real OpenCode usage and handles recheck, data:null and API failure", async ({
  page,
  request,
}) => {
  await configureMock(request, { limits: buildLimits(10), stats: buildStats() });
  await page.goto("/");
  await page.getByRole("button", { name: "Configurações" }).click();
  const main = page.getByRole("main", { name: "Configurações" });
  const list = main.getByRole("list", { name: "Harnesses de agentes" });
  await expect(list).toBeVisible();
  const opencode = list.getByRole("listitem").filter({ hasText: "OpenCode" });
  await expect(opencode.getByText("Conectado")).toBeVisible();
  await expect(
    opencode.getByText("CLI local detectado · 2 modelos · habilitado para novas sessões"),
  ).toBeVisible();
  const claude = list.getByRole("listitem").filter({ hasText: "Claude Code" });
  await expect(claude.getByText("Não encontrado")).toBeVisible();
  await expect(
    claude.getByText("CLI não localizado neste dispositivo. Instale e verifique novamente."),
  ).toBeVisible();
  const codex = list.getByRole("listitem").filter({ hasText: "Codex" });
  await expect(codex.getByText("Não encontrado")).toBeVisible();

  await expect(opencode.getByRole("heading", { name: "Uso do OpenCode" })).toBeVisible();
  const bars = opencode.getByRole("progressbar");
  await expect(bars).toHaveCount(3);
  await expect(opencode.getByText("Limite de 5 horas")).toBeVisible();
  await expect(opencode.getByText("Limite de 1 semana")).toBeVisible();
  await expect(opencode.getByText("Limite de 1 mês")).toBeVisible();
  await expect(bars.nth(0)).toHaveAttribute("aria-label", /Limite de 5 horas: 5% usado/);
  await expect(bars.nth(1)).toHaveAttribute("aria-label", /Limite de 1 semana: 8% usado/);
  await expect(bars.nth(2)).toHaveAttribute(
    "aria-label",
    /Limite de 1 mês: 10% usado.*Renova em 1 /,
  );
  await expect(bars.nth(2)).toHaveAttribute("aria-valuenow", "10");
  await expect(opencode.getByText(/renova em 1 /)).toHaveCount(1);
  await expect(
    opencode.getByText(/12,5 de 50|Ponto ideal|Dentro do limite|Janela móvel|tokens usados/),
  ).toHaveCount(0);
  await expect(main.getByText(/5,40 mi|dados de exemplo|HARNESS_USAGE/)).toHaveCount(0);

  const before = await requestCount(request, "/api/experimental/usage/limits");
  await configureMock(request, { limits: buildLimits(99), stats: buildStats() });
  await main.getByRole("button", { name: "Verificar novamente" }).click();
  await expect(
    main.getByRole("status").filter({ hasText: "Integrações atualizadas." }),
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "Integrações verificadas." }),
  ).toBeVisible();
  await expect(bars.nth(2)).toHaveAttribute("aria-label", /Limite de 1 mês: 99% usado/);
  await expect(bars.nth(2)).toHaveAttribute("aria-valuenow", "99");
  expect(await requestCount(request, "/api/experimental/usage/limits")).toBeGreaterThan(before);

  await configureMock(request, { limits: null });
  await main.getByRole("button", { name: "Verificar novamente" }).click();
  await expect(opencode.getByText(/Uso indisponível: faça login no OpenCode/)).toBeVisible();
  await expect(opencode.getByRole("progressbar")).toHaveCount(0);

  await configureMock(request, { limits: buildLimits(10), failUsage: true });
  await main.getByRole("button", { name: "Verificar novamente" }).click();
  const alert = main.getByRole("alert");
  await expect(alert).toContainText("falha simulada no uso");
  await configureMock(request, { failUsage: false });
  await alert.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(opencode.getByRole("progressbar")).toHaveCount(3);
});

test("S10 stats API failure shows inline error with retry instead of zero usage", async ({
  page,
  request,
}) => {
  await configureMock(request, {
    limits: buildLimits(40),
    stats: buildStats(),
    failStats: true,
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Configurações" }).click();
  const main = page.getByRole("main", { name: "Configurações" });
  const opencode = main
    .getByRole("list", { name: "Harnesses de agentes" })
    .getByRole("listitem")
    .filter({ hasText: "OpenCode" });
  const alert = opencode.getByRole("alert");
  await expect(alert).toContainText("falha simulada nas estatísticas de uso");
  await expect(opencode.getByRole("progressbar")).toHaveCount(0);
  await configureMock(request, { failStats: false });
  await alert.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(opencode.getByRole("progressbar").nth(2)).toHaveAttribute(
    "aria-label",
    /Limite de 1 mês: 40% usado/,
  );
});

test("S10 local data exports, validates import, refreshes on focus and resets with confirmation", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Expandir menu lateral" }).click();
  await page.getByRole("button", { name: "Configurações" }).click();
  const main = page.getByRole("main", { name: "Configurações" });
  await main.getByRole("tab", { name: "Dados locais" }).click();

  await request.post("http://127.0.0.1:4174/__ipc/workspace_update_name", {
    data: { name: "Alterado por fora" },
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("Alterado por fora")).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await main.getByRole("button", { name: "Exportar JSON" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("polv-workspace.json");
  const path = await download.path();
  expect(path).not.toBeNull();
  const exported = JSON.parse(fs.readFileSync(path as string, "utf8"));
  expect(exported.format).toBe("polv-workspace");
  expect(exported.version).toBe(1);
  expect(typeof exported.exportedAt).toBe("string");
  expect(exported.workspaceName).toBe("Alterado por fora");
  expect(Object.keys(exported.boards)).toHaveLength(3);
  expect(exported.nodes).toHaveLength(24);
  expect(Array.isArray(exported.edges)).toBe(true);
  expect(fs.readFileSync(path as string, "utf8")).not.toMatch(/mock-password|POLV_OPENCODE/);

  const fileInput = main.getByLabel("Arquivo de backup JSON");
  await fileInput.setInputFiles({
    name: "invalido.json",
    mimeType: "application/json",
    buffer: Buffer.from("{isto não é json"),
  });
  await expect(main.getByRole("alert")).toContainText("Backup inválido");
  expect(Object.keys((await loadData(request)).boards)).toHaveLength(3);

  const imported = {
    format: "polv-workspace",
    version: 1,
    exportedAt: new Date().toISOString(),
    theme: "dark",
    workspaceName: "Backup Importado",
    boards: {
      "board-importado": {
        id: "board-importado",
        name: "Board Importado",
        kind: "Projeto",
        desc: "",
        x: 0,
        y: 0,
        w: 1160,
        h: 720,
        color: "mauve",
        letter: "B",
        layout: "canvas",
      },
    },
    nodes: [
      {
        id: "note-importada",
        board: "board-importado",
        type: "note",
        title: "Nota importada",
        x: 40,
        y: 40,
        w: 240,
        h: 180,
        version: 1,
        tokens: 120,
        tags: ["nota"],
        text: "Conteúdo importado",
      },
    ],
    edges: [],
  };
  await fileInput.setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(imported)),
  });
  await expect(page.getByText("Backup importado neste dispositivo.")).toBeVisible();
  await expect(page.getByRole("main", { name: "Configurações" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Abrir board Board Importado", exact: true }),
  ).toBeVisible();
  const importedData = await loadData(request);
  expect(importedData.workspaceName).toBe("Backup Importado");
  expect(Object.keys(importedData.boards)).toEqual(["board-importado"]);
  expect(importedData.nodes).toHaveLength(1);
  expect(importedData.nodes[0].title).toBe("Nota importada");
  expect(importedData.preferences).toEqual({});

  await page.getByRole("button", { name: "Configurações" }).click();
  await main.getByRole("tab", { name: "Dados locais" }).click();
  await main.getByRole("button", { name: "Resetar dados" }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm.getByRole("heading", { name: "Resetar dados locais?" })).toBeVisible();
  await expect(confirm).toContainText("Esta ação não pode ser desfeita.");
  await expect(confirm.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  expect(Object.keys((await loadData(request)).boards)).toEqual(["board-importado"]);

  await main.getByRole("button", { name: "Resetar dados" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Resetar dados" }).click();
  await expect(
    page.getByRole("heading", { name: /Comece pelo seu próximo objetivo/ }),
  ).toBeVisible();
  const reset = await loadData(request);
  expect(reset.onboarded).toBe(false);
  expect(reset.boards).toEqual({});
  expect(reset.nodes).toEqual([]);
  expect(reset.preferences).toEqual({});
});
