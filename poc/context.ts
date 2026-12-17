import { Database } from "bun:sqlite";
import { basename } from "node:path";
import { readFileSync, statSync } from "node:fs";

type Section = { id: string; title: string; checks: string[]; note?: string };
type Task = { id: string; project: string; title: string; goal: string };

// A aplicação associa cada sessão à tarefa ativa. A CLI não escolhe o destino.
export function bind(db: Database, session: string, task: Task) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY, project TEXT NOT NULL, title TEXT NOT NULL, goal TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bindings (session TEXT PRIMARY KEY, task TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sections (
      task TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, source TEXT NOT NULL,
      PRIMARY KEY(task,id)
    );
    CREATE TABLE IF NOT EXISTS evidence (
      task TEXT NOT NULL, section TEXT NOT NULL, name TEXT NOT NULL,
      data BLOB NOT NULL, source TEXT NOT NULL, PRIMARY KEY(task,section,name)
    );
  `);
  db.transaction(() => {
    db.run("INSERT OR IGNORE INTO tasks VALUES (?,?,?,?)", [task.id, task.project, task.title, task.goal]);
    const saved = db.query<Task, [string]>("SELECT * FROM tasks WHERE id=?").get(task.id);
    if (saved?.project !== task.project) throw Error("Tarefa de outro projeto.");
    db.run("INSERT INTO bindings VALUES (?,?)", [session, task.id]);
  })();
}

function validSection(value: unknown): value is Section {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<Section>;
  return Object.keys(s).every(k => ["id","title","checks","note"].includes(k))
    && typeof s.id === "string" && /^[\w-]{1,64}$/.test(s.id)
    && typeof s.title === "string" && !!s.title.trim()
    && Array.isArray(s.checks) && s.checks.every(x => typeof x === "string" && x.trim())
    && (s.note === undefined || typeof s.note === "string");
}

export function run(db: Database, session: string, args: string[], input = "") {
  const task = db.query<Task, [string]>(
    "SELECT t.* FROM tasks t JOIN bindings b ON b.task=t.id WHERE b.session=?"
  ).get(session);
  if (!task) throw Error("Sessão sem tarefa vinculada.");
  const [command, id, file] = args;
  if (command === "context" && args.length === 1) return task;
  if (command === "export" && args.length === 1) {
    const rows = db.query<{body:string}, [string]>(
      "SELECT body FROM sections WHERE task=? ORDER BY rowid"
    ).all(task.id);
    return { task, sections: rows.map(row => JSON.parse(row.body)) };
  }
  if (command === "apply" && args.length === 1) {
    const payload = JSON.parse(input);
    const list = payload?.sections;
    if (payload?.task && (payload.task.id !== task.id || payload.task.project !== task.project))
      throw Error("O lote pertence a outra tarefa.");
    if (!Array.isArray(list) || !list.length || list.length > 100 || !list.every(validSection))
      throw Error("Seções inválidas. Consulte pando --help.");
    return db.transaction(() => {
      let added = 0;
      for (const s of list) {
        const body = JSON.stringify({id:s.id, title:s.title, checks:s.checks, note:s.note});
        const result = db.run("INSERT OR IGNORE INTO sections VALUES (?,?,?,?)", [task.id,s.id,body,session]);
        if (result.changes) added++;
        else if (!db.query("SELECT 1 FROM sections WHERE task=? AND id=? AND body=?").get(task.id,s.id,body))
          throw Error(`Conflito na seção ${s.id}. Nenhuma seção foi gravada.`);
      }
      return { task: task.id, added };
    }).immediate();
  }
  if (command === "attach" && args.length === 3) {
    if (!db.query("SELECT 1 FROM sections WHERE task=? AND id=?").get(task.id,id))
      throw Error("Seção ausente na tarefa ativa.");
    const stat = statSync(file);
    if (!stat.isFile() || stat.size > 16 * 1024 * 1024)
      throw Error("A prova de conceito aceita arquivos regulares de até 16 MiB.");
    const name = basename(file);
    const data = readFileSync(file);
    db.run("INSERT INTO evidence VALUES (?,?,?,?,?)", [task.id,id,name,data,session]);
    return { task:task.id, section:id, name, bytes:data.length };
  }
  if (command === "evidence" && args.length === 1) {
    return db.query("SELECT section,name,length(data) AS bytes,source FROM evidence WHERE task=?").all(task.id);
  }
  throw Error("Comando inválido. Consulte pando --help.");
}
