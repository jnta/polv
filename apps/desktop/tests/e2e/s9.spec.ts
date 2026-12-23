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

async function mockRequests(
  request: import("@playwright/test").APIRequestContext,
  pathPart: string,
  method?: string,
  exact = false,
) {
  const res = await request.get(`${MOCK}/__mock/requests`);
  const body = (await res.json()) as {
    requests: { method: string; path: string; body: Record<string, unknown> }[];
  };
  return body.requests.filter(
    (r) =>
      (exact ? r.path === pathPart : r.path.includes(pathPart)) && (!method || r.method === method),
  );
}

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK}/__mock/reset`, { data: {} });
  await seedExample(request);
});

test("S9 wizard lists runtime providers only, blocks unavailable runtime and retries focusing create", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Nova sessão", exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nova sessão", exact: true }).first().click();
  let wizard = page.getByRole("dialog", { name: "Nova sessão" });
  await expect(wizard.getByRole("heading", { name: "Destino" })).toBeVisible();
  await expect(wizard.getByRole("heading", { name: "Contexto" })).toBeVisible();
  await expect(wizard.getByRole("button", { name: /Agente e nome/ })).toContainText(
    "Agente e nome",
  );
  await expect(wizard.getByRole("button", { name: /Agente e nome/ })).toContainText("OpenCode");
  await expect(wizard.getByRole("button", { name: /Agente e nome/ })).not.toContainText(
    "Mock Model",
  );
  await expect(wizard.getByRole("heading", { name: "Agente" })).toBeHidden();
  await wizard.getByRole("button", { name: /Agente e nome/ }).click();
  await expect(wizard.getByRole("heading", { name: "Agente" })).toBeVisible();
  const group = wizard.getByRole("radiogroup", { name: "Agente" });
  await expect(group).toBeVisible();
  await expect(group.getByRole("radio")).toHaveCount(3);
  await expect(group.getByRole("radio", { name: /OpenCode/ })).toBeChecked();
  await expect(group.getByRole("radio", { name: /Claude Code/ })).toBeDisabled();
  await expect(group.getByRole("radio", { name: /Codex/ })).toBeDisabled();
  await expect(group.getByText("não encontrado").first()).toBeVisible();
  await expect(wizard.getByRole("status").filter({ hasText: "OpenCode 2.6.4" })).toBeVisible();
  await expect(wizard.getByText(/Mock Model/)).toHaveCount(0);

  await wizard.getByLabel("Nome da sessão").fill("Sessão wizard S9");
  await wizard.getByRole("button", { name: "Criar sessão" }).click();
  await expect(page.getByText("Nova sessão criada.")).toBeVisible();
  const sessionDialog = page.getByRole("dialog", { name: "Sessão wizard S9" });
  await expect(sessionDialog).toBeVisible();
  const dialogBox = await sessionDialog.boundingBox();
  expect(dialogBox?.height ?? 0).toBeGreaterThan(400);
  const logBox = await sessionDialog.getByRole("log").boundingBox();
  expect(logBox?.height ?? 0).toBeGreaterThan(200);
  const data = await loadData(request);
  const created = data.nodes.find((n: { title: string }) => n.title === "Sessão wizard S9");
  expect(created.type).toBe("session");
  expect(created.modelProvider).toBeUndefined();
  expect(created.model).toBeUndefined();
  expect(created.board).toBe("checkout");
  await page.keyboard.press("Escape");

  await configureMock(request, { unavailable: true });
  await page.getByRole("button", { name: "Nova sessão", exact: true }).first().click();
  wizard = page.getByRole("dialog", { name: "Nova sessão" });
  await wizard.getByRole("button", { name: /Agente e nome/ }).click();
  await expect(wizard.getByRole("radio", { name: /OpenCode/ })).toBeDisabled();
  await expect(wizard.getByText(/OpenCode parado|não encontrado/).first()).toBeVisible();
  await wizard.getByLabel("Nome da sessão").fill("Sessão bloqueada");
  await wizard.getByRole("button", { name: "Criar sessão" }).click();
  await expect(wizard.getByRole("alert")).toContainText("não foi encontrado neste dispositivo");
  await configureMock(request, { unavailable: false });
  await wizard.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(group.getByRole("radio", { name: /OpenCode/ })).toBeVisible();
  await expect(wizard.getByRole("button", { name: "Criar sessão" })).toBeFocused();
});

test("S9 standalone session sends prompt with sandbox policy and active context, shows typing and persists", async ({
  page,
  request,
}) => {
  await configureMock(request, { delayMs: 650 });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" }).click();
  const dialog = page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Mensagem para a sessão").fill("Explique o frete");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(
    dialog.getByRole("status").filter({ hasText: "OpenCode está respondendo…" }),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeVisible();
  await expect(dialog.getByText("Resposta mock: Explique o frete")).toBeVisible({ timeout: 10000 });

  const data = await loadData(request);
  const session = data.nodes.find((n: { id: string }) => n.id === "session-checkout");
  const users = session.messages.filter(
    (m: { role: string; text: string }) => m.role === "user" && m.text === "Explique o frete",
  );
  const replies = session.messages.filter(
    (m: { role: string; text: string }) => m.text === "Resposta mock: Explique o frete",
  );
  expect(users).toHaveLength(1);
  expect(replies).toHaveLength(1);
  expect(session.typing).toBe(false);
  expect(session.snapshot).toEqual({ "note-research": 1, "doc-prd": 2 });

  const creates = await mockRequests(request, "/api/session", "POST", true);
  expect(creates).toHaveLength(1);
  const createBody = creates[0].body as {
    location: { directory: string };
    permissions: { action: string; resource: string; effect: string }[];
  };
  expect(createBody.location.directory).toMatch(/^\/tmp\/polv-e2e-sandboxes\//);
  expect(createBody.permissions).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ action: "*", resource: "*", effect: "deny" }),
      expect.objectContaining({ action: "question", resource: "*", effect: "allow" }),
    ]),
  );
  expect(
    createBody.permissions
      .filter((rule) => rule.effect === "allow")
      .every((r) => r.action === "question"),
  ).toBe(true);
  const prompts = await mockRequests(request, "/prompt", "POST");
  expect(prompts).toHaveLength(1);
  expect(String(prompts[0].body.id)).toMatch(/^msg_/);
  const promptText = String(prompts[0].body.text);
  expect(promptText).toContain("Pesquisa de checkout");
  expect(promptText).toContain("PRD · Checkout em uma etapa");
  expect(promptText).toContain("Explique o frete");
  expect(promptText).not.toContain("Contratos de webhook");
  expect(promptText).not.toContain("Resumo do pedido com frete");

  await page.reload();
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" }).click();
  const reopened = page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  await expect(reopened.getByText("Explique o frete", { exact: true })).toBeVisible();
  await expect(reopened.getByText("Resposta mock: Explique o frete")).toBeVisible();
});

test("S9 context change creates new remote session and removes previous best-effort", async ({
  page,
  request,
}) => {
  await configureMock(request, { delayMs: 60 });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" }).click();
  const dialog = page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  await dialog.getByLabel("Mensagem para a sessão").fill("Primeira pergunta");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(dialog.getByText("Resposta mock: Primeira pergunta")).toBeVisible({
    timeout: 10000,
  });
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Abrir detalhes: Pesquisa de checkout" }).click();
  const noteDialog = page.getByRole("dialog", { name: "Pesquisa de checkout" });
  await noteDialog.getByLabel("Título da nota").fill("Pesquisa de checkout atualizada S9");
  await noteDialog.getByLabel("Texto da nota").click();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" }).click();
  const sessionDialog = page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  await expect(sessionDialog.getByText(/Snapshot ativo/)).toHaveCount(0);
  await sessionDialog.getByRole("button", { name: /Contexto · 2 fontes/ }).click();
  await expect(sessionDialog.getByText(/1 fonte mudou desde o último envio/)).toBeVisible();
  await sessionDialog.getByRole("button", { name: "Enviar atualização ao agente" }).click();
  await expect(
    page.getByText("Contexto atualizado; nova sessão do agente iniciada.").first(),
  ).toBeVisible();
  await expect(sessionDialog.getByText("Pesquisa de checkout atualizada S9")).toBeVisible();

  const creates = await mockRequests(request, "/api/session", "POST", true);
  expect(creates.length).toBe(2);
  expect(creates[0].body.id).not.toBe(creates[1].body.id);
  const deletes = await mockRequests(
    request,
    `/api/session/${String(creates[0].body.id)}`,
    "DELETE",
  );
  expect(deletes).toHaveLength(1);
  const prompts = await mockRequests(request, "/prompt", "POST");
  expect(prompts.length).toBeGreaterThanOrEqual(2);
  const updatePrompt = String(prompts[prompts.length - 1].body.text);
  expect(updatePrompt).toContain("Pesquisa de checkout atualizada S9");
  expect(updatePrompt).toContain("PRD · Checkout em uma etapa");
  const data = await loadData(request);
  const session = data.nodes.find((n: { id: string }) => n.id === "session-checkout");
  expect(session.snapshot["note-research"]).toBe(2);
  expect(session.contextNotice).toContain("Contexto atualizado");
});

test("S9 task scope isolates active context per Task and excluded context is not sent", async ({
  page,
  request,
}) => {
  await configureMock(request, { delayMs: 30 });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir Sala da task: Checkout em uma etapa" }).click();
  const room = page.getByRole("dialog", { name: "Checkout em uma etapa" });
  await room.getByRole("button", { name: /^Conversas/ }).click();
  const trayRegion = room.getByRole("region", { name: "Contexto da conversa" });
  await trayRegion.getByRole("button", { name: "Expandir", exact: true }).click();
  await trayRegion
    .getByRole("button", { name: "Remover Pesquisa de checkout do contexto desta conversa" })
    .click();
  await room.getByLabel("Mensagem para Sessão · Ideação de checkout").fill("Pergunta task A");
  await room.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(
    room
      .getByRole("log", { name: "Histórico da conversa" })
      .getByText("Resposta mock: Pergunta task A"),
  ).toBeVisible({ timeout: 10000 });
  await page.keyboard.press("Escape");

  await page
    .getByRole("button", { name: "Abrir Sala da task: Resumo do pedido com frete" })
    .click();
  const roomB = page.getByRole("dialog", { name: "Resumo do pedido com frete" });
  await roomB.getByRole("button", { name: /^Conversas/ }).click();
  await roomB.getByLabel("Mensagem para Sessão · Ideação de checkout").fill("Pergunta task B");
  await roomB.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(
    roomB
      .getByRole("log", { name: "Histórico da conversa" })
      .getByText("Resposta mock: Pergunta task B"),
  ).toBeVisible({ timeout: 10000 });

  const creates = await mockRequests(request, "/api/session", "POST", true);
  expect(creates.length).toBe(2);
  expect(creates[0].body.id).not.toBe(creates[1].body.id);
  const prompts = await mockRequests(request, "/prompt", "POST");
  expect(prompts.length).toBe(2);
  const promptA = String(prompts[0].body.text);
  const promptB = String(prompts[1].body.text);
  expect(promptA).toContain("Checkout em uma etapa");
  expect(promptA).toContain("Concluir o pagamento na mesma página, sem redirecionar.");
  expect(promptA).not.toContain("Só descobri o valor do frete");
  expect(promptA).toContain("PRD · Checkout em uma etapa");
  expect(promptA).not.toContain("Resumo do pedido com frete");
  expect(promptB).toContain("Resumo do pedido com frete");
  expect(promptB).toContain("Mostrar o total com frete antes da confirmação da compra.");
  expect(promptB).not.toContain("Concluir o pagamento na mesma página, sem redirecionar.");
  expect(promptB).not.toContain("Só descobri o valor do frete");
});

test("S9 cancel, retry idempotent, failure preserving draft and offline queue", async ({
  page,
  request,
}) => {
  await configureMock(request, { delayMs: 4000 });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" }).click();
  const dialog = page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  const input = dialog.getByLabel("Mensagem para a sessão");
  await input.fill("Cancelar teste");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog.getByText("Resposta cancelada.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
  const afterCancel = await loadData(request);
  const cancelled = afterCancel.nodes.find((n: { id: string }) => n.id === "session-checkout");
  expect(cancelled.messages.some((m: { text: string }) => m.text === "Cancelar teste")).toBe(true);
  expect(
    cancelled.messages.some((m: { text: string }) => m.text === "Resposta mock: Cancelar teste"),
  ).toBe(false);
  const interrupts = await mockRequests(request, "/interrupt", "POST");
  expect(interrupts).toHaveLength(1);

  await configureMock(request, { delayMs: 20 });
  await dialog.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(dialog.getByText("Resposta mock: Cancelar teste")).toBeVisible({ timeout: 10000 });
  const afterRetry = await loadData(request);
  const retried = afterRetry.nodes.find((n: { id: string }) => n.id === "session-checkout");
  expect(
    retried.messages.filter(
      (m: { role: string; text: string }) => m.role === "user" && m.text === "Cancelar teste",
    ),
  ).toHaveLength(1);
  const promptCalls = await mockRequests(request, "/prompt", "POST");
  const cancelCalls = promptCalls.filter((r) => String(r.body.text).endsWith("Cancelar teste"));
  expect(cancelCalls.length).toBe(2);
  expect(cancelCalls[0].body.id).toBe(cancelCalls[1].body.id);
  const createsAfterCancel = await mockRequests(request, "/api/session", "POST", true);
  expect(createsAfterCancel).toHaveLength(1);

  await configureMock(request, { failPrompt: true });
  await input.fill("Falha teste");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  const errorAlert = dialog.getByRole("alert");
  await expect(errorAlert).toContainText("Não foi possível concluir a resposta.");
  await expect(errorAlert).toContainText("falha simulada no prompt");
  await expect(input).toHaveValue("Falha teste");
  await configureMock(request, { failPrompt: false });
  await errorAlert.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(dialog.getByText("Resposta mock: Falha teste")).toBeVisible({ timeout: 10000 });
  const afterFailure = await loadData(request);
  const failed = afterFailure.nodes.find((n: { id: string }) => n.id === "session-checkout");
  expect(
    failed.messages.filter(
      (m: { role: string; text: string }) => m.role === "user" && m.text === "Falha teste",
    ),
  ).toHaveLength(1);

  const beforeOffline = (await mockRequests(request, "/prompt", "POST")).length;
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.getByRole("status").filter({ hasText: "Você está offline." })).toBeVisible();
  await input.fill("Mensagem offline");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Você está offline");
  expect((await mockRequests(request, "/prompt", "POST")).length).toBe(beforeOffline);
  const afterOffline = await loadData(request);
  const queued = afterOffline.nodes.find((n: { id: string }) => n.id === "session-checkout");
  expect(
    queued.messages.some(
      (m: { role: string; text: string }) => m.role === "user" && m.text === "Mensagem offline",
    ),
  ).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await dialog.getByRole("alert").getByRole("button", { name: "Tentar de novo" }).click();
  await expect(dialog.getByText("Resposta mock: Mensagem offline")).toBeVisible({
    timeout: 10000,
  });
});

test("S9 human permission and form cards reply through OpenCode and expired asks are removed", async ({
  page,
  request,
}) => {
  await configureMock(request, {
    delayMs: 20,
    askKind: "permission",
    askAction: "shell",
    askResources: ["/tmp/allow-me"],
    askMessage: "Permitir comando de teste?",
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" }).click();
  const dialog = page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  const input = dialog.getByLabel("Mensagem para a sessão");
  await input.fill("Pedir permissão");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  const permissionCard = dialog.getByRole("region", { name: "Pedido de permissão: shell" });
  await expect(permissionCard).toBeVisible({ timeout: 10000 });
  await expect(permissionCard.getByText("Aguardando sua resposta")).toBeVisible();
  await expect(permissionCard.getByText("/tmp/allow-me")).toBeVisible();
  await expect(permissionCard.getByText("Permitir comando de teste?")).toBeVisible();
  await permissionCard.getByRole("button", { name: "Permitir uma vez" }).click();
  await expect(dialog.getByText("Permissão concedida uma vez.")).toBeVisible({ timeout: 10000 });
  await expect(permissionCard).toHaveCount(0);
  const replies = await mockRequests(request, "/permission/", "POST");
  expect(replies).toHaveLength(1);
  expect(replies[0].body.decision).toBe("once");

  await configureMock(request, {
    askKind: "form",
    askFormTitle: "Dados do pedido",
    askFormFields: [
      { key: "nome", type: "string", title: "Nome", required: true },
      { key: "idade", type: "integer", title: "Idade" },
      { key: "aceite", type: "boolean", title: "Aceite os termos", required: true },
      {
        key: "interesses",
        type: "multiselect",
        title: "Interesses",
        options: [
          { value: "a", label: "Opção A" },
          { value: "b", label: "Opção B" },
        ],
      },
    ],
  });
  await input.fill("Pedir formulário");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  const formCard = dialog.getByRole("form", { name: "Formulário: Dados do pedido" });
  await expect(formCard).toBeVisible({ timeout: 10000 });
  await formCard.getByRole("button", { name: "Responder" }).click();
  await expect(formCard.getByRole("alert")).toContainText("Preencha o campo “Nome”.");
  await formCard.getByLabel("Nome").fill("Ana");
  await formCard.getByLabel("Idade").fill("33");
  await formCard.getByRole("button", { name: "Responder" }).click();
  await expect(formCard.getByRole("alert")).toContainText("Aceite os termos");
  await formCard.getByLabel("Aceite os termos").check();
  await formCard.getByLabel("Opção A").check();
  await formCard.getByRole("button", { name: "Responder" }).click();
  await expect(dialog.getByText(/Formulário respondido:/)).toBeVisible({ timeout: 10000 });
  await expect(formCard).toHaveCount(0);
  const formReplies = await mockRequests(request, "/form/", "POST");
  expect(formReplies).toHaveLength(1);
  expect(formReplies[0].body.answer).toEqual({
    nome: "Ana",
    idade: 33,
    aceite: true,
    interesses: ["a"],
  });

  await configureMock(request, {
    askKind: "permission",
    askAction: "shell",
    askResources: ["/tmp/expirado"],
    failReply404: true,
  });
  await input.fill("Pedido expirado");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  const expiredCard = dialog.getByRole("region", { name: "Pedido de permissão: shell" });
  await expect(expiredCard).toBeVisible({ timeout: 10000 });
  await expiredCard.getByRole("button", { name: "Permitir uma vez" }).click();
  await expect(expiredCard).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: "Permissão concedida uma vez." }),
  ).toHaveCount(0);
  await expect(page.getByText("Pedido expirado; o cartão foi removido.")).toBeVisible();
});

test("S9 reload reconciles pending execution without duplicate messages", async ({
  page,
  request,
}) => {
  await configureMock(request, { delayMs: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" }).click();
  const dialog = page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  await dialog.getByLabel("Mensagem para a sessão").fill("Reconciliar após reload");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" }).click();
  const reopened = page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  await expect(reopened.getByText("Resposta mock: Reconciliar após reload")).toBeVisible({
    timeout: 10000,
  });
  await expect(reopened.getByText("Reconciliar após reload", { exact: true })).toHaveCount(1);
  const data = await loadData(request);
  const session = data.nodes.find((n: { id: string }) => n.id === "session-checkout");
  expect(
    session.messages.filter(
      (m: { text: string }) => m.text === "Resposta mock: Reconciliar após reload",
    ),
  ).toHaveLength(1);
  expect(
    session.messages.filter(
      (m: { role: string; text: string }) =>
        m.role === "user" && m.text === "Reconciliar após reload",
    ),
  ).toHaveLength(1);
});

test("S9 reset discards the previous remote session history before recreating", async ({
  page,
  request,
}) => {
  const MOCK = "http://127.0.0.1:4199";
  const openSession = async () => {
    await page.goto("/");
    await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
    await page
      .getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" })
      .click();
    return page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  };
  let dialog = await openSession();
  await dialog.getByLabel("Mensagem para a sessão").fill("Antes do reset");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(dialog.getByText("Resposta mock: Antes do reset")).toBeVisible({ timeout: 10000 });

  const stateBefore = (await (await request.get(`${MOCK}/__mock/state`)).json()) as {
    sessions: { id: string; prompts: { text: string }[] }[];
  };
  expect(stateBefore.sessions.length).toBe(1);
  expect(stateBefore.sessions[0].prompts.length).toBe(1);

  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
  dialog = await openSession();
  await dialog.getByLabel("Mensagem para a sessão").fill("Depois do reset");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(dialog.getByText("Resposta mock: Depois do reset")).toBeVisible({ timeout: 10000 });

  const stateAfter = (await (await request.get(`${MOCK}/__mock/state`)).json()) as {
    sessions: { id: string; prompts: { text: string }[] }[];
  };
  expect(stateAfter.sessions.length).toBe(1);
  expect(stateAfter.sessions[0].prompts.length).toBe(1);
  expect(stateAfter.sessions[0].prompts[0].text).toContain("Depois do reset");
  expect(stateAfter.sessions[0].prompts[0].text).not.toContain("Antes do reset");
});
