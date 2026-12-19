import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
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
  { keys: [t("ui.ctrl"), "K"], label: t("settings.shortcut.searchAny") },
  { keys: ["/"], label: t("settings.shortcut.searchCanvas") },
  { keys: ["↑", "↓"], label: t("settings.shortcut.navigate") },
  { keys: [t("ui.enter")], label: t("settings.shortcut.enter") },
  { keys: [t("ui.esc")], label: t("settings.shortcut.escape") },
  { keys: [t("ui.shift"), "clique"], label: t("settings.shortcut.multiSelect") },
  { keys: ["V"], label: t("settings.shortcut.selectTool") },
  { keys: ["H"], label: t("settings.shortcut.handTool") },
  { keys: ["N"], label: t("settings.shortcut.newNote") },
  { keys: ["+", "−"], label: t("settings.shortcut.zoom") },
  { keys: ["0"], label: t("settings.shortcut.fit") },
  { keys: [t("ui.tab")], label: t("settings.shortcut.tab") },
];

function settingSection(id: string): string {
  switch (id) {
    case "setLang":
      return t("settings.section.lang");
    case "setData":
      return t("settings.section.data");
    case "setKeys":
      return t("settings.section.keys");
    case "setAbout":
      return t("settings.section.about");
    default:
      return t("settings.section.integrations");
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
        setAnnounce(t("ui.verificando-integracoes"));
        setIntegrationsError(null);
      }
      try {
        const result = await invoke<IntegrationStatus>("integrations_check");
        setStatus(result);
        setIntegrationsError(null);
        if (manual) {
          setAnnounce(t("ui.integracoes-atualizadas"));
          showToast(
            result.usageError ? t("settings.recheck.warnToast") : t("settings.recheck.okToast"),
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : t("settings.recheck.error");
        setIntegrationsError(message);
        if (manual) {
          setAnnounce(t("ui.nao-foi-possivel-verificar-as-integracoe"));
          showToast(t("ui.nao-foi-possivel-verificar-as-integracoe"));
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
      window.matchMedia(t("ui.prefers-reduced-motion-reduce")).matches;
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
      showToast(t("ui.backup-exportado-polv-workspace-json"));
    } catch (err) {
      setDataError(err instanceof Error ? err.message : t("settings.export.error"));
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
      setDataError(t("ui.backup-invalido-o-arquivo-selecionado-na"));
      return;
    }
    try {
      await importWorkspace(parsed);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : t("settings.import.error"));
    }
  }

  function handleReset() {
    openConfirm({
      title: t("settings.reset.title"),
      desc: t("settings.reset.desc"),
      detail: t("settings.reset.irreversible"),
      cancelLabel: t("common.cancel"),
      confirmLabel: t("settings.reset.confirm"),
      onConfirm: async () => {
        await resetWorkspace();
      },
    });
  }

  return (
    <main ref={pageRef} className={styles.page} aria-label={t("shell.settings")}>
      <div className={styles.layout}>
        <aside className={styles.aside} aria-label={t("ui.sobre-configuracoes")}>
          <div className={styles.asideIntro}>
            <h1 ref={headingRef} tabIndex={-1}>
              {t("shell.settings")}
            </h1>
            <p>{t("ui.integracoes-idioma-atalhos-e-dados-locai")}</p>
          </div>
          <button type="button" className="btn secondary" onClick={onBack}>
            <Icon name="arrowLeft" size={15} /> {t("ui.voltar-ao-workspace")}
          </button>
          <nav className={styles.indexNav} aria-label={t("ui.secoes-de-configuracoes")}>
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
            <Icon name="shield" size={14} /> {t("ui.tudo-fica-neste-dispositivo")}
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
              {t("ui.integracoes")}
            </h2>
            <p className={styles.lede}>{t("ui.harnesses-de-agentes-disponiveis-neste-d")}</p>

            {status ? (
              <ul className={styles.harnesses} aria-label={t("ui.harnesses-de-agentes")}>
                {status.harnesses.map((harness) => {
                  const connected = harness.connected;
                  const detail =
                    harness.id === "opencode"
                      ? connected
                        ? t("settings.harness.connected", { count: harness.models.length })
                        : t("settings.harness.opencodeMissing")
                      : t("settings.harness.cliMissing");
                  return (
                    <li key={harness.id} className={styles.harness}>
                      <span className={styles.mark} aria-hidden="true">
                        {harness.mark}
                      </span>
                      <div className={styles.harnessMain}>
                        <div className={styles.harnessHead}>
                          <strong>{harness.name}</strong>
                          <span className={styles.kind}>{t("ui.harness-de-agentes")}</span>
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
                                  {t("common.retry")}
                                </button>
                              </div>
                            ) : status.usageError ? (
                              <div className={styles.inlineError} role="alert">
                                <Icon name="alert" size={14} />
                                <span>
                                  {t("ui.nao-foi-possivel-consultar-o-uso-real-do")}{" "}
                                  {status.usageError}
                                </span>
                                <button
                                  type="button"
                                  className="btn secondary sm"
                                  onClick={() => void loadIntegrations(true)}
                                >
                                  {t("common.retry")}
                                </button>
                              </div>
                            ) : !parsedUsage ? (
                              <div className={styles.usageCard}>
                                <div className={styles.usageTop}>
                                  <h3>{t("ui.uso-de-tokens-opencode")}</h3>
                                </div>
                                <p className={styles.unavailable}>
                                  {t("ui.uso-indisponivel-faca-login-no-opencode-")}
                                </p>
                              </div>
                            ) : (
                              <div className={styles.usageCard}>
                                <div className={styles.usageTop}>
                                  <h3>{t("ui.uso-de-tokens-opencode")}</h3>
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
                                  {t("settings.usage.cycleLine", {
                                    cycle: formatDateRange(
                                      parsedUsage.cycleFrom,
                                      parsedUsage.cycleTo,
                                    ),
                                    renewal:
                                      parsedUsage.renewal !== null
                                        ? ` · ${t("settings.usage.renews", {
                                            date: formatFullDate(parsedUsage.renewal),
                                          })}`
                                        : "",
                                  })}
                                </p>
                                <p className={styles.usageNumbers}>
                                  <strong>{formatCompactNumber(parsedUsage.tokensUsed)}</strong>{" "}
                                  {t("ui.tokens-usados-neste-ciclo")}{" "}
                                  {parsedUsage.monthlyPercent !== null
                                    ? ` · ${t("settings.usage.monthlyPercent", {
                                        percent: formatAmount(parsedUsage.monthlyPercent),
                                      })}`
                                    : ""}
                                </p>
                                {parsedUsage.monthlyPercent !== null ? (
                                  <>
                                    <div
                                      className={styles.meter}
                                      role="img"
                                      aria-label={t("settings.usage.meterLabel", {
                                        percent: formatAmount(parsedUsage.monthlyPercent),
                                        tokens: formatCompactNumber(parsedUsage.tokensUsed),
                                        ideal: parsedUsage.idealPercent,
                                        verdict: parsedUsage.verdictLabel,
                                        consequence: parsedUsage.consequence,
                                      })}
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
                                      {t("ui.ponto-ideal-hoje")}{" "}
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
                                        {item.window.limited
                                          ? ` · ${t("settings.usage.limited")}`
                                          : ""}
                                        {item.window.resetsAt
                                          ? ` · ${t("settings.usage.renews", {
                                              date: formatFullDate(item.window.resetsAt),
                                            })}`
                                          : ""}
                                      </dd>
                                    </div>
                                  ))}
                                  {parsedUsage.budgets.map((budget) => (
                                    <div
                                      key={`${budget.id ?? "budget"}-${budget.scope ?? ""}-${budget.resetsAt ?? ""}`}
                                    >
                                      <dt>
                                        {t("ui.orcamento")}
                                        {budget.scope ? ` · ${budget.scope}` : ""}
                                      </dt>
                                      <dd>
                                        {formatAmount(budget.spent)} {t("ui.de.089153")}{" "}
                                        {formatAmount(budget.limit)} {t("ui.usado")}{" "}
                                        {budget.resetsAt
                                          ? ` · ${t("settings.usage.renews", {
                                              date: formatFullDate(budget.resetsAt),
                                            })}`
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
                                      ? t("settings.usage.sessions", {
                                          count: formatAmount(parsedUsage.sessions),
                                        })
                                      : null}
                                    {parsedUsage.prompts !== null
                                      ? ` · ${t("settings.usage.prompts", {
                                          count: formatAmount(parsedUsage.prompts),
                                        })}`
                                      : null}
                                    {parsedUsage.cost !== null
                                      ? ` · ${t("settings.usage.cost", {
                                          cost: formatAmount(parsedUsage.cost),
                                        })}`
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
                        {connected ? t("settings.status.connected") : t("settings.status.missing")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.loadingText}>
                {loadingIntegrations ? t("settings.loading") : t("settings.none")}
              </p>
            )}

            <div className={styles.verifyRow}>
              <span className={styles.verifyStatus} role="status" aria-live="polite">
                {announce || t("settings.verify.local")}
              </span>
              <button
                type="button"
                className="btn secondary"
                disabled={loadingIntegrations}
                onClick={() => void loadIntegrations(true)}
              >
                <Icon name="refresh" size={14} /> {t("ui.verificar-novamente")}
              </button>
            </div>
          </section>

          <section id="setLang" className={styles.section} aria-labelledby="setLangTitle">
            <h2 id="setLangTitle" tabIndex={-1}>
              {t("ui.idioma")}
            </h2>
            <p className={styles.lede}>{t("ui.o-mvp-fala-portugues-do-brasil-os-textos")}</p>
            <div className={styles.infoRow}>
              <div>
                <strong>{t("ui.idioma-da-interface")}</strong>
                <p>{t("ui.novos-idiomas-entram-depois-do-mvp-sem-m")}</p>
              </div>
              <span className={styles.pill}>{t("ui.portugues-brasil")}</span>
            </div>
          </section>

          <section id="setData" className={styles.section} aria-labelledby="setDataTitle">
            <h2 id="setDataTitle" tabIndex={-1}>
              {t("ui.dados-locais")}
            </h2>
            <p className={styles.lede}>{t("ui.backup-e-restauracao-em-json-exportar-in")}</p>
            <div className={styles.dataRow}>
              <div>
                <strong>{t("ui.exportar-backup")}</strong>
                <p>
                  {boards}{" "}
                  {boards === 1 ? t("settings.data.boardOne") : t("settings.data.boardMany")} ·{" "}
                  {nodes} {nodes === 1 ? t("settings.data.nodeOne") : t("settings.data.nodeMany")}{" "}
                  {t("ui.neste-workspace")}
                </p>
              </div>
              <button type="button" className="btn secondary" onClick={() => void handleExport()}>
                <Icon name="download" size={15} /> {t("ui.exportar-json")}
              </button>
            </div>
            <div className={styles.dataRow}>
              <div>
                <strong>{t("ui.importar-backup")}</strong>
                <p>{t("ui.substitui-os-dados-atuais-pelos-do-arqui")}</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className={styles.fileInput}
                aria-label={t("ui.arquivo-de-backup-json")}
                onChange={(event) => void handleImportFile(event)}
              />
              <button
                type="button"
                className="btn secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Icon name="upload" size={15} /> {t("ui.importar-json")}
              </button>
            </div>
            <div className={styles.dataRow}>
              <div>
                <strong>{t("ui.resetar-dados-locais")}</strong>
                <p>{t("ui.apaga-boards-nodes-relacoes-e-preferenci")}</p>
              </div>
              <button type="button" className="btn secondary danger" onClick={handleReset}>
                <Icon name="trash" size={15} /> {t("ui.resetar-dados")}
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
              {t("ui.atalhos-de-teclado")}
            </h2>
            <p className={styles.lede}>{t("ui.funcionam-no-workspace-em-campos-de-text")}</p>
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
              {t("ui.sobre")}
            </h2>
            <strong className={styles.aboutName}>{t("ui.polv-workspace-espacial")}</strong>
            <p className={styles.aboutBody}>{t("ui.produto-local-first-single-user-dados-hi")}</p>
            <dl className={styles.aboutList}>
              <div>
                <dt>{t("ui.versao.60a850")}</dt>
                <dd>0.1.0</dd>
              </div>
              <div>
                <dt>{t("ui.design-system")}</dt>
                <dd>{t("ui.polv-v0-4-tema-claro-unico")}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </main>
  );
}
