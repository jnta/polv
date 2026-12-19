import * as Dialog from "@radix-ui/react-dialog";
import * as Select from "@radix-ui/react-select";
import { useRef, useState } from "react";
import { t } from "../i18n/ptBR";
import { NODE_LABEL, type PolvNode, REL_LABEL, type RelationType } from "../lib/types";
import { useWorkspace } from "../store/workspace";
import { Icon } from "./Icon";
import styles from "./RelationDialog.module.css";

const RELATIONS: RelationType[] = [
  "context",
  "reference",
  "depends",
  "produces",
  "evaluates",
  "related",
];

function NodeSelect({
  value,
  onChange,
  nodes,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  nodes: PolvNode[];
  label: string;
}) {
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger className={styles.selectTrigger} aria-label={label}>
        <Select.Value placeholder={t("ui.selecione-um-node")} />
        <Icon name="chevronDown" size={14} />
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className={styles.selectContent} position="popper" sideOffset={6}>
          <Select.Viewport>
            {nodes.map((n) => (
              <Select.Item key={n.id} value={n.id} className={styles.selectItem}>
                <Select.ItemText>
                  {n.title} · {NODE_LABEL[n.type]}
                </Select.ItemText>
                <Select.ItemIndicator>
                  <Icon name="check" size={13} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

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
              <NodeSelect
                value={from}
                onChange={setFrom}
                nodes={nodes}
                label={t("ui.node-de-origem")}
              />
            </div>
            <div className="field">
              <span>{t("ui.para")}</span>
              <NodeSelect
                value={to}
                onChange={setTo}
                nodes={nodes}
                label={t("ui.node-de-destino")}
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
            <Select.Root value={relation} onValueChange={(v) => setRelation(v as RelationType)}>
              <Select.Trigger className={styles.selectTrigger} aria-label={t("ui.tipo-de-relacao")}>
                <Select.Value />
                <Icon name="chevronDown" size={14} />
              </Select.Trigger>
              <Select.Portal>
                <Select.Content className={styles.selectContent} position="popper" sideOffset={6}>
                  <Select.Viewport>
                    {RELATIONS.map((rel) => (
                      <Select.Item key={rel} value={rel} className={styles.selectItem}>
                        <Select.ItemText>{REL_LABEL[rel]}</Select.ItemText>
                        <Select.ItemIndicator>
                          <Icon name="check" size={13} />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.Viewport>
                </Select.Content>
              </Select.Portal>
            </Select.Root>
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
