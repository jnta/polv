import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { invoke } from "../../lib/ipc";
import type { IntegrationStatus, WorkspaceExport } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import styles from "./SettingsPage.module.css";
import {
  formatAmount,
  formatCompactNumber,
  formatDateRange,
  formatFullDate,
  parseUsage,
} from "./usage";

const SECTION_IDS = ["setInt", "setLang", "setData", "setKeys", "setAbout"] as const;

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["Ctrl", "K"], label: "Abrir a busca em qualquer tela" },
  { keys: ["/"], label: "Abrir a busca (canvas)" },
  { keys: ["↑", "↓"], label: "Navegar resultados e opções de listbox" },
  { keys: ["Enter"], label: "Abrir o node focado ou confirmar" },
  { keys: ["Esc"], label: "Fechar diálogo, menu, paleta ou limpar seleção" },
  { keys: ["Shift", "clique"], label: "Selecionar vários nodes" },
  { keys: ["V"], label: "Ferramenta selecionar e mover" },
  { keys: ["H"], label: "Ferramenta mão (mover canvas)" },
  { keys: ["N"], label: "Nova nota no board atual" },
  { keys: ["+", "−"], label: "Zoom do canvas" },
  { keys: ["0"], label: "Enquadrar o canvas" },
  { keys: ["Tab"], label: "Percorrer controles e ações" },
];

function settingSection(id: string): string {
  switch (id) {
    case "setLang":
      return "Idioma";
    case "setData":
      return "Dados locais";
    case "setKeys":
      return "Atalhos";
    case "setAbout":
      return "Sobre";
    default:
      return "Integrações";
  }
}

export function SettingsPage({ onBack }: { onBack: () => void }) {
  const snapshot = useWorkspace((s) => s.snapshot);
  const exportWorkspace = useWorkspace((s) => s.exportWorkspace);
  const importWorkspace = useWorkspace((s) => s.importWorkspace);
  const resetWorkspace = useWorkspace((s) => s.resetWorkspace);
  const openConfirm = useWorkspace((s) => s.openConfirm);
  const showToast = useWorkspace((s) => s.showToast);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const jumpLockRef = useRef<string | null>(null);
  const [activeSection, setActiveSection] = useState<string>("setInt");
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [loadingIntegrations, setLoadingIntegrations] = useState(true);
  const [integrationsError, setIntegrationsError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    let raf = 0;
    const root = pageRef.current;
    const update = () => {
      raf = 0;
      if (jumpLockRef.current) {
        const target = document.getElementById(jumpLockRef.current);
        if (!target || target.getBoundingClientRect().top <= 180) {
          jumpLockRef.current = null;
        } else {
          return;
        }
      }
      let current: string = SECTION_IDS[0];
      const base = root ? root.getBoundingClientRect().top : 0;
      for (const id of SECTION_IDS) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= base + 160) {
          current = id;
        }
      }
      const atBottom = root
        ? root.scrollTop + root.clientHeight >= root.scrollHeight - 4 &&
          root.scrollHeight > root.clientHeight
        : window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 &&
          document.documentElement.scrollHeight > window.innerHeight;
      if (atBottom) current = SECTION_IDS[SECTION_IDS.length - 1];
      setActiveSection(current);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    root?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, true);
    update();
    return () => {
      root?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll, true);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const loadIntegrations = useCallback(
    async (manual: boolean) => {
      setLoadingIntegrations(true);
      if (manual) {
        setAnnounce("Verificando integrações…");
        setIntegrationsError(null);
      }
      try {
        const result = await invoke<IntegrationStatus>("integrations_check");
        setStatus(result);
        setIntegrationsError(null);
        if (manual) {
          setAnnounce("Integrações atualizadas.");
          showToast(
            result.usageError
              ? "Integrações verificadas com alerta no uso do OpenCode."
              : "Integrações verificadas.",
          );
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Não foi possível verificar as integrações.";
        setIntegrationsError(message);
        if (manual) {
          setAnnounce("Não foi possível verificar as integrações.");
          showToast("Não foi possível verificar as integrações.");
        }
      } finally {
        setLoadingIntegrations(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    void loadIntegrations(false);
  }, [loadIntegrations]);

  const parsedUsage = useMemo(
    () => (status ? parseUsage(status.usage, Date.now()) : null),
    [status],
  );

  if (!snapshot) return null;

  const boards = Object.keys(snapshot.boards).length;
  const nodes = snapshot.nodes.length;

  function jumpToSection(event: React.MouseEvent<HTMLAnchorElement>, id: string) {
    event.preventDefault();
    const section = document.getElementById(id);
    const heading = section?.querySelector<HTMLElement>("h2");
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setActiveSection(id);
    jumpLockRef.current = id;
    window.setTimeout(
      () => {
        if (jumpLockRef.current === id) jumpLockRef.current = null;
      },
      reduced ? 0 : 650,
    );
    heading?.focus({ preventScroll: true });
    section?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

  async function handleExport() {
    setDataError(null);
    try {
      const data: WorkspaceExport = await exportWorkspace();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "polv-workspace.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      showToast("Backup exportado: polv-workspace.json.");
    } catch (err) {
      setDataError(err instanceof Error ? err.message : "Não foi possível exportar o backup.");
    }
  }

  async function handleImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setDataError(null);
    let parsed: unknown;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch {
      setDataError("Backup inválido: o arquivo selecionado não contém JSON válido.");
      return;
    }
    try {
      await importWorkspace(parsed);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : "Não foi possível importar o backup.");
    }
  }

  function handleReset() {
    openConfirm({
      title: "Resetar dados locais?",
      desc: "Apaga boards, nodes, relações e preferências deste dispositivo e volta ao estado zero.",
      detail: "Esta ação não pode ser desfeita.",
      cancelLabel: "Cancelar",
      confirmLabel: "Resetar dados",
      onConfirm: async () => {
        await resetWorkspace();
      },
    });
  }

  return (
    <main ref={pageRef} className={styles.page} aria-label="Configurações">
      <div className={styles.layout}>
        <aside className={styles.aside} aria-label="Sobre Configurações">
          <div className={styles.asideIntro}>
            <h1 ref={headingRef} tabIndex={-1}>
              Configurações
            </h1>
            <p>Integrações, idioma, atalhos e dados locais.</p>
          </div>
          <button type="button" className="btn secondary" onClick={onBack}>
            <Icon name="arrowLeft" size={15} />
            Voltar ao workspace
          </button>
          <nav className={styles.indexNav} aria-label="Seções de Configurações">
            {SECTION_IDS.map((id) => (
              <a
                key={id}
                href={`#${id}`}
                className={`${styles.indexLink} ${activeSection === id ? styles.indexLinkActive : ""}`}
                aria-current={activeSection === id ? "location" : undefined}
                onClick={(event) => jumpToSection(event, id)}
              >
                {settingSection(id)}
              </a>
            ))}
          </nav>
          <p className={styles.localNote}>
            <Icon name="shield" size={14} />
            Tudo fica neste dispositivo.
          </p>
        </aside>

        <div className={styles.sheet}>
          <section
            id="setInt"
            className={styles.section}
            aria-labelledby="setIntTitle"
            aria-busy={loadingIntegrations}
          >
            <h2 id="setIntTitle" tabIndex={-1}>
              Integrações
            </h2>
            <p className={styles.lede}>Harnesses de agentes disponíveis neste dispositivo.</p>

            {status ? (
              <ul className={styles.harnesses} aria-label="Harnesses de agentes">
                {status.harnesses.map((harness) => {
                  const connected = harness.connected;
                  const detail =
                    harness.id === "opencode"
                      ? connected
                        ? `CLI local detectado · ${harness.models.length} modelos · habilitado para novas sessões`
                        : "OpenCode não encontrado neste dispositivo. Abra o OpenCode e verifique novamente."
                      : "CLI não localizado neste dispositivo. Instale e verifique novamente.";
                  return (
                    <li key={harness.id} className={styles.harness}>
                      <span className={styles.mark} aria-hidden="true">
                        {harness.mark}
                      </span>
                      <div className={styles.harnessMain}>
                        <div className={styles.harnessHead}>
                          <strong>{harness.name}</strong>
                          <span className={styles.kind}>Harness de agentes</span>
                        </div>
                        <p className={styles.harnessDetail}>{detail}</p>
                        {harness.id === "opencode" && connected ? (
                          <div className={styles.usageWrap}>
                            {integrationsError ? (
                              <div className={styles.inlineError} role="alert">
                                <Icon name="alert" size={14} />
                                <span>{integrationsError}</span>
                                <button
                                  type="button"
                                  className="btn secondary sm"
                                  onClick={() => void loadIntegrations(true)}
                                >
                                  Tentar de novo
                                </button>
                              </div>
                            ) : status.usageError ? (
                              <div className={styles.inlineError} role="alert">
                                <Icon name="alert" size={14} />
                                <span>
                                  Não foi possível consultar o uso real do OpenCode:{" "}
                                  {status.usageError}
                                </span>
                                <button
                                  type="button"
                                  className="btn secondary sm"
                                  onClick={() => void loadIntegrations(true)}
                                >
                                  Tentar de novo
                                </button>
                              </div>
                            ) : !parsedUsage ? (
                              <div className={styles.usageCard}>
                                <div className={styles.usageTop}>
                                  <h3>Uso de tokens · OpenCode</h3>
                                </div>
                                <p className={styles.unavailable}>
                                  Uso indisponível: faça login no OpenCode para consultar os limites
                                  e o consumo deste workspace.
                                </p>
                              </div>
                            ) : (
                              <div className={styles.usageCard}>
                                <div className={styles.usageTop}>
                                  <h3>Uso de tokens · OpenCode</h3>
                                  <span
                                    className={`${styles.verdict} ${
                                      styles[`verdict_${parsedUsage.verdictKind}`] ?? ""
                                    }`}
                                  >
                                    <Icon
                                      name={
                                        parsedUsage.verdictKind === "above" ||
                                        parsedUsage.verdictKind === "limited"
                                          ? "alert"
                                          : "check"
                                      }
                                      size={13}
                                    />
                                    {parsedUsage.verdictLabel}
                                  </span>
                                </div>
                                <p className={styles.usageCycle}>
                                  Ciclo{" "}
                                  {formatDateRange(parsedUsage.cycleFrom, parsedUsage.cycleTo)}
                                  {parsedUsage.renewal !== null
                                    ? ` · renova em ${formatFullDate(parsedUsage.renewal)}`
                                    : ""}
                                </p>
                                <p className={styles.usageNumbers}>
                                  <strong>{formatCompactNumber(parsedUsage.tokensUsed)}</strong>{" "}
                                  tokens usados neste ciclo
                                  {parsedUsage.monthlyPercent !== null
                                    ? ` · ${formatAmount(parsedUsage.monthlyPercent)}% do limite mensal`
                                    : ""}
                                </p>
                                {parsedUsage.monthlyPercent !== null ? (
                                  <>
                                    <div
                                      className={styles.meter}
                                      role="img"
                                      aria-label={`Uso do ciclo: ${formatAmount(parsedUsage.monthlyPercent)}% do limite mensal (${formatCompactNumber(parsedUsage.tokensUsed)} tokens usados). Ponto ideal hoje: ${parsedUsage.idealPercent}% do limite. ${parsedUsage.verdictLabel}. ${parsedUsage.consequence}`}
                                    >
                                      <div className={styles.meterTrack}>
                                        <span
                                          className={styles.meterFill}
                                          style={{
                                            width: `${Math.min(100, Math.max(0, parsedUsage.monthlyPercent))}%`,
                                          }}
                                        />
                                      </div>
                                      <span
                                        className={styles.meterMarker}
                                        style={{
                                          left: `${Math.min(100, Math.max(0, parsedUsage.idealPercent))}%`,
                                        }}
                                      />
                                    </div>
                                    <p className={styles.ideal}>
                                      Ponto ideal hoje ·{" "}
                                      <strong>{parsedUsage.idealPercent}%</strong>
                                    </p>
                                  </>
                                ) : null}
                                <p className={styles.consequence}>{parsedUsage.consequence}</p>
                                <dl className={styles.usageList}>
                                  {parsedUsage.windows.map((item) => (
                                    <div key={item.key}>
                                      <dt>{item.label}</dt>
                                      <dd>
                                        {formatAmount(item.window.percent)}%
                                        {item.window.limited ? " · limite atingido" : ""}
                                        {item.window.resetsAt
                                          ? ` · renova em ${formatFullDate(item.window.resetsAt)}`
                                          : ""}
                                      </dd>
                                    </div>
                                  ))}
                                  {parsedUsage.budgets.map((budget) => (
                                    <div
                                      key={`${budget.id ?? "budget"}-${budget.scope ?? ""}-${budget.resetsAt ?? ""}`}
                                    >
                                      <dt>Orçamento{budget.scope ? ` · ${budget.scope}` : ""}</dt>
                                      <dd>
                                        {formatAmount(budget.spent)} de {formatAmount(budget.limit)}{" "}
                                        usado
                                        {budget.resetsAt
                                          ? ` · renova em ${formatFullDate(budget.resetsAt)}`
                                          : ""}
                                      </dd>
                                    </div>
                                  ))}
                                </dl>
                                {parsedUsage.sessions !== null ||
                                parsedUsage.prompts !== null ||
                                parsedUsage.cost !== null ? (
                                  <p className={styles.usageMeta}>
                                    {parsedUsage.sessions !== null
                                      ? `${formatAmount(parsedUsage.sessions)} sessões`
                                      : null}
                                    {parsedUsage.prompts !== null
                                      ? ` · ${formatAmount(parsedUsage.prompts)} prompts`
                                      : null}
                                    {parsedUsage.cost !== null
                                      ? ` · custo ${formatAmount(parsedUsage.cost)}`
                                      : null}
                                  </p>
                                ) : null}
                              </div>
                            )}
                          </div>
                        ) : null}
                      </div>
                      <span className={connected ? styles.stateOk : styles.stateMuted}>
                        <Icon name={connected ? "check" : "alert"} size={13} />
                        {connected ? "Conectado" : "Não encontrado"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.loadingText}>
                {loadingIntegrations
                  ? "Consultando integrações locais…"
                  : "Nenhuma integração verificada ainda."}
              </p>
            )}

            <div className={styles.verifyRow}>
              <span className={styles.verifyStatus} role="status" aria-live="polite">
                {announce || "Verificação local"}
              </span>
              <button
                type="button"
                className="btn secondary"
                disabled={loadingIntegrations}
                onClick={() => void loadIntegrations(true)}
              >
                <Icon name="refresh" size={14} />
                Verificar novamente
              </button>
            </div>
          </section>

          <section id="setLang" className={styles.section} aria-labelledby="setLangTitle">
            <h2 id="setLangTitle" tabIndex={-1}>
              Idioma
            </h2>
            <p className={styles.lede}>
              O MVP fala português do Brasil. Os textos já estão preparados para i18n, sem rótulos
              em inglês.
            </p>
            <div className={styles.infoRow}>
              <div>
                <strong>Idioma da interface</strong>
                <p>Novos idiomas entram depois do MVP, sem mudar o formato dos dados.</p>
              </div>
              <span className={styles.pill}>Português (Brasil)</span>
            </div>
          </section>

          <section id="setData" className={styles.section} aria-labelledby="setDataTitle">
            <h2 id="setDataTitle" tabIndex={-1}>
              Dados locais
            </h2>
            <p className={styles.lede}>
              Backup e restauração em JSON. Exportar inclui boards, nodes, relações e o nome do
              workspace.
            </p>
            <div className={styles.dataRow}>
              <div>
                <strong>Exportar backup</strong>
                <p>
                  {boards} {boards === 1 ? "board" : "boards"} · {nodes}{" "}
                  {nodes === 1 ? "node" : "nodes"} neste workspace.
                </p>
              </div>
              <button type="button" className="btn secondary" onClick={() => void handleExport()}>
                <Icon name="download" size={15} />
                Exportar JSON
              </button>
            </div>
            <div className={styles.dataRow}>
              <div>
                <strong>Importar backup</strong>
                <p>
                  Substitui os dados atuais pelos do arquivo. Exporte antes se quiser guardar o
                  estado atual.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className={styles.fileInput}
                aria-label="Arquivo de backup JSON"
                onChange={(event) => void handleImportFile(event)}
              />
              <button
                type="button"
                className="btn secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Icon name="upload" size={15} />
                Importar JSON
              </button>
            </div>
            <div className={styles.dataRow}>
              <div>
                <strong>Resetar dados locais</strong>
                <p>
                  Apaga boards, nodes, relações e preferências deste dispositivo e volta ao estado
                  zero.
                </p>
              </div>
              <button type="button" className="btn secondary danger" onClick={handleReset}>
                <Icon name="trash" size={15} />
                Resetar dados
              </button>
            </div>
            {dataError ? (
              <p className={styles.dataError} role="alert">
                <Icon name="alert" size={14} />
                {dataError}
              </p>
            ) : null}
          </section>

          <section id="setKeys" className={styles.section} aria-labelledby="setKeysTitle">
            <h2 id="setKeysTitle" tabIndex={-1}>
              Atalhos de teclado
            </h2>
            <p className={styles.lede}>
              Funcionam no workspace; em campos de texto, as teclas de edição continuam com o campo.
            </p>
            <dl className={styles.shortcuts}>
              {SHORTCUTS.map((shortcut) => (
                <div key={`${shortcut.keys.join("+")}-${shortcut.label}`}>
                  <dt>
                    {shortcut.keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </dt>
                  <dd>{shortcut.label}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section id="setAbout" className={styles.section} aria-labelledby="setAboutTitle">
            <h2 id="setAboutTitle" tabIndex={-1}>
              Sobre
            </h2>
            <strong className={styles.aboutName}>Polv · Workspace espacial</strong>
            <p className={styles.aboutBody}>
              Produto local first, single-user. Dados, histórico e execução vivem neste dispositivo;
              nada é enviado para a nuvem.
            </p>
            <dl className={styles.aboutList}>
              <div>
                <dt>Versão</dt>
                <dd>0.1.0</dd>
              </div>
              <div>
                <dt>Design System</dt>
                <dd>Polv v0.4 · tema claro único</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </main>
  );
}
