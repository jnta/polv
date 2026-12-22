import http from "node:http";

const PORT = Number(process.env.MOCK_OPENCODE_PORT || 4199);

let state = initialState();

function initialState(seq = 1) {
  return {
    sessions: new Map(),
    requests: [],
    seq,
    config: {
      delayMs: 0,
      unavailable: false,
      failPrompt: false,
      failCreate: false,
      failReply404: false,
      failUsage: false,
      failStats: false,
      askKind: null,
      askAction: "shell",
      askResources: ["/tmp/polv-mock"],
      askMessage: "Permitir execução de teste?",
      askFormTitle: "Dados do pedido",
      askFormFields: [
        { key: "nome", type: "string", title: "Nome", required: true },
        { key: "idade", type: "integer", title: "Idade" },
        { key: "aceite", type: "boolean", title: "Aceite os termos", required: true },
        { key: "interesses", type: "multiselect", title: "Interesses", options: [{ value: "a", label: "Opção A" }, { value: "b", label: "Opção B" }] },
      ],
    },
    limits: {
      workspace: { id: "wrk_mock", name: "Mock Workspace", usageURL: "https://example.test/usage" },
      go: {
        rolling: { percent: 20, limited: false, resetsAt: Date.now() + 3600_000 },
        weekly: { percent: 40, limited: false, resetsAt: Date.now() + 86400_000 * 3 },
        monthly: { percent: 55, limited: false, resetsAt: Date.now() + 86400_000 * 12 },
      },
      budgets: [
        { id: "budget_1", limit: 50, spent: 12.5, scope: "combined", per: "set", coverage: "all", models: [], vendors: [], picked: true, shared: false, resetsAt: Date.now() + 86400_000 * 12 },
      ],
    },
    stats: {
      range: { from: Date.now() - 86400_000 * 30, to: Date.now() },
      sessions: 2,
      subagents: 0,
      prompts: 4,
      steps: 10,
      tokens: { input: 1000, output: 500, reasoning: 0, cache: { read: 0, write: 0 } },
      cost: 0.42,
      tools: {},
      activeDays: 2,
      streak: 1,
      activity: [],
      models: [],
    },
  };
}

function json(res, status, body) {
  const payload = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
    Connection: "close",
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text.trim()) return resolve(null);
      try {
        resolve(JSON.parse(text));
      } catch {
        resolve(null);
      }
    });
  });
}

function record(method, path, body) {
  state.requests.push({ method, path, body, at: Date.now() });
}

function sessionInfo(session) {
  return {
    id: session.id,
    projectID: "mock",
    title: session.title,
    location: session.location,
    permissions: session.permissions,
    model: session.model ?? null,
    agent: "build",
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: session.createdAt, updated: Date.now() },
    outcome: "succeeded",
  };
}

function addPendingAsk(session) {
  if (!state.config.askKind) return;
  const kind = state.config.askKind;
  const latest = session.prompts[session.prompts.length - 1];
  if (!latest) return;
  if (kind === "permission") {
    session.pendingAsk = {
      kind: "permission",
      id: `perm_${state.seq++}`,
      action: state.config.askAction,
      resources: [...state.config.askResources],
      message: state.config.askMessage,
      promptId: latest.id,
    };
  } else {
    session.pendingAsk = {
      kind: "form",
      id: `form_${state.seq++}`,
      title: state.config.askFormTitle,
      fields: state.config.askFormFields,
      promptId: latest.id,
    };
  }
  latest.asked = true;
}

function shortPrompt(text) {
  const marker = "Mensagem da pessoa:\n";
  const idx = text.lastIndexOf(marker);
  if (idx >= 0) return text.slice(idx + marker.length).trim();
  return "Contexto atualizado.";
}

function respondCurrentPrompt(session, text) {
  const latest = session.prompts[session.prompts.length - 1];
  if (!latest) return;
  latest.responded = true;
  let reply = text ?? `Resposta mock: ${shortPrompt(latest.text)}`;
  if (latest.text.includes("Responda somente com um objeto JSON válido")) {
    const match = latest.text.match(/Destinos permitidos[^:]*:\s*([^.\n]+)\./);
    const allowed = match
      ? match[1].split(",").map((item) => item.trim()).filter(Boolean)
      : ["end"];
    const next = allowed.includes("end") ? "end" : (allowed[0] ?? "end");
    reply = JSON.stringify({ next, reason: "decisão do mock" });
  }
  session.assistantMessages.push({
    id: latest.responseId,
    type: "assistant",
    text: reply,
    createdAt: Date.now(),
  });
}

async function handleApi(req, res, url, body) {
  if (state.config.unavailable) {
    json(res, 503, { message: "OpenCode parado (mock)." });
    return;
  }
  const path = url.pathname;
  const method = req.method || "GET";
  if (method === "GET" && path === "/api/info") {
    return json(res, 200, {
      version: "2.6.4",
      pid: process.pid,
      hostname: "mock",
      urls: [`http://127.0.0.1:${PORT}`],
      paths: { tmp: "/tmp" },
      capabilities: {},
    });
  }
  if (method === "GET" && path === "/api/model") {
    return json(res, 200, {
      location: { directory: "/home/jnta" },
      data: [
        { id: "mock-model-a", modelID: "mock-model-a", providerID: "mock", type: "chat", name: "Mock Model A", enabled: true, family: "mock", experimental: { defaultVariant: "default" } },
        { id: "mock-model-b", modelID: "mock-model-b", providerID: "mock", type: "chat", name: "Mock Model B", enabled: true, family: "mock" },
        { id: "embed-1", modelID: "embed-1", providerID: "mock", type: "embedding", name: "Embed", enabled: true },
      ],
    });
  }
  if (method === "GET" && path === "/api/experimental/usage/limits") {
    if (state.config.failUsage) return json(res, 500, { message: "falha simulada no uso" });
    return json(res, 200, { location: { directory: "/home/jnta" }, data: state.limits });
  }
  if (method === "GET" && path === "/api/experimental/session/stats") {
    if (state.config.failUsage || state.config.failStats) return json(res, 500, { message: "falha simulada nas estatísticas de uso" });
    return json(res, 200, { data: state.stats });
  }
  if (method === "GET" && path === "/api/session") {
    return json(res, 200, { data: Array.from(state.sessions.values()).map(sessionInfo) });
  }
  if (method === "POST" && path === "/api/session") {
    if (state.config.failCreate) return json(res, 500, { message: "falha simulada ao criar sessão" });
    const id = body?.id;
    if (!id) return json(res, 400, { message: "id obrigatório" });
    let session = state.sessions.get(id);
    if (!session) {
      session = {
        id,
        title: body.title || "",
        location: body.location || {},
        permissions: body.permissions || [],
        model: body.model,
        createdAt: Date.now(),
        prompts: [],
        promptIds: new Map(),
        assistantMessages: [],
        pendingAsk: null,
      };
      state.sessions.set(id, session);
    }
    return json(res, 200, { data: sessionInfo(session) });
  }
  let match = path.match(/^\/api\/session\/([^/]+)$/);
  if (match && method === "DELETE") {
    const id = decodeURIComponent(match[1]);
    state.sessions.delete(id);
    res.writeHead(204, { Connection: "close" });
    res.end();
    return;
  }
  match = path.match(/^\/api\/session\/([^/]+)\/prompt$/);
  if (match && method === "POST") {
    if (state.config.failPrompt) return json(res, 500, { message: "falha simulada no prompt" });
    const session = state.sessions.get(decodeURIComponent(match[1]));
    if (!session) return json(res, 404, { message: "sessão não encontrada" });
    const id = body.id;
    const text = body.text || "";
    if (!session.promptIds.has(id)) {
      const responseId = `msg_resp_${state.seq++}`;
      const prompt = { id, text, at: Date.now(), responseId, responded: false, interrupted: false, asked: false };
      session.prompts.push(prompt);
      session.promptIds.set(id, prompt);
      addPendingAsk(session);
    } else {
      const prompt = session.promptIds.get(id);
      prompt.at = Date.now();
      prompt.interrupted = false;
      if (!prompt.asked) prompt.responded = false;
    }
    return json(res, 200, {
      data: { id, sessionID: session.id, time: { created: Date.now() }, type: "user", payload: { text }, delivery: "start" },
    });
  }
  match = path.match(/^\/api\/session\/([^/]+)\/message$/);
  if (match && method === "GET") {
    const session = state.sessions.get(decodeURIComponent(match[1]));
    if (!session) return json(res, 404, { message: "sessão não encontrada" });
    const data = [];
    for (const prompt of session.prompts) {
      data.push({ id: prompt.id, type: "user", time: { created: prompt.at }, text: prompt.text });
      if (prompt.responded) {
        const assistant = session.assistantMessages.find((m) => m.id === prompt.responseId);
        if (assistant) {
          data.push({
            id: assistant.id,
            type: "assistant",
            time: { created: assistant.createdAt },
            agent: "build",
            model: { id: "mock-model-a", providerID: "mock" },
            content: [{ type: "text", text: assistant.text }],
          });
        }
      }
    }
    return json(res, 200, { data, cursor: { previous: null, next: null } });
  }
  match = path.match(/^\/api\/experimental\/session\/([^/]+)\/wait$/);
  if (match && method === "POST") {
    const session = state.sessions.get(decodeURIComponent(match[1]));
    if (!session) return json(res, 404, { message: "sessão não encontrada" });
    const latest = session.prompts[session.prompts.length - 1];
    if (!latest || latest.responded || session.pendingAsk || latest.interrupted) {
      res.writeHead(204, { Connection: "close" });
      res.end();
      return;
    }
    const startedWait = Date.now();
    while (
      !latest.responded &&
      !latest.interrupted &&
      !session.pendingAsk &&
      Date.now() - latest.at < state.config.delayMs &&
      Date.now() - startedWait < 5000
    ) {
      await new Promise((r) => setTimeout(r, 15));
    }
    if (!latest.responded && !latest.interrupted && !session.pendingAsk && Date.now() - latest.at >= state.config.delayMs) {
      respondCurrentPrompt(session);
    }
    res.writeHead(204, { Connection: "close" });
    res.end();
    return;
  }
  match = path.match(/^\/api\/session\/([^/]+)\/interrupt$/);
  if (match && method === "POST") {
    const session = state.sessions.get(decodeURIComponent(match[1]));
    if (session) {
      const latest = session.prompts[session.prompts.length - 1];
      if (latest) latest.interrupted = true;
    }
    return json(res, 200, { ok: true });
  }
  match = path.match(/^\/api\/session\/([^/]+)\/permission$/);
  if (match && method === "GET") {
    const session = state.sessions.get(decodeURIComponent(match[1]));
    if (!session) return json(res, 404, { message: "sessão não encontrada" });
    if (session.pendingAsk?.kind === "permission") {
      const ask = session.pendingAsk;
      return json(res, 200, {
        data: [{ id: ask.id, sessionID: session.id, action: ask.action, resources: ask.resources, message: ask.message, save: [], metadata: {}, source: "mock" }],
      });
    }
    return json(res, 200, { data: [] });
  }
  match = path.match(/^\/api\/session\/([^/]+)\/form$/);
  if (match && method === "GET") {
    const session = state.sessions.get(decodeURIComponent(match[1]));
    if (!session) return json(res, 404, { message: "sessão não encontrada" });
    if (session.pendingAsk?.kind === "form") {
      const ask = session.pendingAsk;
      return json(res, 200, {
        data: [{ id: ask.id, sessionID: session.id, title: ask.title, fields: ask.fields, metadata: {} }],
      });
    }
    return json(res, 200, { data: [] });
  }
  match = path.match(/^\/api\/session\/([^/]+)\/permission\/([^/]+)\/reply$/);
  if (match && method === "POST") {
    const session = state.sessions.get(decodeURIComponent(match[1]));
    const requestId = decodeURIComponent(match[2]);
    if (state.config.failReply404) {
      if (session) session.pendingAsk = null;
      return json(res, 404, { name: "PermissionNotFoundError", message: "pedido expirado" });
    }
    if (!session || session.pendingAsk?.kind !== "permission" || session.pendingAsk.id !== requestId) {
      return json(res, 404, { message: "pedido não encontrado" });
    }
    const decision = body?.decision;
    session.pendingAsk = null;
    respondCurrentPrompt(
      session,
      decision === "once" ? "Permissão concedida uma vez." : "Permissão recusada.",
    );
    res.writeHead(204, { Connection: "close" });
    res.end();
    return;
  }
  match = path.match(/^\/api\/session\/([^/]+)\/form\/([^/]+)\/reply$/);
  if (match && method === "POST") {
    const session = state.sessions.get(decodeURIComponent(match[1]));
    const formId = decodeURIComponent(match[2]);
    if (state.config.failReply404) {
      if (session) session.pendingAsk = null;
      return json(res, 404, { message: "formulário expirado" });
    }
    if (!session || session.pendingAsk?.kind !== "form" || session.pendingAsk.id !== formId) {
      return json(res, 404, { message: "formulário não encontrado" });
    }
    session.pendingAsk = null;
    respondCurrentPrompt(session, `Formulário respondido: ${JSON.stringify(body?.answer ?? {})}`);
    res.writeHead(204, { Connection: "close" });
    res.end();
    return;
  }
  return json(res, 404, { name: "NotFoundError", message: `rota mock ausente: ${method} ${path}` });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
  const body = await readBody(req);
  if (url.pathname === "/__mock/reset" && req.method === "POST") {
    const previousSeq = state.seq;
    state = initialState(previousSeq);
    return json(res, 200, { ok: true });
  }
  if (url.pathname === "/__mock/config" && req.method === "POST") {
    Object.assign(state.config, body || {});
    if (body && "limits" in body) state.limits = body.limits;
    if (body && "stats" in body) state.stats = body.stats;
    return json(res, 200, { ok: true, config: state.config });
  }
  if (url.pathname === "/__mock/requests" && req.method === "GET") {
    return json(res, 200, { requests: state.requests });
  }
  if (url.pathname === "/__mock/state" && req.method === "GET") {
    return json(res, 200, {
      config: state.config,
      sessions: Array.from(state.sessions.values()).map((s) => ({
        id: s.id,
        title: s.title,
        location: s.location,
        permissions: s.permissions,
        prompts: s.prompts.map((p) => ({ id: p.id, text: p.text, responded: p.responded, interrupted: p.interrupted })),
      })),
    });
  }
  if (url.pathname.startsWith("/api/")) {
    record(req.method || "GET", url.pathname, body);
    try {
      await handleApi(req, res, url, body);
    } catch (err) {
      json(res, 500, { message: String(err) });
    }
    return;
  }
  json(res, 404, { message: "não encontrado" });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`mock-opencode em http://127.0.0.1:${PORT}`);
});
