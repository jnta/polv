import { useEffect, useMemo, useRef, useState } from "react";
import logoCream from "../../assets/logos/liquen-logo-cream.svg";
import symbolCream from "../../assets/logos/liquen-symbol-cream.svg";
import { FirstBoardDialog } from "../../components/FirstBoardDialog";
import { Icon } from "../../components/Icon";
import { SystemBanners } from "../../components/SystemBanners";
import { t } from "../../i18n/ptBR";
import { useWorkspace } from "../../store/workspace";
import { CanvasView } from "../canvas/CanvasView";
import { FactoryPage } from "../factory/FactoryPage";
import { MemoryPage } from "../memory/MemoryPage";
import { SettingsPage } from "../settings/SettingsPage";
import styles from "./Shell.module.css";

export function Shell() {
  const snapshot = useWorkspace((s) => s.snapshot);
  const view = useWorkspace((s) => s.view);
  const setView = useWorkspace((s) => s.setView);
  const loadExample = useWorkspace((s) => s.loadExample);
  const setPreference = useWorkspace((s) => s.setPreference);
  const openSearch = useWorkspace((s) => s.openSearch);
  const openNewSession = useWorkspace((s) => s.openNewSession);
  const [boardDialogOpen, setBoardDialogOpen] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const returnViewRef = useRef("global");
  const settingsBtnRef = useRef<HTMLButtonElement>(null);

  const boards = useMemo(
    () => (snapshot ? Object.values(snapshot.boards).sort((a, b) => a.y - b.y || a.x - b.x) : []),
    [snapshot],
  );

  useEffect(() => {
    if (!railOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === t("ui.escape")) setRailOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [railOpen]);

  if (!snapshot) return null;
  const railCollapsed = snapshot.preferences.railCollapsed !== "0" && !railOpen;
  const isMobileWidth = typeof window !== "undefined" && window.innerWidth <= 640;
  const activeBoard =
    view !== "global" && !view.startsWith("phase:") ? snapshot.boards[view] : null;
  const activePhase = view.startsWith("phase:")
    ? boards.flatMap((b) => b.phases ?? []).find((p) => p.id === view.slice(6))
    : null;
  const isFactory = view === "factory" || view.startsWith("factory:");

  const selectView = (next: string) => {
    setView(next);
    setRailOpen(false);
    requestAnimationFrame(() => {
      document.getElementById("stage")?.focus({ preventScroll: true });
    });
  };

  return (
    <div className={`${styles.shell} ${railCollapsed ? styles.shellCollapsed : ""}`}>
      <a className="skipLink" href="#stage">
        {t("shell.skipToCanvas")}
      </a>
      <aside
        className={`${styles.rail} ${railOpen ? styles.railOpen : ""}`}
        aria-label={t("ui.navegacao-do-workspace")}
      >
        <div className={styles.brand}>
          <img className={styles.brandLogo} src={logoCream} alt={t("onboarding.brandAlt")} />
          <img className={styles.brandSymbol} src={symbolCream} alt={t("onboarding.brandAlt")} />
          <button
            type="button"
            className={t("ui.v0-iconbtn", { v0: styles.railToggle })}
            aria-label={
              railOpen
                ? t("shell.closeNav")
                : railCollapsed
                  ? t("shell.expandRail")
                  : t("shell.collapseRail")
            }
            title={
              railOpen
                ? t("shell.closeNav")
                : railCollapsed
                  ? t("shell.expandRail")
                  : t("shell.collapseRail")
            }
            onClick={() => {
              if (isMobileWidth) {
                setRailOpen((open) => !open);
                return;
              }
              void setPreference("railCollapsed", railCollapsed ? "0" : "1");
            }}
          >
            <Icon
              name={railOpen ? "close" : railCollapsed ? "chevronRight" : "chevronLeft"}
              size={16}
            />
          </button>
        </div>
        <nav className={styles.railNav} aria-label={t("ui.principal")}>
          <button
            type="button"
            data-nav="global"
            className={`${styles.railBtn} ${view === "global" ? styles.active : ""}`}
            aria-current={view === "global" ? "page" : undefined}
            aria-label={t("shell.global")}
            title={t("shell.global")}
            onClick={() => selectView("global")}
          >
            <Icon name="global" size={18} />
            <span className={styles.railText}>{t("shell.global")}</span>
          </button>
          <button
            type="button"
            className={styles.railBtn}
            title={t("shell.search")}
            aria-label={t("shell.search")}
            onClick={() => openSearch()}
          >
            <Icon name="search" size={18} />
            <span className={styles.railText}>{t("shell.search")}</span>
          </button>
          <button
            type="button"
            data-nav="factory"
            className={`${styles.railBtn} ${isFactory ? styles.active : ""}`}
            title={t("shell.factory")}
            aria-label={t("shell.factory")}
            aria-current={isFactory ? "page" : undefined}
            onClick={() => selectView("factory")}
          >
            <Icon name="layers" size={18} />
            <span className={styles.railText}>{t("shell.factory")}</span>
          </button>
          <button
            type="button"
            className={`${styles.railBtn} ${view === "memory" ? styles.active : ""}`}
            title={t("shell.memory")}
            aria-label={t("shell.memory")}
            aria-current={view === "memory" ? "page" : undefined}
            onClick={() => selectView("memory")}
          >
            <Icon name="book" size={18} />
            <span className={styles.railText}>{t("shell.memory")}</span>
          </button>
        </nav>
        <div className={styles.railLabelRow}>
          <span>{t("shell.boards")}</span>
          <span className={styles.railCount}>{boards.length}</span>
        </div>
        <nav className={styles.railNav} aria-label={t("ui.boards")}>
          {boards.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`${styles.railBtn} ${styles.boardBtn} ${view === b.id ? styles.active : ""}`}
              aria-current={view === b.id ? "page" : undefined}
              aria-label={t("shell.openBoard", { name: b.name })}
              title={b.name}
              onClick={() => selectView(b.id)}
            >
              <span className={`${styles.boardLetter} ${styles[b.color] ?? ""}`} aria-hidden="true">
                {b.letter || "B"}
              </span>
              <span className={styles.railText}>{b.name}</span>
            </button>
          ))}
          <button
            type="button"
            className={`${styles.railBtn} ${styles.railNewBoard}`}
            aria-label={t("shell.newBoard")}
            title={t("shell.newBoard")}
            onClick={() => setBoardDialogOpen(true)}
          >
            <Icon name="plus" size={18} />
            <span className={styles.railText}>{t("shell.newBoard")}</span>
          </button>
        </nav>
        <div className={styles.railSpacer} />
        <button
          type="button"
          className={styles.railPrimary}
          disabled={boards.length === 0}
          title={boards.length === 0 ? t("shell.sessionDisabled") : t("shell.newSession")}
          aria-label={boards.length === 0 ? t("shell.sessionDisabled") : t("shell.newSession")}
          onClick={() => openNewSession()}
        >
          <Icon name="sparkle" size={16} />
          <span className={styles.railText}>{t("shell.newSession")}</span>
        </button>
        <div className={styles.railFoot}>
          <span className={styles.workspaceAvatar} aria-hidden="true">
            {(snapshot.workspaceName || "P").charAt(0).toUpperCase()}
          </span>
          <span className={styles.workspaceName} title={snapshot.workspaceName}>
            {snapshot.workspaceName}
          </span>
          <button
            ref={settingsBtnRef}
            type="button"
            data-nav="settings"
            className={t("ui.iconbtn-v0", { v0: view === "settings" ? styles.settingsActive : "" })}
            aria-label={t("shell.settings")}
            title={t("shell.settings")}
            aria-current={view === "settings" ? "page" : undefined}
            onClick={() => {
              if (view !== "settings") returnViewRef.current = view;
              setView("settings");
              setRailOpen(false);
            }}
          >
            <Icon name="settings" size={18} />
          </button>
        </div>
      </aside>

      {railOpen ? (
        <button
          type="button"
          className={styles.railScrim}
          aria-label={t("shell.closeNav")}
          onClick={() => setRailOpen(false)}
        />
      ) : null}
      <button
        type="button"
        className={styles.mobileNavFloat}
        aria-label={t("shell.openNav")}
        title={t("shell.openNav")}
        onClick={() => setRailOpen(true)}
      >
        <Icon name="menu" size={18} />
      </button>

      <div className={styles.main}>
        {view !== "memory" && view !== "settings" && !isFactory ? (
          <h1 className="srOnly">{t("shell.appTitle")}</h1>
        ) : null}
        <SystemBanners />

        {isFactory ? (
          <FactoryPage />
        ) : view === "memory" ? (
          <MemoryPage />
        ) : view === "settings" ? (
          <SettingsPage
            onBack={() => {
              setView(returnViewRef.current || "global");
              requestAnimationFrame(() => settingsBtnRef.current?.focus());
            }}
          />
        ) : view === "global" && boards.length === 0 ? (
          <div className={styles.emptyWrap}>
            <div className={styles.emptyState}>
              <span className={styles.emptyIcon}>
                <Icon name="global" size={22} />
              </span>
              <h1 className={styles.emptyTitle}>{t("onboarding.emptyWorkspaceTitle")}</h1>
              <p className={styles.emptyBody}>{t("onboarding.emptyWorkspaceBody")}</p>
              <div className="formActions" style={{ justifyContent: "center" }}>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => setBoardDialogOpen(true)}
                >
                  {t("onboarding.primary")}
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => {
                    void loadExample().then(() => {
                      requestAnimationFrame(() =>
                        document.querySelector<HTMLElement>('[data-nav="global"]')?.focus(),
                      );
                    });
                  }}
                >
                  {t("onboarding.example")}
                </button>
              </div>
            </div>
          </div>
        ) : view === "global" || activeBoard || activePhase ? (
          <CanvasView />
        ) : (
          <div className={styles.emptyWrap}>
            <div className={styles.emptyState}>
              <h1 className={styles.emptyTitle}>{t("onboarding.emptyWorkspaceTitle")}</h1>
              <button type="button" className="btn primary" onClick={() => selectView("global")}>
                {t("shell.global")}
              </button>
            </div>
          </div>
        )}
      </div>

      <FirstBoardDialog open={boardDialogOpen} onOpenChange={setBoardDialogOpen} />
    </div>
  );
}
