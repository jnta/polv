import { useEffect } from "react";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { ToastRegion } from "./components/ToastRegion";
import { FocusDialog } from "./features/focus/FocusDialog";
import { Onboarding } from "./features/onboarding/Onboarding";
import { Shell } from "./features/shell/Shell";
import { t } from "./i18n/ptBR";
import { useWorkspace } from "./store/workspace";

export default function App() {
  const snapshot = useWorkspace((s) => s.snapshot);
  const loading = useWorkspace((s) => s.loading);
  const loadError = useWorkspace((s) => s.loadError);
  const load = useWorkspace((s) => s.load);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !snapshot) {
    return (
      <main
        aria-busy="true"
        style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24 }}
      >
        <p style={{ color: "var(--lq-text-muted)", fontSize: 14 }}>{t("common.loading")}</p>
      </main>
    );
  }
  if (loadError && !snapshot) {
    return (
      <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24 }}>
        <div role="alert" style={{ textAlign: "center", display: "grid", gap: 12 }}>
          <p>{t("error.save")}</p>
          <p style={{ color: "var(--lq-text-muted)", fontSize: 13 }}>{loadError}</p>
          <button type="button" className="btn primary" onClick={() => void load()}>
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
      <ConfirmDialog />
      <ToastRegion />
    </>
  );
}
