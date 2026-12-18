#!/usr/bin/env bun
import { Database } from "bun:sqlite";
import { bind, run } from "./context";

const args = Bun.argv.slice(2);
const [command] = args;
if (!command || command === "--help") {
  console.log(`Polv · integração local experimental
Defina POLV_DB e POLV_SESSION antes de usar.
  polv demo                 cria um banco novo com uma tarefa de exemplo
  polv context              mostra apenas a tarefa ativa
  polv export               mostra a tarefa e as seções, sem anexos
  polv apply < secoes.json  adiciona até 100 seções em uma transação
  polv attach ID ARQUIVO    anexa evidência à seção (até 16 MiB)
  polv evidence             lista os anexos da tarefa
Exemplo: {"sections":[{"id":"homol","title":"Homologação","checks":["Validar acesso"]}]}`);
} else {
  try {
    const { POLV_DB: path, POLV_SESSION: session } = process.env;
    if (!path || !session) throw Error("Defina POLV_DB e POLV_SESSION.");
    process.umask(0o077);
    const demo = command === "demo" && args.length === 1;
    if (demo && await Bun.file(path).exists()) throw Error("Use um caminho novo para a demonstração.");
    const db = new Database(path, { create:demo, readwrite:true });
    try {
      if (demo) bind(db,session,{id:"relatorios",project:"Koreto",title:"Exportação de relatórios",goal:"Analisar os dados filtrados em outras ferramentas."});
      const input = command === "apply" ? await Bun.stdin.text() : "";
      console.log(JSON.stringify(run(db,session,demo?["context"]:args,input)));
    } finally { db.close(); }
  } catch (error) {
    console.error(JSON.stringify({error:error instanceof Error ? error.message : String(error)}));
    process.exitCode = 1;
  }
}
