import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { ToastRegion } from "./components/ToastRegion";
import { FactoryRoom } from "./features/factory/FactoryRoom";
import { FocusDialog } from "./features/focus/FocusDialog";
import { Onboarding } from "./features/onboarding/Onboarding";
import { TaskRoom } from "./features/room/TaskRoom";
import { SearchPalette } from "./features/search/SearchPalette";
import { NewSessionWizard } from "./features/session/NewSessionWizard";
import { Shell } from "./features/shell/Shell";
import { t } from "./i18n/ptBR";
import { useWorkspace } from "./store/workspace";

export default function App() {
  const snapshot = useWorkspace((s) => s.snapshot);
  const loading = useWorkspace((s) => s.loading);
  const loadError = useWorkspace((s) => s.loadError);
  const load = useWorkspace((s) => s.load);
  const setOffline = useWorkspace((s) => s.setOffline);
  const setLocalError = useWorkspace((s) => s.setLocalError);
  const offline = useWorkspace((s) => s.offline);
  const sessionReconcile = useWorkspace((s) => s.sessionReconcile);
  const pollFactory = useWorkspace((s) => s.pollFactory);
  const loadFactoryRegistry = useWorkspace((s) => s.loadFactoryRegistry);
  const hasRegisteredFactories = useWorkspace((s) => Object.keys(s.factoryRegistry).length > 0);
  const hasFactoryNodes = Boolean(snapshot?.nodes.some((node) => node.type === "factory"));
  const view = useWorkspace((s) => s.view);
  const [documentVisible, setDocumentVisible] = useState(() =>
    typeof document === "undefined" ? true : document.visibilityState !== "hidden",
  );
  const [windowFocused, setWindowFocused] = useState(true);
  const pageActive = documentVisible && windowFocused;
  const isFactoryView = view === "factory" || view.startsWith("factory:");
  const hasActiveFactoryWork = useWorkspace(
    (s) =>
      s.factoryRuns.some((run) => run.run.status === "queued" || run.run.status === "running") ||
      s.factoryPendingGates.length > 0,
  );
  const retryRef = useRef<HTMLButtonElement>(null);
  const reconcileBusy = useRef(false);
  const hasTypingSession = Boolean(
    snapshot?.nodes.some((node) => node.type === "session" && node.typing),
  );
  const onboarded = Boolean(snapshot?.onboarded);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => setDocumentVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVisibility);
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      void import("@tauri-apps/api/window")
        .then(async ({ getCurrentWindow }) => {
          if (cancelled) return;
          const off = await getCurrentWindow().onFocusChanged(({ payload }) => {
            setWindowFocused(payload);
          });
          if (cancelled) off();
          else unlisten = off;
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const state = useWorkspace.getState();
      if (!state.snapshot?.onboarded) return;
      const target = event.target as HTMLElement | null;
      const typing = Boolean(
        target &&
          (target.closest(t("ui.input-textarea-select-contenteditable-tr")) ||
            target.getAttribute("role") === "textbox"),
      );
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        state.openSearch();
        return;
      }
      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !typing &&
        !document.querySelector('[role="dialog"]')
      ) {
        event.preventDefault();
        state.openSearch();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) setOffline(true);
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    const onSaveError = () => setLocalError(t("ui.falha-ao-salvar"));
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    window.addEventListener("polv:save-error", onSaveError);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("polv:save-error", onSaveError);
    };
  }, [setOffline, setLocalError]);

  useEffect(() => {
    let lastRefreshAt = 0;
    const refreshFromDisk = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const state = useWorkspace.getState();
      if (!state.snapshot?.onboarded || state.loading) return;
      const now = Date.now();
      if (now - lastRefreshAt < 1000) return;
      lastRefreshAt = now;
      void state.refresh();
    };
    const onFocus = () => refreshFromDisk();
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshFromDisk();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!onboarded || offline || !pageActive) return;
    let cancelled = false;
    const reconcile = async () => {
      if (cancelled || reconcileBusy.current) return;
      reconcileBusy.current = true;
      try {
        await sessionReconcile();
      } catch {
        // sem serviço local: a próxima leitura/reconexão reconcilia de novo
      } finally {
        reconcileBusy.current = false;
      }
    };
    void reconcile();
    if (!hasTypingSession) {
      return () => {
        cancelled = true;
      };
    }
    const first = window.setTimeout(() => void reconcile(), 140);
    const timer = window.setInterval(() => void reconcile(), 650);
    return () => {
      cancelled = true;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [onboarded, offline, hasTypingSession, sessionReconcile, pageActive]);

  useEffect(() => {
    if (!onboarded || !pageActive) return;
    void loadFactoryRegistry();
    const timer = window.setInterval(() => void loadFactoryRegistry(), 30_000);
    return () => window.clearInterval(timer);
  }, [onboarded, loadFactoryRegistry, pageActive]);

  useEffect(() => {
    if (!onboarded || offline || !pageActive || (!hasFactoryNodes && !hasRegisteredFactories)) {
      return;
    }
    let cancelled = false;
    let busy = false;
    const tick = async () => {
      if (cancelled || busy) return;
      busy = true;
      try {
        await pollFactory();
      } finally {
        busy = false;
      }
    };
    void tick();
    const pollMs = hasActiveFactoryWork ? 1500 : isFactoryView ? 5000 : 15_000;
    const timer = window.setInterval(() => void tick(), pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    onboarded,
    offline,
    hasFactoryNodes,
    hasRegisteredFactories,
    hasActiveFactoryWork,
    isFactoryView,
    pollFactory,
    pageActive,
  ]);

  useEffect(() => {
    if (loadError && !snapshot) retryRef.current?.focus();
  }, [loadError, snapshot]);

  if (loading && !snapshot) {
    return (
      <main className="skeletonWrap" aria-busy="true">
        <div className="skeletonRail" aria-hidden="true">
          <div className="skeletonBlock" style={{ width: 104, height: 28, marginBottom: 18 }} />
          <div className="skeletonBlock" style={{ width: "100%", height: 36 }} />
          <div className="skeletonBlock" style={{ width: "86%", height: 36 }} />
          <div className="skeletonBlock" style={{ width: "92%", height: 36 }} />
          <div className="skeletonBlock" style={{ width: 72, height: 14, marginTop: 24 }} />
          <div className="skeletonBlock" style={{ width: "100%", height: 32 }} />
          <div className="skeletonBlock" style={{ width: "100%", height: 32 }} />
        </div>
        <div className="skeletonMain">
          <p className="skeletonStatus">{t("system.loading")}</p>
          <div className="skeletonBlock" style={{ width: "100%", height: 42 }} />
          <div className="skeletonBlock" style={{ width: "100%", flex: 1, minHeight: 360 }} />
        </div>
      </main>
    );
  }
  if (loadError && !snapshot) {
    return (
      <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24 }}>
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="loadErrorTitle"
          aria-describedby="loadErrorDesc"
          style={{
            textAlign: "center",
            display: "grid",
            gap: 12,
            maxWidth: "28rem",
            width: "100%",
            padding: 20,
            border: "1px solid var(--lq-border)",
            borderRadius: "var(--lq-radius-16)",
            background: "var(--lq-surface)",
          }}
        >
          <p id="loadErrorTitle" style={{ fontWeight: 600 }}>
            {t("error.save")}
          </p>
          <p
            id="loadErrorDesc"
            role="alert"
            style={{ color: "var(--lq-text-muted)", fontSize: 13, overflowWrap: "anywhere" }}
          >
            {loadError}
          </p>
          <button ref={retryRef} type="button" className="btn primary" onClick={() => void load()}>
            {t("common.retry")}
          </button>
        </div>
      </main>
    );
  }
  if (!snapshot) return null;

  return (
    <>
      {snapshot.onboarded ? <Shell /> : <Onboarding />}
      <FocusDialog />
      <TaskRoom />
      <FactoryRoom />
      <SearchPalette />
      <NewSessionWizard />
      <ConfirmDialog />
      <ToastRegion />
    </>
  );
}
