import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bind, run } from "./context";

const task = {id:"t1",project:"Exemplo",title:"Login",goal:"Validar acesso"};
const section = {id:"homol",title:"Homologação",checks:["Verificar o acesso"]};

test("chats compartilham a tarefa sem misturar projetos ou permitir aceite automático", () => {
  const db = new Database(":memory:");
  try {
    bind(db,"a",task);
    bind(db,"b",task);
    bind(db,"c",{...task,id:"t2",project:"Outro"});
    const apply = (...sections: unknown[]) => run(db,"a",["apply"],JSON.stringify({sections}));
    expect(apply(section)).toEqual({task:"t1",added:1});
    expect(apply(section)).toEqual({task:"t1",added:0});
    expect(() => apply({...section,id:"test"},{...section,title:"Conflito"})).toThrow();
    expect(() => apply({...section,approved:true})).toThrow();
    expect(run(db,"b",["export"])).toEqual({task,sections:[section]});
    expect(run(db,"c",["export"])).toMatchObject({sections:[]});
    expect(() => run(db,"desconhecida",["context"])).toThrow();
  } finally { db.close(); }
});

test("CLI persiste seções e anexos binários entre processos", () => {
  const dir = mkdtempSync(join(tmpdir(),"pando-cli-"));
  try {
    const cli = (args:string[], input = "") => {
      const child = Bun.spawnSync([process.execPath,join(import.meta.dir,"pando.ts"),...args],{
        env:{...process.env,PANDO_DB:join(dir,"test.sqlite"),PANDO_SESSION:"chat"},
        stdin:Buffer.from(input)
      });
      if (child.exitCode !== 0) throw Error(child.stderr.toString());
      return JSON.parse(child.stdout.toString());
    };
    expect(cli(["demo"])).toEqual(cli(["context"]));
    expect(() => cli(["demo"])).toThrow();
    cli(["apply"],JSON.stringify({sections:[section]}));
    const file = join(dir,"teste.bin");
    writeFileSync(file,Buffer.from([0,255,1]));
    expect(() => cli(["attach","prod",file])).toThrow();
    cli(["attach","homol",file]);
    expect(cli(["evidence"])).toEqual([{section:"homol",name:"teste.bin",bytes:3,source:"chat"}]);
    expect(cli(["export"]).sections).toEqual([section]);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
