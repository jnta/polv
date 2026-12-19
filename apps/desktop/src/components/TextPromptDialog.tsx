import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/ptBR";
import { Icon } from "./Icon";

export function TextPromptDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  initialValue = "",
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  label: string;
  initialValue?: string;
  submitLabel?: string;
  onSubmit: (value: string) => void | Promise<void>;
}) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setError("");
    }
  }, [open, initialValue]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = value.trim();
    if (!clean) {
      setError(t("ui.informe-um-nome-para-continuar"));
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await onSubmit(clean);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("error.generic"));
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
          style={{ width: "min(30rem, 94vw)" }}
          aria-labelledby="textPromptTitle"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
            inputRef.current?.select();
          }}
        >
          <div className="dialogHead">
            <div>
              <Dialog.Title id="textPromptTitle" asChild>
                <h2>{title}</h2>
              </Dialog.Title>
              {description ? <Dialog.Description>{description}</Dialog.Description> : null}
            </div>
            <Dialog.Close asChild>
              <button type="button" className="iconBtn" aria-label={t("common.close")}>
                <Icon name="close" size={18} />
              </button>
            </Dialog.Close>
          </div>
          <form onSubmit={(e) => void submit(e)} noValidate>
            <label className="field">
              {label}
              <input
                ref={inputRef}
                value={value}
                maxLength={120}
                autoComplete="off"
                aria-invalid={Boolean(error)}
                onChange={(e) => {
                  setValue(e.target.value);
                  if (error) setError("");
                }}
              />
            </label>
            {error ? (
              <p className="fieldError" role="alert" style={{ marginTop: 8 }}>
                <Icon name="alert" size={14} />
                {error}
              </p>
            ) : null}
            <div className="formActions">
              <Dialog.Close asChild>
                <button type="button" className="btn secondary">
                  {t("common.cancel")}
                </button>
              </Dialog.Close>
              <button type="submit" className="btn primary" disabled={busy}>
                {submitLabel ?? t("common.save")}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
