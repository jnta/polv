import { useEffect } from "react";
import { useWorkspace } from "../store/workspace";
import { Icon } from "./Icon";

export function ToastRegion() {
  const toast = useWorkspace((s) => s.toast);
  const clearToast = useWorkspace((s) => s.clearToast);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => clearToast(), toast.duration);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  if (!toast) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      <span>{toast.message}</span>
      {toast.actionLabel ? (
        <button
          type="button"
          className="toastAction"
          onClick={() => {
            toast.onAction?.();
          }}
        >
          <Icon name="refresh" size={13} />
          {toast.actionLabel}
        </button>
      ) : null}
    </div>
  );
}
