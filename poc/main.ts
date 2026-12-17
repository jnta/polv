import { BrowserView, BrowserWindow, Utils } from "electrobun/main";
import { Database } from "bun:sqlite";
import { OpenCode } from "@opencode/client";
import { Service } from "@opencode/client/service";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bind, run } from "./context";

async function probe() {
  const endpoint = await Service.discover();
  if (!endpoint) throw new Error("Inicie o serviço do OpenCode.");
  const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) });
  const { version } = await client.server.info();
  const directory = await mkdtemp(join(tmpdir(), "pando-"));
  const signal = AbortSignal.timeout(10000);
  try {
    const events = client.event.subscribe({ types: ["session.created"] }, { signal })[Symbol.asyncIterator]();
    if ((await events.next()).value?.type !== "server.connected") throw Error("Sem conexão de eventos");
    const session = await client.session.create({ location: { directory }, title: "Pando · teste" });
    try {
      for (;;) {
        const { value, done } = await events.next();
        if (done) throw Error("Fluxo encerrado");
        if (value.type === "session.created" && value.data.sessionID === session.id) break;
      }
      await events.return?.();
      const path = join(directory, "probe.sqlite");
      const db = new Database(path);
      bind(db,session.id,{id:"probe",project:"Pando",title:"Diagnóstico",goal:"Consultar a tarefa da sessão."});
      db.close();
      const reopened = new Database(path, { readonly: true });
      const row = reopened.query<{id:string}, []>("SELECT session AS id FROM bindings").get();
      const context = row && run(reopened, row.id, ["context"]);
      reopened.close();
      if (!context || !("id" in context) || context.id !== "probe") throw Error("Contexto incorreto");
      if (!row || row.id !== session.id) throw Error("Falha ao recuperar a sessão");
      const restored = await client.session.get({ sessionID: row.id });
      if (restored.location.directory !== directory) throw Error("Diretório incorreto");
      return `OpenCode ${version} · Bun ${Bun.version} · SQLite · contexto vinculado`;
    } finally {
      await client.session.remove({ sessionID: session.id });
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const inspectContext = process.env.PANDO_INSPECT === "1";

function snapshot() {
  const { PANDO_DB: path, PANDO_SESSION: session } = process.env;
  if (!inspectContext || !path || !session) throw Error("Defina PANDO_DB e PANDO_SESSION.");
  const db = new Database(path, { readonly: true });
  try {
    return db.transaction(() => {
      const data = run(db, session, ["export"]);
      if (!("sections" in data)) throw Error("Contexto inválido.");
      return { ...data, evidence: run(db, session, ["evidence"]) };
    })();
  } finally { db.close(); }
}

const rpc = BrowserView.defineRPC({
  maxRequestTime: 20000,
  handlers: {
    requests: { probe, inspectContext: () => inspectContext, snapshot },
    messages: {
      rendered(result: string) {
        console.log("PANDO", result);
        if (process.env.PANDO_AUTOCLOSE === "1") setTimeout(() => Utils.quit(), 600);
      },
    },
  },
});

new BrowserWindow({
  title: "Pando · Integração",
  url: "views://app/index.html",
  frame: { x: 180, y: 180, width: 540, height: inspectContext ? 640 : 240 },
  rpc,
});
