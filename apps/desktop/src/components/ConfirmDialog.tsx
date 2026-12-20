import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef } from "react";
import { t } from "../i18n/ptBR";
import { useWorkspace } from "../store/workspace";
import { Icon } from "./Icon";

export function ConfirmDialog() {
  const confirm = useWorkspace((s) => s.confirm);
  const closeConfirm = useWorkspace((s) => s.closeConfirm);
  const showToast = useWorkspace((s) => s.showToast);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (confirm) {
      if (confirm.opener) openerRef.current = confirm.opener;
      return;
    }
    const opener = openerRef.current;
    openerRef.current = null;
    if (!opener) return;
    requestAnimationFrame(() => {
      if (opener.isConnected) {
        opener.focus();
        return;
      }
      const fallback =
        document.getElementById("stage") ?? document.querySelector<HTMLElement>("main");
      fallback?.focus();
    });
  }, [confirm]);

  if (!confirm) return null;

  async function handleConfirm() {
    const action = confirm?.onConfirm;
    closeConfirm();
    if (!action) return;
    try {
      await action();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("error.generic"));
    }
  }

  return (
    <Dialog.Root
      open={Boolean(confirm)}
      onOpenChange={(open) => (!open ? closeConfirm() : undefined)}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className="dialogContent"
          style={{ width: "min(30rem, 94vw)" }}
          aria-labelledby="confirmTitle"
          aria-describedby="confirmDesc"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <div className="dialogHead">
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 32,
                  height: 32,
                  borderRadius: 6,
                  border: "1.5px solid var(--lq-danger-text)",
                  background: "var(--lq-surface)",
                  color: "var(--lq-danger-text)",
                  flex: "none",
                }}
                aria-hidden="true"
              >
                <Icon name="alert" size={17} />
              </span>
              <div>
                <Dialog.Title id="confirmTitle" asChild>
                  <h2>{confirm.title}</h2>
                </Dialog.Title>
                <Dialog.Description id="confirmDesc" style={{ marginTop: 6 }}>
                  {confirm.desc}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="iconBtn" aria-label={t("common.close")}>
                <Icon name="close" size={18} />
              </button>
            </Dialog.Close>
          </div>
          {confirm.detail ? (
            <p
              style={{
                marginTop: 12,
                padding: "8px 10px",
                borderRadius: 8,
                background: "var(--lq-danger-bg)",
                color: "var(--lq-danger-text)",
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Icon name="alert" size={14} />
              {confirm.detail}
            </p>
          ) : null}
          <div className="formActions">
            <button
              ref={cancelRef}
              type="button"
              className="btn secondary"
              onClick={() => closeConfirm()}
            >
              {confirm.cancelLabel}
            </button>
            <button type="button" className="btn danger" onClick={() => void handleConfirm()}>
              {confirm.confirmLabel}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
