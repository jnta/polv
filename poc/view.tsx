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
    <small>LIQUEN / DIAGNÓSTICO</small>
    <h1>{!result ? "Testando integração…" : result.startsWith("OK") ? "Sessão recuperada" : "Falha no teste"}</h1>
    <p>{result || "Aguardando o evento de criação da sessão."}</p>
  </>;
}

createRoot(document.querySelector("main")!).render(<Probe />);
