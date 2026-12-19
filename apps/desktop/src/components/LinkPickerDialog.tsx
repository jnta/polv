import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useState } from "react";
import { t } from "../i18n/ptBR";
import { NODE_ICON, NODE_LABEL, type PolvNode } from "../lib/types";
import { Icon } from "./Icon";

export function LinkPickerDialog({
  open,
  onOpenChange,
  title,
  description,
  candidates,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  candidates: PolvNode[];
  onPick: (id: string) => void | Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setQuery("");
  }, [open]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter((n) => n.title.toLowerCase().includes(q));
  }, [candidates, query]);

  async function pick(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      await onPick(id);
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className="dialogContent"
          style={{ width: "min(36rem, 94vw)" }}
          aria-labelledby="linkPickerTitle"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const input = document.querySelector<HTMLInputElement>("#linkPickerSearch");
            input?.focus();
          }}
        >
          <div className="dialogHead">
            <div>
              <Dialog.Title id="linkPickerTitle" asChild>
                <h2>{title}</h2>
              </Dialog.Title>
              <Dialog.Description>{description}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="iconBtn" aria-label={t("common.close")}>
                <Icon name="close" size={18} />
              </button>
            </Dialog.Close>
          </div>
          <div className="field" style={{ marginBottom: 10 }}>
            <input
              id="linkPickerSearch"
              className="input"
              type="search"
              placeholder={t("ui.buscar-node")}
              aria-label={t("ui.buscar-node-para-vincular")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              maxHeight: 320,
              overflow: "auto",
            }}
          >
            {filtered.length === 0 ? (
              <p className="fieldHint" style={{ padding: 12 }}>
                {t("ui.todos-os-nodes-disponiveis-ja-estao-vinc")}
              </p>
            ) : (
              filtered.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className="resultItem"
                  disabled={busy}
                  onClick={() => void pick(n.id)}
                >
                  <span className="resultIcon">
                    <Icon name={NODE_ICON[n.type]} size={15} />
                  </span>
                  <span
                    style={{ display: "flex", flexDirection: "column", gap: 2, textAlign: "left" }}
                  >
                    <strong style={{ fontSize: 13 }}>{n.title}</strong>
                    <small style={{ fontSize: 11, color: "var(--lq-text-muted)" }}>
                      {NODE_LABEL[n.type]}
                    </small>
                  </span>
                </button>
              ))
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
