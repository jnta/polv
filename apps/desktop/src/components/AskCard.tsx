import { useState } from "react";
import { t } from "../i18n/ptBR";
import type { FormField, PendingAsk } from "../lib/types";
import { useWorkspace } from "../store/workspace";
import styles from "./AskCard.module.css";
import { Icon } from "./Icon";
import { Select } from "./Select";

function initialValues(fields: FormField[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.default !== undefined) {
      out[field.key] = field.default;
    } else if (field.type === "boolean") {
      out[field.key] = false;
    } else if (field.type === "multiselect") {
      out[field.key] = [];
    }
  }
  return out;
}

export function AskCard({ sessionId, ask }: { sessionId: string; ask: PendingAsk }) {
  const permissionReply = useWorkspace((s) => s.sessionPermissionReply);
  const formReply = useWorkspace((s) => s.sessionFormReply);
  const showToast = useWorkspace((s) => s.showToast);
  const fields = ask.fields ?? [];
  const [values, setValues] = useState<Record<string, unknown>>(() => initialValues(fields));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "once" | "reject") {
    setBusy(true);
    setError(null);
    try {
      await permissionReply(sessionId, ask.id, decision);
      const latest = useWorkspace.getState().snapshot?.nodes.find((node) => node.id === sessionId);
      if (latest?.expiredAsk === ask.id) {
        showToast(t("ui.pedido-expirado-o-cartao-foi-removido"));
      } else {
        showToast(
          decision === "once" ? t("ui.permissao-concedida-uma-vez") : t("ui.pedido-recusado"),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ui.nao-foi-possivel-responder-ao-pedido"));
    } finally {
      setBusy(false);
    }
  }

  async function submitForm(event: React.FormEvent) {
    event.preventDefault();
    const missing = fields.find((field) => {
      if (!field.required) return false;
      const value = values[field.key];
      if (field.type === "boolean") return value !== true;
      if (field.type === "multiselect") return !Array.isArray(value) || value.length === 0;
      return value === undefined || String(value).trim() === "";
    });
    if (missing) {
      setError(t("ui.preencha-o-campo-v0", { v0: missing.title || missing.key }));
      return;
    }
    const answer: Record<string, unknown> = {};
    for (const field of fields) {
      const raw = values[field.key];
      if (
        raw === undefined ||
        raw === "" ||
        (Array.isArray(raw) && raw.length === 0 && !field.required)
      ) {
        if (!field.required) continue;
      }
      if (field.type === "number" || field.type === "integer") {
        const num = Number(raw);
        if (Number.isNaN(num)) {
          setError(t("ui.informe-um-numero-valido-em-v0", { v0: field.title || field.key }));
          return;
        }
        answer[field.key] = field.type === "integer" ? Math.trunc(num) : num;
      } else if (field.type === "boolean") {
        answer[field.key] = Boolean(raw);
      } else if (field.type === "multiselect") {
        answer[field.key] = Array.isArray(raw) ? raw : [];
      } else {
        answer[field.key] = String(raw ?? "");
      }
    }
    setBusy(true);
    setError(null);
    try {
      await formReply(sessionId, ask.id, answer);
      const latest = useWorkspace.getState().snapshot?.nodes.find((node) => node.id === sessionId);
      if (latest?.expiredAsk === ask.id) {
        showToast(t("ui.formulario-expirado-o-cartao-foi-removid"));
      } else {
        showToast(t("ui.resposta-enviada-ao-agente"));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("ui.nao-foi-possivel-responder-ao-formulario"),
      );
    } finally {
      setBusy(false);
    }
  }

  function updateField(field: FormField, value: unknown) {
    setValues((prev) => ({ ...prev, [field.key]: value }));
    if (error) setError(null);
  }

  if (ask.kind === "permission") {
    return (
      <section
        className={styles.card}
        aria-label={t("ui.pedido-de-permissao-v0", { v0: ask.action ?? "ação" })}
      >
        <div className={styles.head}>
          <span className={styles.badge}>
            <Icon name="shield" size={12} /> {t("task.needs")}
          </span>
          <span className={styles.pending} role="status">
            {t("ui.aguardando-sua-resposta")}
          </span>
        </div>
        <div className={styles.title}>
          {t("ui.permissao-solicitada")} {ask.action || t("ui.acao")}
        </div>
        <div className={styles.details}>
          {ask.resources?.length ? (
            <div className={styles.row}>
              <strong>{t("ui.recursos")}</strong>
              <span className={styles.resources}>
                {ask.resources.map((resource) => (
                  <span className={styles.resource} key={resource}>
                    {resource}
                  </span>
                ))}
              </span>
            </div>
          ) : null}
          {ask.message ? (
            <div className={styles.row}>
              <strong>{t("ui.descricao")}</strong>
              <span>{ask.message}</span>
            </div>
          ) : null}
        </div>
        {error ? (
          <p className={styles.error} role="alert">
            <Icon name="alert" size={13} />
            {error}
          </p>
        ) : null}
        <div className={styles.actions}>
          <button
            type="button"
            className="btn secondary sm"
            disabled={busy}
            onClick={() => void decide("reject")}
          >
            <Icon name="close" size={13} /> {t("ui.recusar")}
          </button>
          <button
            type="button"
            className="btn primary sm"
            disabled={busy}
            onClick={() => void decide("once")}
          >
            <Icon name="check" size={13} /> {t("ui.permitir-uma-vez")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <form
      className={styles.card}
      aria-label={t("ui.formulario-v0", { v0: ask.title || "Agente" })}
      onSubmit={(e) => void submitForm(e)}
      noValidate
    >
      <div className={styles.head}>
        <span className={styles.badge}>
          <Icon name="chat" size={12} /> {t("task.needs")}
        </span>
        <span className={styles.pending} role="status">
          {t("ui.aguardando-sua-resposta")}
        </span>
      </div>
      <div className={styles.title}>{ask.title || t("ui.formulario-do-agente")}</div>
      <div className={styles.fields}>
        {fields.map((field) => {
          const label = field.title || field.key;
          const id = `${sessionId}-${ask.id}-${field.key}`;
          if (field.type === "boolean") {
            return (
              <label className={styles.fieldCheck} key={field.key} htmlFor={id}>
                <input
                  id={id}
                  type="checkbox"
                  checked={Boolean(values[field.key])}
                  onChange={(event) => updateField(field, event.target.checked)}
                />
                <span>{label}</span>
                {field.description ? (
                  <span className={styles.hint}>{field.description}</span>
                ) : null}
              </label>
            );
          }
          if (field.type === "multiselect") {
            const selected = Array.isArray(values[field.key])
              ? (values[field.key] as string[])
              : [];
            return (
              <fieldset className={styles.field} key={field.key}>
                <legend>{label}</legend>
                {field.description ? (
                  <span className={styles.hint}>{field.description}</span>
                ) : null}
                <div className={styles.options}>
                  {(field.options ?? []).map((option) => (
                    <label className={styles.optionCheck} key={option.value}>
                      <input
                        type="checkbox"
                        checked={selected.includes(option.value)}
                        onChange={(event) => {
                          const next = event.target.checked
                            ? [...selected, option.value]
                            : selected.filter((v) => v !== option.value);
                          updateField(field, next);
                        }}
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          }
          if (field.options?.length) {
            return (
              <label className={styles.field} key={field.key} htmlFor={id}>
                <span>{label}</span>
                <Select
                  id={id}
                  label={label}
                  value={String(values[field.key] ?? "")}
                  onChange={(value) => updateField(field, value)}
                  options={[
                    { value: "", label: t("ui.selecione") },
                    ...field.options.map((option) => ({
                      value: option.value,
                      label: option.label,
                    })),
                  ]}
                />
                {field.description ? (
                  <span className={styles.hint}>{field.description}</span>
                ) : null}
              </label>
            );
          }
          const inputType =
            field.type === "number" || field.type === "integer"
              ? "number"
              : field.type === "external"
                ? "url"
                : "text";
          return (
            <label className={styles.field} key={field.key} htmlFor={id}>
              <span>{label}</span>
              <input
                id={id}
                type={inputType}
                value={String(values[field.key] ?? "")}
                required={field.required}
                onChange={(event) => updateField(field, event.target.value)}
              />
              {field.description ? <span className={styles.hint}>{field.description}</span> : null}
            </label>
          );
        })}
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          <Icon name="alert" size={13} />
          {error}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="submit" className="btn primary sm" disabled={busy}>
          <Icon name="check" size={13} />
          {busy ? t("ui.enviando") : t("ui.responder")}
        </button>
      </div>
    </form>
  );
}
