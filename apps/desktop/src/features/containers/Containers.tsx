// biome-ignore-all lint/a11y/noNoninteractiveTabindex: scrollable Kanban and List regions are keyboard focusable
import { useMemo, useState } from "react";
import { Icon } from "../../components/Icon";
import { LinkPickerDialog } from "../../components/LinkPickerDialog";
import { TextPromptDialog } from "../../components/TextPromptDialog";
import { t } from "../../i18n/ptBR";
import {
  type KanbanColumn,
  type ListItem,
  NODE_ICON,
  NODE_LABEL,
  type PolvNode,
} from "../../lib/types";
import { useWorkspace } from "../../store/workspace";

type Lookup = Record<string, PolvNode | undefined>;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function moveColumnRefs(
  columns: KanbanColumn[],
  from: string,
  to: string,
  nodeId: string,
  label: string,
) {
  const next = clone(columns);
  const fromCol = next.find((c) => c.id === from);
  const toCol = next.find((c) => c.id === to);
  if (!fromCol || !toCol) return columns;
  fromCol.refs = (fromCol.refs ?? []).filter((id) => id !== nodeId);
  toCol.refs = toCol.refs ?? [];
  if (!toCol.refs.includes(nodeId)) toCol.refs.push(nodeId);
  useWorkspace.getState().showToast(t("ui.v0-movido-para-v1", { v0: label, v1: toCol.title }));
  return next;
}

export function KanbanContainer({
  node,
  lookup,
  onOpenNode,
}: {
  node: PolvNode;
  lookup: Lookup;
  onOpenNode: (id: string) => void;
}) {
  const updateNode = useWorkspace((s) => s.updateNode);
  const showToast = useWorkspace((s) => s.showToast);
  const columns = node.columns ?? [];
  const [prompt, setPrompt] = useState<{
    mode: "add" | "rename";
    colId?: string;
    initial?: string;
  } | null>(null);
  const [pickerCol, setPickerCol] = useState<string | null>(null);

  const usedIds = useMemo(() => new Set(columns.flatMap((c) => c.refs ?? [])), [columns]);
  const candidates = useMemo(
    () =>
      Object.values(lookup).filter(
        (n): n is PolvNode =>
          n !== undefined &&
          n.id !== node.id &&
          !["context", "kanban", "list"].includes(n.type) &&
          !usedIds.has(n.id),
      ),
    [lookup, node.id, usedIds],
  );

  async function persistColumns(next: KanbanColumn[]) {
    await updateNode(node.id, { columns: next }, true);
  }

  async function removeCard(col: KanbanColumn, nodeId: string, index: number) {
    const next = clone(columns);
    const target = next.find((c) => c.id === col.id);
    if (!target) return;
    target.refs = (target.refs ?? []).filter((id) => id !== nodeId);
    await persistColumns(next);
    const title = lookup[nodeId]?.title ?? t("node.addCard");
    showToast(t("ui.card-v0-removido-do-quadro-o-node-perman", { v0: title }), {
      actionLabel: t("ui.desfazer"),
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        const cur = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === node.id);
        if (!cur) return;
        const restored = clone(cur.columns ?? []);
        const c = restored.find((x) => x.id === col.id);
        if (c) {
          c.refs = c.refs ?? [];
          if (!c.refs.includes(nodeId)) c.refs.splice(Math.min(index, c.refs.length), 0, nodeId);
          await updateNode(node.id, { columns: restored }, true);
        }
        showToast(t("ui.acao-desfeita"));
      },
    });
  }

  async function removeColumn(col: KanbanColumn, index: number) {
    const next = columns.filter((c) => c.id !== col.id);
    await persistColumns(next);
    showToast(t("ui.coluna-v0-removida-os-nodes-continuam-no", { v0: col.title }), {
      actionLabel: t("ui.desfazer"),
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        const cur = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === node.id);
        if (!cur) return;
        const restored = clone(cur.columns ?? []);
        if (!restored.some((c) => c.id === col.id)) {
          restored.splice(Math.min(index, restored.length), 0, clone(col));
          await updateNode(node.id, { columns: restored }, true);
        }
        showToast(t("ui.acao-desfeita"));
      },
    });
  }

  async function addCard(colId: string, refId: string) {
    const next = clone(columns);
    const col = next.find((c) => c.id === colId);
    if (!col) return;
    col.refs = col.refs ?? [];
    if (!col.refs.includes(refId)) col.refs.push(refId);
    await persistColumns(next);
    const title = lookup[refId]?.title ?? t("ui.node");
    showToast(t("ui.v0-adicionado-como-card", { v0: title }));
  }

  async function moveCardKeyboard(nodeId: string, colId: string, direction: -1 | 1) {
    const idx = columns.findIndex((c) => c.id === colId);
    const nextIdx = idx + direction;
    if (idx < 0 || nextIdx < 0 || nextIdx >= columns.length) return;
    const target = columns[nextIdx];
    const next = moveColumnRefs(
      columns,
      colId,
      target.id,
      nodeId,
      lookup[nodeId]?.title ?? t("node.addCard"),
    );
    await persistColumns(next);
  }

  async function moveCardDrag(sourceColId: string, targetColId: string, nodeId: string) {
    if (sourceColId === targetColId) return;
    const target = columns.find((c) => c.id === targetColId);
    if (!target) return;
    const next = moveColumnRefs(
      columns,
      sourceColId,
      targetColId,
      nodeId,
      lookup[nodeId]?.title ?? t("node.addCard"),
    );
    if (next !== columns) await persistColumns(next);
  }

  async function handlePromptSubmit(value: string) {
    if (!prompt) return;
    if (prompt.mode === "add") {
      const next: KanbanColumn[] = [
        ...clone(columns),
        {
          id: `col-${Date.now().toString(36)}${Math.floor(Math.random() * 99)}`,
          title: value,
          refs: [],
        },
      ];
      await persistColumns(next);
      showToast(t("ui.coluna-adicionada"));
    } else if (prompt.mode === "rename" && prompt.colId) {
      const next = clone(columns);
      const col = next.find((c) => c.id === prompt.colId);
      if (col) col.title = value;
      await persistColumns(next);
      showToast(t("ui.nome-da-coluna-atualizado"));
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: wrapper only stops pointer propagation to the canvas
    // biome-ignore lint/a11y/useKeyWithClickEvents: wrapper has no action of its own
    <div
      className="polvContainerBody"
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest(t("ui.button-input-role-button"))) e.stopPropagation();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="polvContainerHead">
        <div className="polvNodeTitleRow">
          <span className="polvNodeKicker">
            <Icon name="kanban" size={12} />
            {t("nodeType.kanban")}
          </span>
          <span className="polvNodeSub">
            {columns.length} {columns.length === 1 ? "coluna" : "colunas"}
          </span>
        </div>
        <span className="polvNodeTags">
          {(node.tags ?? []).slice(0, 3).map((tag) => (
            <span className="tag" key={tag}>
              {tag}
            </span>
          ))}
        </span>
      </div>
      <div className="polvKanbanTitle">{node.title}</div>
      <fieldset className="polvKanbanCols" aria-label={t("ui.colunas-do-quadro")} tabIndex={0}>
        {columns.map((col, colIndex) => (
          <section
            className="polvKanbanCol"
            key={col.id}
            aria-label={t("ui.coluna-v0", { v0: col.title })}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("application/x-polv-card")) e.preventDefault();
            }}
            onDrop={(e) => {
              const raw = e.dataTransfer.getData("application/x-polv-card");
              const [sourceColId, refId] = raw.split("::");
              if (sourceColId && refId) {
                e.preventDefault();
                void moveCardDrag(sourceColId, col.id, refId);
              }
            }}
          >
            <div className="polvKanbanColHead">
              <button
                type="button"
                className="nodrag colTitleBtn"
                onClick={() => setPrompt({ mode: "rename", colId: col.id, initial: col.title })}
                title={t("ui.renomear-coluna-v0", { v0: col.title })}
              >
                {col.title}
              </button>
              <span className="colHeadRight">
                <span className="colCount">{col.refs?.length ?? 0}</span>
                <button
                  type="button"
                  className="nodrag kIconBtn"
                  aria-label={t("ui.remover-coluna-v0", { v0: col.title })}
                  onClick={() => void removeColumn(col, colIndex)}
                >
                  <Icon name="close" size={11} />
                </button>
              </span>
            </div>
            <fieldset
              className="polvKanbanCards"
              tabIndex={0}
              aria-label={t("ui.cards-da-coluna-v0", { v0: col.title })}
            >
              {(col.refs ?? []).map((refId, refIndex) => {
                const ref = lookup[refId];
                const impediment = ref?.type === "task" && ref.impediment;
                return (
                  <div className="polvKanbanCard" key={refId}>
                    <button
                      type="button"
                      className="polvKanbanCardOpen nodrag"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("application/x-polv-card", `${col.id}::${refId}`);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onClick={() => onOpenNode(refId)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowLeft") {
                          e.preventDefault();
                          void moveCardKeyboard(refId, col.id, -1);
                        } else if (e.key === "ArrowRight") {
                          e.preventDefault();
                          void moveCardKeyboard(refId, col.id, 1);
                        }
                      }}
                    >
                      <strong>{ref?.title ?? refId}</strong>
                      <span className="kCardMetaRow">
                        <span className="polvKanbanCardCheck" aria-hidden="true">
                          <Icon name="checkSquare" size={12} />
                        </span>
                        <small className="kCardType">
                          {ref ? NODE_LABEL[ref.type] : t("ui.node")}
                        </small>
                      </span>
                      {impediment ? (
                        <small className="kCardWarn">
                          <Icon name="alert" size={10} /> {t("task.blocked")}
                        </small>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      className="nodrag kIconBtn kCardRemove"
                      aria-label={t("ui.remover-v0-do-quadro", { v0: ref?.title ?? refId })}
                      onClick={(e) => {
                        e.stopPropagation();
                        void removeCard(col, refId, refIndex);
                      }}
                    >
                      <Icon name="close" size={11} />
                    </button>
                  </div>
                );
              })}
            </fieldset>
            <button
              type="button"
              className="polvContainerAdd nodrag"
              onClick={() => setPickerCol(col.id)}
            >
              {t("ui.card")}
            </button>
          </section>
        ))}
      </fieldset>
      <div className="polvKanbanFoot">
        <button
          type="button"
          className="polvContainerAdd nodrag"
          onClick={() => setPrompt({ mode: "add" })}
        >
          {t("ui.nova-coluna")}
        </button>
        <span className="polvMetaMono">{t("ui.arraste-cards-ou-use-para-mover")}</span>
      </div>

      <TextPromptDialog
        open={prompt !== null}
        onOpenChange={(open) => {
          if (!open) setPrompt(null);
        }}
        title={prompt?.mode === "rename" ? t("ui.renomear-coluna") : t("node.addColumn")}
        label={t("ui.nome-da-coluna")}
        initialValue={prompt?.initial ?? ""}
        submitLabel={prompt?.mode === "rename" ? t("ui.salvar-nome") : t("ui.adicionar-coluna")}
        onSubmit={handlePromptSubmit}
      />
      <LinkPickerDialog
        open={pickerCol !== null}
        onOpenChange={(open) => {
          if (!open) setPickerCol(null);
        }}
        title={t("ui.adicionar-card")}
        description={t("ui.escolha-um-node-do-workspace-para-referen")}
        candidates={candidates}
        onPick={async (id) => {
          if (pickerCol) await addCard(pickerCol, id);
          setPickerCol(null);
        }}
      />
    </div>
  );
}

export function ListContainer({
  node,
  lookup,
  onOpenNode,
}: {
  node: PolvNode;
  lookup: Lookup;
  onOpenNode: (id: string) => void;
}) {
  const updateNode = useWorkspace((s) => s.updateNode);
  const showToast = useWorkspace((s) => s.showToast);
  const items = node.items ?? [];
  const [newItem, setNewItem] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);

  const linkedIds = useMemo(
    () => new Set(items.map((i) => i.nodeId).filter((id): id is string => Boolean(id))),
    [items],
  );
  const candidates = useMemo(
    () =>
      Object.values(lookup).filter(
        (n): n is PolvNode =>
          n !== undefined &&
          n.id !== node.id &&
          !["context", "kanban", "list"].includes(n.type) &&
          !linkedIds.has(n.id),
      ),
    [lookup, node.id, linkedIds],
  );
  const done = items.filter((i) => i.checked).length;

  async function persistItems(next: ListItem[], bump = true) {
    await updateNode(node.id, { items: next }, bump);
  }

  async function toggleItem(index: number) {
    const next = clone(items);
    if (!next[index]) return;
    next[index].checked = !next[index].checked;
    await persistItems(next);
  }

  async function removeItem(item: ListItem, index: number) {
    const next = items.filter((_, i) => i !== index);
    await persistItems(next);
    const linked = Boolean(item.nodeId);
    showToast(
      linked ? t("ui.item-removido-da-lista-o-node-vinculado-") : t("ui.item-removido-da-lista"),
      {
        actionLabel: t("ui.desfazer"),
        duration: 7000,
        kind: "undo",
        onAction: async () => {
          const cur = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === node.id);
          if (!cur) return;
          const restored = clone(cur.items ?? []);
          if (!restored.some((i) => i.id === item.id)) {
            restored.splice(Math.min(index, restored.length), 0, clone(item));
            await updateNode(node.id, { items: restored }, true);
          }
          showToast(t("ui.acao-desfeita"));
        },
      },
    );
  }

  async function addFreeItem(e: React.FormEvent) {
    e.preventDefault();
    const text = newItem.trim();
    if (!text) return;
    const next: ListItem[] = [
      ...clone(items),
      {
        id: `li-${Date.now().toString(36)}${Math.floor(Math.random() * 99)}`,
        nodeId: null,
        text,
        checked: false,
      },
    ];
    await persistItems(next);
    setNewItem("");
    showToast(t("ui.item-adicionado-a-lista"));
  }

  async function linkNode(id: string) {
    const next: ListItem[] = [
      ...clone(items),
      {
        id: `li-${Date.now().toString(36)}${Math.floor(Math.random() * 99)}`,
        nodeId: id,
        text: "",
        checked: false,
      },
    ];
    await persistItems(next);
    showToast(t("ui.v0-vinculado-a-lista", { v0: lookup[id]?.title ?? "Node" }));
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: wrapper only stops pointer propagation to the canvas
    // biome-ignore lint/a11y/useKeyWithClickEvents: wrapper has no action of its own
    <div
      className="polvContainerBody"
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest(t("ui.button-input-role-button"))) e.stopPropagation();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="polvContainerHead">
        <div className="polvNodeTitleRow">
          <span className="polvNodeKicker">
            <Icon name="listCheck" size={12} />
            {t("nodeType.list")}
          </span>
          <span className="polvNodeSub">
            {done} {t("ui.de.089153")} {items.length} {t("ui.itens")}
          </span>
        </div>
        <span className="polvNodeTags">
          {(node.tags ?? []).slice(0, 3).map((tag) => (
            <span className="tag" key={tag}>
              {tag}
            </span>
          ))}
        </span>
      </div>
      <div className="polvKanbanTitle">{node.title}</div>
      <div className="polvListProgress">
        <div className="polvListProgressBar" aria-hidden="true">
          <span
            style={{ width: `${items.length ? Math.round((done / items.length) * 100) : 0}%` }}
          />
        </div>
        <small>{t("ui.progresso", { v0: done, v1: items.length })}</small>
      </div>
      <ul
        className="polvListRows"
        tabIndex={0}
        aria-label={t("ui.itens-da-lista-v0", { v0: node.title })}
      >
        {items.map((item, index) => {
          const linked = item.nodeId ? lookup[item.nodeId] : null;
          return (
            <li className="polvListRow" key={item.id}>
              {/* biome-ignore lint/a11y/useSemanticElements: custom checkbox preserves design-system styling */}
              <button
                type="button"
                role="checkbox"
                aria-checked={item.checked}
                aria-label={t("ui.marcar-item-v0", { v0: item.text || linked?.title || "item" })}
                className={t("ui.polvcheckbox-nodrag-v0", { v0: item.checked ? "checked" : "" })}
                onClick={() => void toggleItem(index)}
              >
                {item.checked ? <Icon name="check" size={10} /> : null}
              </button>
              {linked ? (
                <span className="polvListIcon" aria-hidden="true">
                  <Icon name={NODE_ICON[linked.type]} size={13} />
                </span>
              ) : null}
              <span className={`polvListRowMain ${item.checked ? "checked" : ""}`}>
                {linked ? (
                  <button
                    type="button"
                    className="polvListRowText listLinkBtn nodrag"
                    onClick={() => onOpenNode(linked.id)}
                  >
                    <strong>{linked.title}</strong>
                  </button>
                ) : (
                  <strong className="polvListRowText">{item.text}</strong>
                )}
                {linked ? <small className="polvListType">{NODE_LABEL[linked.type]}</small> : null}
              </span>
              <button
                type="button"
                className="nodrag kIconBtn"
                aria-label={t("ui.remover-v0-da-lista", {
                  v0: item.text || linked?.title || "item",
                })}
                onClick={() => void removeItem(item, index)}
              >
                <Icon name="close" size={11} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="polvListFoot">
        <form className="nodrag listAddForm" onSubmit={(e) => void addFreeItem(e)}>
          <label className="srOnly" htmlFor={`list-new-${node.id}`}>
            {t("ui.novo-item")}
          </label>
          <div className="listAddRow">
            <input
              id={`list-new-${node.id}`}
              className="input nodrag"
              placeholder={t("node.newItemPlaceholder")}
              aria-label={t("ui.adicionar-item-a-lista")}
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              maxLength={120}
            />
            <button type="submit" className="btn secondary sm nodrag">
              + {t("ui.item")}
            </button>
          </div>
        </form>
        <button type="button" className="polvLinkBtn nodrag" onClick={() => setPickerOpen(true)}>
          <Icon name="link" size={12} /> {t("node.linkNode")}
        </button>
      </div>
      <LinkPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        title={t("ui.vincular-node-a-lista")}
        description={t("ui.o-item-guarda-um-link-para-um-node-exis")}
        candidates={candidates}
        onPick={async (id) => {
          await linkNode(id);
          setPickerOpen(false);
        }}
      />
    </div>
  );
}
