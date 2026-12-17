import { BrowserView, BrowserWindow, Utils } from "electrobun/main";
import { Database } from "bun:sqlite";
import { OpenCode } from "@opencode/client";
import { Service } from "@opencode/client/service";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function probe() {
  const endpoint = await Service.discover();
  if (!endpoint) throw new Error("Inicie o serviço do OpenCode.");
  const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) });
  const { version } = await client.server.info();
  const directory = await mkdtemp(join(tmpdir(), "liquen-"));
  const signal = AbortSignal.timeout(10000);
  try {
    const events = client.event.subscribe({ types: ["session.created"] }, { signal })[Symbol.asyncIterator]();
    if ((await events.next()).value?.type !== "server.connected") throw Error("Sem conexão de eventos");
    const session = await client.session.create({ location: { directory }, title: "Liquen · teste" });
    try {
      for (;;) {
        const { value, done } = await events.next();
        if (done) throw Error("Fluxo encerrado");
        if (value.type === "session.created" && value.data.sessionID === session.id) break;
      }
      await events.return?.();
      const path = join(directory, "probe.sqlite");
      const db = new Database(path);
      db.run("CREATE TABLE sessions (id TEXT PRIMARY KEY)");
      db.run("INSERT INTO sessions VALUES (?)", [session.id]);
      db.close();
      const reopened = new Database(path, { readonly: true });
      const row = reopened.query<{id:string}, []>("SELECT id FROM sessions").get();
      reopened.close();
      if (!row || row.id !== session.id) throw Error("Falha ao recuperar a sessão");
      const restored = await client.session.get({ sessionID: row.id });
      if (restored.location.directory !== directory) throw Error("Diretório incorreto");
      return `OpenCode ${version} · Bun ${Bun.version} · SQLite`;
    } finally {
      await client.session.remove({ sessionID: session.id });
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const rpc = BrowserView.defineRPC({
  maxRequestTime: 20000,
  handlers: {
    requests: { probe },
    messages: {
      rendered(result: string) {
        console.log("LIQUEN", result);
        if (process.env.LIQUEN_AUTOCLOSE === "1") setTimeout(() => Utils.quit(), 600);
      },
    },
  },
});

new BrowserWindow({
  title: "Liquen · Integração",
  url: "views://app/index.html",
  frame: { x: 180, y: 180, width: 540, height: 240 },
  rpc,
});
