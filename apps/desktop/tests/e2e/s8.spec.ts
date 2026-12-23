import { expect, test } from "@playwright/test";

async function seedExample(request: import("@playwright/test").APIRequestContext) {
  await request.post("http://127.0.0.1:4174/__ipc/workspace_reset", { data: {} });
  await request.post("http://127.0.0.1:4174/__ipc/workspace_load_example", { data: {} });
}

async function loadData(request: import("@playwright/test").APIRequestContext) {
  const res = await request.post("http://127.0.0.1:4174/__ipc/workspace_load", { data: {} });
  return (await res.json()).data;
}

async function openTask(page: import("@playwright/test").Page, title: string) {
  await page.getByRole("button", { name: `Abrir Sala da task: ${title}` }).click();
  const room = page.getByRole("dialog", { name: title });
  await expect(room).toBeVisible();
  return room;
}

test.beforeEach(async ({ request }) => {
  await seedExample(request);
});

test("S8 task room dossier, conversations drawer, fullscreen and focus restore", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const room = await openTask(page, "Checkout em uma etapa");

  await expect(room.getByRole("heading", { name: "Checkout em uma etapa" })).toBeVisible();
  await expect(room.getByText("Em execução")).toBeVisible();
  await expect(room.getByText("Aguardando acesso à API de pagamentos")).toBeVisible();
  await expect(
    room.getByRole("button", { name: "Excluir task: Checkout em uma etapa" }),
  ).toBeVisible();
  await expect(room.getByRole("region", { name: "Critérios de aceite" })).toBeVisible();
  await expect(room.getByRole("complementary", { name: "Apoio da task" })).toBeVisible();
  await expect(room.getByText("0 de 2 conferidos")).toBeVisible();

  const chatToggle = room.getByRole("button", { name: /^Conversas/ });
  await expect(chatToggle).toHaveAttribute("aria-expanded", "false");
  await chatToggle.click();
  const chatsRegion = room.getByRole("region", { name: "Conversas da task" });
  await expect(chatsRegion).toBeVisible();
  await expect(
    room.getByRole("tablist", { name: "Conversas vinculadas" }).getByRole("tab"),
  ).toHaveCount(1);
  await room.getByRole("button", { name: "Fechar conversas" }).click();
  await expect(chatsRegion).toHaveCount(0);

  await room.getByRole("button", { name: "Expandir para tela cheia" }).click();
  await expect(room.getByRole("button", { name: "Sair da tela cheia" })).toBeVisible();
  await room.getByRole("button", { name: "Sair da tela cheia" }).click();

  await page.keyboard.press("Escape");
  await expect(room).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Abrir Sala da task: Checkout em uma etapa" }),
  ).toBeFocused();
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole("button", { name: "Abrir navegação" }).click();
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir Sala da task: Checkout em uma etapa" }).click();
  const mobileRoom = page.getByRole("dialog", { name: "Checkout em uma etapa" });
  await expect(mobileRoom).toBeVisible();
  await expect(mobileRoom.getByRole("region", { name: "Critérios de aceite" })).toBeVisible();
  await mobileRoom.getByRole("button", { name: "1", exact: true }).click();
  await expect(mobileRoom.getByRole("region", { name: "Conversas da task" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  await page.keyboard.press("Escape");
});

test("S8 task edit, criteria undo, impede, transitions and human acceptance", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const room = await openTask(page, "Checkout em uma etapa");

  await expect(room.getByRole("button", { name: "Enviar para revisão" })).toBeDisabled();
  await expect(
    room.getByText("Resolva o impedimento antes de enviar a task para revisão."),
  ).toBeVisible();
  await room.getByRole("button", { name: "Resolver impedimento" }).click();
  await expect(page.getByText("Impedimento resolvido. A task pode seguir o fluxo.")).toBeVisible();
  await expect(room.getByText(/Impedida ·/)).toHaveCount(0);
  await room.getByRole("button", { name: "Enviar para revisão" }).click();
  await expect(room.getByText("Em revisão")).toBeVisible();
  await expect(page.getByText("“Checkout em uma etapa” enviada para revisão.")).toBeVisible();
  await expect(room.getByRole("button", { name: "Aceitar entrega" })).toBeDisabled();
  await expect(
    room.getByText("Marque 2 critérios pendentes para habilitar o aceite.").first(),
  ).toBeVisible();

  const criterion = room.getByRole("checkbox", {
    name: /O pagamento acontece na mesma página/,
  });
  await criterion.check();
  await expect(room.getByText("1 de 2 conferidos")).toBeVisible();
  await criterion.uncheck();
  await expect(room.getByText("0 de 2 conferidos")).toBeVisible();
  await criterion.check();
  await room.getByRole("checkbox", { name: /O pedido mantém os dados ao voltar/ }).check();
  await expect(room.getByText("2 de 2 conferidos")).toBeVisible();
  await expect(room.getByRole("button", { name: "Aceitar entrega" })).toBeEnabled();

  await room.getByText("Adicionar critério").click();
  const newCriterion = room.getByLabel("Novo critério de aceite");
  await newCriterion.fill("Critério adicional S8");
  await newCriterion.press("Enter");
  await expect(room.getByRole("checkbox", { name: /Critério adicional S8/ })).toBeVisible();
  await expect(room.getByText("2 de 3 conferidos")).toBeVisible();
  await room.getByRole("button", { name: "Remover critério: Critério adicional S8" }).click();
  await expect(room.getByText("2 de 2 conferidos")).toBeVisible();
  await expect(page.getByText("Critério removido da task.")).toBeVisible();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("Ação desfeita.")).toBeVisible();
  await expect(room.getByRole("checkbox", { name: "Critério adicional S8" })).toBeVisible();
  await room.getByRole("button", { name: "Remover critério: Critério adicional S8" }).click();
  await expect(room.getByText("2 de 2 conferidos")).toBeVisible();

  await room.getByRole("button", { name: "Editar", exact: true }).click();
  const titleInput = room.getByLabel("Título", { exact: true });
  await titleInput.fill("");
  await room.getByRole("button", { name: "Salvar task" }).click();
  await expect(room.getByText("Informe um título para a task.")).toBeVisible();
  await expect(room.getByText("Revise os campos destacados.")).toBeFocused();
  await titleInput.fill("Checkout em uma etapa editada");
  await room.getByLabel("Resultado esperado").fill("Concluir o pagamento sem redirecionar.");
  await room.getByRole("button", { name: "Salvar task" }).click();
  await expect(room.getByRole("heading", { name: "Checkout em uma etapa editada" })).toBeVisible();
  await expect(room.getByText("Concluir o pagamento sem redirecionar.")).toBeVisible();

  await room.getByRole("button", { name: "Aceitar entrega" }).click();
  await expect(room.getByText("Concluída · aceite humano registrado")).toBeVisible();
  await expect(room.getByText("Em revisão")).toHaveCount(0);
  const data = await loadData(request);
  const task = data.nodes.find((n: { id: string }) => n.id === "task-checkout");
  expect(task.state).toBe("done");
  expect(task.needs).toBe(false);
  expect(task.impediment).toBeNull();
  expect(task.title).toBe("Checkout em uma etapa editada");
  expect(task.goal).toBe("Concluir o pagamento sem redirecionar.");
  expect(task.version).toBeGreaterThan(5);
});

test("S8 plan to run transition and task deletion confirmation", async ({ page, request }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Abrir board Roadmap de integrações", exact: true })
    .click();
  await page.getByRole("button", { name: "Abrir canvas" }).nth(1).click();
  await expect(page.getByRole("heading", { name: "Integrações essenciais" })).toBeVisible();
  const room = await openTask(page, "Emissão de nota fiscal");
  await expect(room.getByText("Em planejamento")).toBeVisible();
  await room.getByRole("button", { name: "Iniciar execução" }).click();
  await expect(page.getByText("“Emissão de nota fiscal” iniciada.")).toBeVisible();
  await expect(room.getByText("Em execução")).toBeVisible();
  let data = await loadData(request);
  expect(data.nodes.find((n: { id: string }) => n.id === "rm-invoice").state).toBe("run");

  await room.getByRole("button", { name: "Excluir task: Emissão de nota fiscal" }).click();
  const confirm = page.getByRole("dialog", {
    name: "Excluir a task “Emissão de nota fiscal”?",
  });
  await expect(confirm.getByRole("button", { name: "Manter task" })).toBeFocused();
  await confirm.getByRole("button", { name: "Excluir task" }).click();
  await expect(page.getByText("Task excluída.")).toBeVisible();
  await expect(room).toHaveCount(0);
  data = await loadData(request);
  expect(data.nodes.some((n: { id: string }) => n.id === "rm-invoice")).toBe(false);
});

test("S8 room document reader, editor, picker linking, new document and unlink undo", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const room = await openTask(page, "Checkout em uma etapa");
  await room.getByRole("button", { name: /^Conversas/ }).click();
  const chatsRegion = room.getByRole("region", { name: "Conversas da task" });
  await expect(
    chatsRegion.getByRole("tab", { name: "Sessão · Ideação de checkout" }),
  ).toBeVisible();
  await room.getByRole("button", { name: "Fechar conversas" }).click();

  await room.getByRole("button", { name: /^PRD · Checkout em uma etapa Documento/ }).click();
  await expect(
    room.getByRole("heading", { name: "PRD · Checkout em uma etapa", level: 3 }),
  ).toBeVisible();
  await expect(room.getByRole("heading", { name: "Problema", level: 4 })).toBeVisible();
  await expect(room.getByRole("button", { name: "Voltar ao Contexto" })).toBeVisible();
  await room.getByRole("button", { name: "Editar", exact: true }).last().click();
  await room.getByLabel("Título").fill("PRD editado S8");
  await room
    .getByLabel("Conteúdo")
    .fill("## Problema\n\nFrete aparece tarde.\n\n## Escopo\n\nSem fidelidade.");
  await room.getByRole("button", { name: "Salvar documento" }).click();
  await expect(page.getByText("“PRD editado S8” atualizado · versão 3.")).toBeVisible();
  await expect(room.getByRole("heading", { name: "PRD editado S8", level: 3 })).toBeVisible();
  await expect(room.getByRole("heading", { name: "Escopo", level: 4 })).toBeVisible();
  let data = await loadData(request);
  const doc = data.nodes.find((n: { id: string }) => n.id === "doc-prd");
  expect(doc.title).toBe("PRD editado S8");
  expect(doc.version).toBe(3);
  expect(doc.excerpt).toBe("Frete aparece tarde.");
  expect(doc.sections).toEqual([
    { h: "Problema", p: "Frete aparece tarde." },
    { h: "Escopo", p: "Sem fidelidade." },
  ]);

  await room.getByRole("button", { name: "Voltar ao Contexto" }).click();
  await room.getByRole("button", { name: "Documento", exact: true }).click();
  const docPicker = room.getByRole("dialog", { name: "Vincular documento" });
  await expect(docPicker).toBeVisible();
  await docPicker
    .getByRole("button", { name: /Nota|Documento|Contexto/ })
    .first()
    .waitFor();
  await docPicker.getByRole("button", { name: /Pesquisa de checkout/ }).click();
  await expect(page.getByText("Documento vinculado à task.")).toBeVisible();
  data = await loadData(request);
  const task = data.nodes.find((n: { id: string }) => n.id === "task-checkout");
  expect(task.docs).toContain("note-research");
  const countBefore = data.nodes.length;

  await room.getByRole("button", { name: "Documento", exact: true }).click();
  const docPicker2 = room.getByRole("dialog", { name: "Vincular documento" });
  await docPicker2.getByRole("button", { name: "Novo documento" }).click();
  await expect(page.getByText("Novo documento criado no board e vinculado à task.")).toBeVisible();
  await expect(room.getByRole("button", { name: "Salvar documento" })).toBeVisible();
  await room.getByLabel("Título").fill("Doc criado na Sala");
  await room.getByLabel("Conteúdo").fill("## Contexto\n\nConteúdo criado na Sala.");
  await room.getByRole("button", { name: "Salvar documento" }).click();
  await expect(page.getByText("“Doc criado na Sala” atualizado · versão 2.")).toBeVisible();
  data = await loadData(request);
  expect(data.nodes.length).toBe(countBefore + 1);
  const created = data.nodes.find((n: { title: string }) => n.title === "Doc criado na Sala");
  expect(created.type).toBe("document");
  expect(created.board).toBe("checkout");
  const updatedTask = data.nodes.find((n: { id: string }) => n.id === "task-checkout");
  expect(updatedTask.docs).toContain(created.id);

  await room.getByRole("button", { name: "Voltar ao Contexto" }).click();
  await room.getByRole("button", { name: "Desvincular Doc criado na Sala da task" }).click();
  await expect(
    page.getByText(
      "Documento “Doc criado na Sala” desvinculado da task. O node continua no board.",
    ),
  ).toBeVisible();
  data = await loadData(request);
  expect(data.nodes.find((n: { id: string }) => n.id === "task-checkout").docs).not.toContain(
    created.id,
  );
  expect(data.nodes.some((n: { id: string }) => n.id === created.id)).toBe(true);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("Ação desfeita.")).toBeVisible();
  await expect(
    room.getByRole("button", { name: "Desvincular Doc criado na Sala da task" }),
  ).toBeVisible();
});

test("S8 room conversations tabs, picker link/unlink undo, new chat and empty state", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const room = await openTask(page, "Checkout em uma etapa");
  await room.getByRole("button", { name: /^Conversas/ }).click();
  const chats = room.getByRole("region", { name: "Conversas da task" });
  const chatTab = chats.getByRole("tab", { name: "Sessão · Ideação de checkout" });
  await expect(chatTab).toHaveAttribute("aria-selected", "true");
  await expect(chats.getByRole("log", { name: "Histórico da conversa" })).toContainText(
    "Li a pesquisa e o PRD",
  );

  await chats.getByRole("button", { name: "Adicionar conversa" }).click();
  const picker = room.getByRole("dialog", { name: "Vincular conversa" });
  await expect(picker).toBeVisible();
  await picker.getByRole("searchbox", { name: "Buscar nodes para vincular" }).fill("revisão");
  await picker.getByRole("button", { name: /Sessão · Revisão de critérios/ }).click();
  await expect(page.getByText("Conversa vinculada à task.")).toBeVisible();
  const linkedTab = chats.getByRole("tab", { name: "Sessão · Revisão de critérios" });
  await expect(linkedTab).toHaveAttribute("aria-selected", "true");
  let data = await loadData(request);
  expect(data.nodes.find((n: { id: string }) => n.id === "task-checkout").chats).toContain(
    "session-review",
  );

  await chats
    .getByRole("button", { name: "Desvincular conversa Sessão · Revisão de critérios" })
    .click();
  await expect(
    page.getByText(
      "Conversa “Sessão · Revisão de critérios” desvinculada da task. O node continua no board.",
    ),
  ).toBeVisible();
  data = await loadData(request);
  expect(data.nodes.find((n: { id: string }) => n.id === "task-checkout").chats).not.toContain(
    "session-review",
  );
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("Ação desfeita.")).toBeVisible();
  await expect(chats.getByRole("tab", { name: "Sessão · Revisão de critérios" })).toBeVisible();

  await chats.getByRole("button", { name: "Adicionar conversa" }).click();
  const picker2 = room.getByRole("dialog", { name: "Vincular conversa" });
  await picker2.getByRole("button", { name: "Nova conversa" }).click();
  await expect(page.getByText("Nova conversa criada no board e vinculada à task.")).toBeVisible();
  await expect(chats.getByRole("tab", { name: "Sessão · Nova conversa" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  data = await loadData(request);
  const task = data.nodes.find((n: { id: string }) => n.id === "task-checkout");
  const newChat = data.nodes.find((n: { title: string }) => n.title === "Sessão · Nova conversa");
  expect(newChat.type).toBe("session");
  expect(newChat.board).toBe("checkout");
  expect(task.chats).toContain(newChat.id);
  await page.keyboard.press("Escape");

  const emptyRoom = await openTask(page, "Cotação de frete por CEP");
  await emptyRoom.getByRole("button", { name: /^Conversas/ }).click();
  const emptyChats = emptyRoom.getByRole("region", { name: "Conversas da task" });
  await expect(
    emptyChats.getByRole("heading", { name: "Nenhuma conversa vinculada" }),
  ).toBeVisible();
  await expect(emptyChats.getByRole("button", { name: "Vincular conversa" })).toBeVisible();
  await expect(emptyChats.getByRole("button", { name: "Nova conversa" })).toBeVisible();
});

test("S8 conversation tray starts collapsed, expands, removes/restores context and updates dirty snapshot", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const room = await openTask(page, "Checkout em uma etapa");
  await room.getByRole("button", { name: /^Conversas/ }).click();
  const chats = room.getByRole("region", { name: "Conversas da task" });
  const tray = chats.getByRole("region", { name: "Contexto da conversa" });
  const toggle = tray.getByRole("button", { name: "Expandir" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(tray.getByText("2 fontes · ≈ 960 tokens")).toBeVisible();
  await toggle.click();
  await expect(tray.getByRole("button", { name: "Recolher" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(tray.getByText("Da task", { exact: true })).toBeVisible();
  await expect(tray.getByText("Da conversa", { exact: true })).toBeVisible();
  await expect(tray.getByText("PRD · Checkout em uma etapa")).toBeVisible();
  await expect(tray.getByText("Pesquisa de checkout")).toBeVisible();

  await tray
    .getByRole("button", { name: "Remover Pesquisa de checkout do contexto desta conversa" })
    .click();
  await expect(
    page.getByText(
      "“Pesquisa de checkout” removido do contexto desta conversa. O node permanece no board.",
    ),
  ).toBeVisible();
  let data = await loadData(request);
  expect(
    data.nodes.find((n: { id: string }) => n.id === "session-checkout").excludedContext,
  ).toContain("note-research");
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("Ação desfeita.")).toBeVisible();
  await expect(tray.getByText("Pesquisa de checkout")).toBeVisible();

  await room.getByRole("button", { name: "Fechar conversas" }).click();
  // edit doc inside room to make the chat snapshot dirty
  await room.getByRole("button", { name: /^PRD · Checkout em uma etapa Documento/ }).click();
  await room.getByRole("button", { name: "Editar", exact: true }).last().click();
  await room.getByLabel("Conteúdo").fill("## Problema\n\nNovo texto do PRD.");
  await room.getByRole("button", { name: "Salvar documento" }).click();
  await room.getByRole("button", { name: "Voltar ao Contexto" }).click();
  await room.getByRole("button", { name: /^Conversas/ }).click();
  const chats2 = room.getByRole("region", { name: "Conversas da task" });
  const tray2 = chats2.getByRole("region", { name: "Contexto da conversa" });
  await expect(tray2.getByText(/1 fonte mudou desde o último envio/)).toBeVisible();
  await expect(tray2.getByRole("button", { name: "Enviar atualização ao agente" })).toBeVisible();
  await tray2.getByRole("button", { name: "Enviar atualização ao agente" }).click();
  await expect(
    page.getByText("Contexto atualizado; nova sessão do agente iniciada.").first(),
  ).toBeVisible();
  await expect(tray2.getByText(/1 fonte mudou desde o último envio/)).toHaveCount(0);
  await expect(tray2.getByText(/Snapshot ativo · 2 itens/)).toBeVisible();
  data = await loadData(request);
  const chat = data.nodes.find((n: { id: string }) => n.id === "session-checkout");
  expect(chat.snapshot["doc-prd"]).toBe(3);
});

test("S8 room opens approval and returns to the same task while same chat scopes context per task", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  const room = await openTask(page, "Resumo do pedido com frete");
  await room.getByRole("button", { name: /Prévia · Resumo do pedido/ }).click();
  const artifact = page.getByRole("dialog", { name: "Prévia · Resumo do pedido" });
  await expect(artifact).toBeVisible();
  await artifact.getByRole("button", { name: "Abrir aprovação vinculada" }).click();
  const linkedApproval = page.getByRole("dialog", { name: "Publicar em 5% dos usuários" });
  await expect(linkedApproval).toBeVisible();
  await expect(linkedApproval.getByRole("button", { name: "Voltar à Sala" })).toBeVisible();
  await linkedApproval.getByRole("button", { name: "Voltar à Sala" }).click();
  await expect(room).toBeVisible();
  await room.getByRole("button", { name: /Publicar em 5% dos usuários/ }).click();
  const approval = page.getByRole("dialog", { name: "Publicar em 5% dos usuários" });
  await expect(approval).toBeVisible();
  await approval.getByRole("button", { name: "Voltar à Sala" }).click();
  const backRoom = page.getByRole("dialog", { name: "Resumo do pedido com frete" });
  await expect(backRoom).toBeVisible();
  await expect(backRoom.getByRole("heading", { name: "Resumo do pedido com frete" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Abrir Sala da task: Checkout em uma etapa" }).click();
  const checkoutRoom = page.getByRole("dialog", { name: "Checkout em uma etapa" });
  await expect(checkoutRoom).toBeVisible();
  await checkoutRoom.getByRole("button", { name: /^Conversas/ }).click();
  const chats = checkoutRoom.getByRole("region", { name: "Conversas da task" });
  await chats.getByRole("button", { name: "Expandir" }).click();
  const tray = chats.getByRole("region", { name: "Contexto da conversa" });
  await expect(tray.getByText("Da task", { exact: true })).toBeVisible();
  await expect(tray.getByText("Da conversa", { exact: true })).toBeVisible();
  await expect(tray.getByText("PRD · Checkout em uma etapa")).toBeVisible();
  await expect(tray.getByText("Pesquisa de checkout")).toBeVisible();
  const taskGroup = tray.locator('[class*="trayGroup"]:not([class*="Label"])').first();
  await expect(taskGroup).not.toContainText("Pesquisa de checkout");
});

test("S8 required boolean form fields must be checked before reply", async ({ page, request }) => {
  const MOCK = "http://127.0.0.1:4199";
  await request.post(`${MOCK}/__mock/config`, {
    data: {
      askKind: "form",
      askFormTitle: "Consentimento",
      askFormFields: [
        { key: "nome", type: "string", title: "Nome", required: true },
        { key: "aceite", type: "boolean", title: "Aceite os termos", required: true },
      ],
    },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir board Checkout", exact: true }).click();
  await page.getByRole("button", { name: "Abrir detalhes: Sessão · Ideação de checkout" }).click();
  const dialog = page.getByRole("dialog", { name: "Sessão · Ideação de checkout" });
  await dialog.getByLabel("Mensagem para a sessão").fill("Pedir consentimento");
  await dialog.getByRole("button", { name: "Enviar mensagem" }).click();
  const formCard = dialog.getByRole("form", { name: "Formulário: Consentimento" });
  await expect(formCard).toBeVisible({ timeout: 10000 });
  await formCard.getByLabel("Nome").fill("Ana");
  await formCard.getByRole("button", { name: "Responder" }).click();
  await expect(formCard.getByRole("alert")).toContainText("Aceite os termos");
  await expect(formCard).toBeVisible();
  const res = await request.get(`${MOCK}/__mock/requests`);
  const body = (await res.json()) as { requests: { path: string }[] };
  expect(body.requests.some((r) => r.path.includes("/form/"))).toBe(false);
  await formCard.getByLabel("Aceite os termos").check();
  await formCard.getByRole("button", { name: "Responder" }).click();
  await expect(dialog.getByText(/Formulário respondido:/)).toBeVisible({ timeout: 10000 });
});
