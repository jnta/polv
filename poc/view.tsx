import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Electroview } from "electrobun/view";

const rpc = Electroview.defineRPC({ maxRequestTime: 25000, handlers: { requests: {}, messages: {} } });
new Electroview({ rpc });

function Probe() {
  const [result, setResult] = useState("");
  useEffect(() => {
    rpc.request.probe().then(
      (text: string) => setResult(`OK · ${text}`),
      (error: unknown) => setResult(`Erro · ${String(error)}`),
    );
  }, []);
  useEffect(() => {
    if (result) rpc.send.rendered(document.querySelector("p")!.textContent);
  }, [result]);
  return <>
    <small>PANDO / DIAGNÓSTICO</small>
    <h1>{!result ? "Testando integração…" : result.startsWith("OK") ? "Sessão recuperada" : "Falha no teste"}</h1>
    <p>{result || "Aguardando o evento de criação da sessão."}</p>
  </>;
}

type Snapshot = {
  task: { title: string; project: string; goal: string };
  sections: {id: string; title: string; note?: string; checks: string[]}[];
  evidence: {section: string; name: string; source: string}[];
};

function Context() {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState("");
  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    let previous = "";
    async function refresh() {
      try {
        const next: Snapshot = await rpc.request.snapshot();
        if (closed) return;
        setError("");
        const serialized = JSON.stringify(next);
        if (previous !== serialized) {
          previous = serialized;
          setData(next);
        }
      } catch (e) {
        if (!closed) setError(String(e));
      }
      if (!closed) timer = setTimeout(refresh, 1500);
    }
    refresh();
    return () => { closed = true; clearTimeout(timer); };
  }, []);
  useEffect(() => {
    if (!data) return;
    const sections = document.querySelectorAll("section").length;
    const files = document.querySelectorAll("li.attachment").length;
    rpc.send.rendered(`Contexto · ${sections} ${sections === 1 ? "seção" : "seções"} · ${files} ${files === 1 ? "anexo" : "anexos"}`);
  }, [data]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p>Consultando a tarefa…</p>;
  return <>
    <small>PANDO / {data.task.project}</small>
    <h1>{data.task.title}</h1>
    <p>{data.task.goal}</p>
    {!data.sections.length && <p>Aguardando seções da CLI…</p>}
    {data.sections.map(s => <section key={s.id}>
      <h2>{s.title}</h2>
      {s.note && <p>{s.note}</p>}
      <ul>
        {s.checks.map((text,i) => <li key={i}>{text}</li>)}
        {data.evidence.filter(f => f.section === s.id).map(f =>
          <li className="attachment" key={f.name}>Anexo: {f.name} · Sessão: {f.source}</li>)}
      </ul>
    </section>)}
  </>;
}

const root = createRoot(document.querySelector("main")!);
rpc.request.inspectContext().then((inspect: boolean) => root.render(inspect ? <Context /> : <Probe />),
  (error: unknown) => root.render(<p role="alert">{String(error)}</p>));
