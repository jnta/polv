import * as Dialog from "@radix-ui/react-dialog";
import { useRef, useState } from "react";
import { t } from "../i18n/ptBR";
import { NODE_LABEL, type PolvNode, REL_LABEL, type RelationType } from "../lib/types";
import { useWorkspace } from "../store/workspace";
import { Icon } from "./Icon";
import styles from "./RelationDialog.module.css";
import { Select } from "./Select";

const RELATIONS: RelationType[] = [
  "context",
  "reference",
  "depends",
  "produces",
  "evaluates",
  "related",
];

export function RelationDialog({
  open,
  onOpenChange,
  nodes,
  initialFrom,
  initialTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodes: PolvNode[];
  initialFrom?: string | null;
  initialTo?: string | null;
}) {
  const createEdge = useWorkspace((s) => s.createEdge);
  const showToast = useWorkspace((s) => s.showToast);
  const [from, setFrom] = useState(initialFrom ?? nodes[0]?.id ?? "");
  const [to, setTo] = useState(
    initialTo ?? nodes.find((n) => n.id !== (initialFrom ?? ""))?.id ?? nodes[1]?.id ?? "",
  );
  const [relation, setRelation] = useState<RelationType>("context");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const firstRef = useRef<HTMLButtonElement>(null);

  async function submit() {
    setError("");
    if (!from || !to || from === to) {
      setError(t("ui.escolha-dois-nodes-diferentes-para-relac"));
      return;
    }
    setBusy(true);
    try {
      await createEdge({ from, to, kind: relation });
      showToast(t("toast.relationCreated"));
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
          aria-labelledby="relationTitle"
          style={{ width: "min(34rem, 94vw)" }}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            firstRef.current?.focus();
          }}
        >
          <div className="dialogHead">
            <div>
              <Dialog.Title id="relationTitle" asChild>
                <h2>{t("ui.relacionar-nodes")}</h2>
              </Dialog.Title>
              <Dialog.Description>
                {t("ui.a-relacao-tem-tipo-e-direcao-a-frase-com")}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="iconBtn" aria-label={t("common.close")}>
                <Icon name="close" size={18} />
              </button>
            </Dialog.Close>
          </div>
          <div className={styles.row}>
            <div className="field">
              <span>{t("ui.de")}</span>
              <Select
                value={from}
                onChange={setFrom}
                label={t("ui.node-de-origem")}
                placeholder={t("ui.selecione-um-node")}
                options={nodes.map((node) => ({
                  value: node.id,
                  label: `${node.title} · ${NODE_LABEL[node.type]}`,
                }))}
              />
            </div>
            <div className="field">
              <span>{t("ui.para")}</span>
              <Select
                value={to}
                onChange={setTo}
                label={t("ui.node-de-destino")}
                placeholder={t("ui.selecione-um-node")}
                options={nodes.map((node) => ({
                  value: node.id,
                  label: `${node.title} · ${NODE_LABEL[node.type]}`,
                }))}
              />
            </div>
          </div>
          <div className={styles.swapRow}>
            <button
              ref={firstRef}
              type="button"
              className="btn ghost sm"
              onClick={() => {
                setFrom(to);
                setTo(from);
              }}
            >
              <Icon name="refresh" size={13} /> {t("ui.trocar-direcao")}
            </button>
          </div>
          <div className="field">
            <span>{t("ui.relacao")}</span>
            <Select
              value={relation}
              onChange={(value) => setRelation(value as RelationType)}
              label={t("ui.tipo-de-relacao")}
              options={RELATIONS.map((rel) => ({ value: rel, label: REL_LABEL[rel] }))}
            />
          </div>
          {error ? (
            <p className="fieldError" role="alert" style={{ marginTop: 10 }}>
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
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => void submit()}
            >
              <Icon name="link" size={15} /> {t("ui.criar-relacao")}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
