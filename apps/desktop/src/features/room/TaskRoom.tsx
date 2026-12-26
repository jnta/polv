// biome-ignore-all lint/a11y/noNoninteractiveTabindex: scrollable reading and conversation regions must be keyboard focusable
import * as Dialog from "@radix-ui/react-dialog";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AskCard } from "../../components/AskCard";
import { BoardBadge } from "../../components/BoardBadge";
import { type FormErrorItem, FormErrorSummary } from "../../components/FormErrorSummary";
import { Icon } from "../../components/Icon";
import { TagsEditor } from "../../components/TagsEditor";
import { t } from "../../i18n/ptBR";
import {
  type Criterion,
  NODE_ICON,
  NODE_LABEL,
  type PolvNode,
  TASK_STATE_LABEL,
  type WorkspaceSnapshot,
} from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import { docFirstParagraph, parseDocSections } from "./docBody";
import styles from "./TaskRoom.module.css";

function taskHome(task: PolvNode): { board: string; phase: string | null } {
  if (task.board === "phase" && task.phase) {
    return { board: "phase", phase: task.phase };
  }
  return { board: task.board, phase: null };
}

function taskLocationLabel(task: PolvNode, snapshot: WorkspaceSnapshot): string {
  if (task.board === "phase" && task.phase) {
    for (const board of Object.values(snapshot.boards)) {
      const phase = (board.phases ?? []).find((p) => p.id === task.phase);
      if (phase) return t("ui.roadmap-v0", { v0: phase.name });
    }
    return t("ui.roadmap");
  }
  return t("ui.board-v0", { v0: snapshot.boards[task.board]?.name ?? "Workspace" });
}

function taskOwnerBoard(task: PolvNode, snapshot: WorkspaceSnapshot) {
  if (task.board === "phase" && task.phase) {
    return Object.values(snapshot.boards).find((board) =>
      (board.phases ?? []).some((phase) => phase.id === task.phase),
    );
  }
  return snapshot.boards[task.board];
}

function taskContextIds(task: PolvNode, lookup: Map<string, PolvNode>): string[] {
  const ids: string[] = [];
  for (const id of task.docs ?? []) {
    const node = lookup.get(id);
    if (!node) continue;
    if (node.type === "context") {
      for (const ref of node.refs ?? []) {
        if (lookup.has(ref) && !ids.includes(ref)) ids.push(ref);
      }
    } else if (!ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids;
}

function actionReason(task: PolvNode, criteria: Criterion[]): string {
  if (task.state === "run" && task.impediment) {
    return t("ui.resolva-o-impedimento-antes-de-enviar-a-");
  }
  if (task.state === "review") {
    if (task.impediment) return t("ui.resolva-o-impedimento-antes-de-aceitar-a");
    const missing = criteria.filter((c) => !c.checked).length;
    if (missing) {
      return t("ui.marque-v0-v1-para-habilitar-o-aceite", {
        v0: missing,
        v1: missing === 1 ? t("ui.criterio-pendente") : t("ui.criterios-pendentes"),
      });
    }
  }
  return "";
}

function TaskEditForm({ task, onDone }: { task: PolvNode; onDone: () => void }) {
  const updateNode = useWorkspace((s) => s.updateNode);
  const showToast = useWorkspace((s) => s.showToast);
  const [title, setTitle] = useState(task.title);
  const [goal, setGoal] = useState(task.goal ?? "");
  const [tags, setTags] = useState<string[]>(task.tags ?? []);
  const [errors, setErrors] = useState<FormErrorItem[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const cleanTitle = title.replace(/\s+/g, " ").trim();
    const cleanGoal = goal.trim();
    const nextErrors: FormErrorItem[] = [];
    if (!cleanTitle) {
      nextErrors.push({
        fieldId: "roomTaskTitle",
        label: t("ui.titulo"),
        message: t("ui.informe-um-titulo-para-a-task"),
      });
    }
    if (!cleanGoal) {
      nextErrors.push({
        fieldId: "roomTaskGoal",
        label: t("ui.resultado-esperado"),
        message: t("ui.descreva-o-resultado-esperado"),
      });
    }
    setErrors(nextErrors);
    if (nextErrors.length) return;
    setBusy(true);
    try {
      await updateNode(task.id, { title: cleanTitle, goal: cleanGoal, tags }, true);
      showToast(t("ui.task-atualizada-versao-v0", { v0: task.version + 1 }));
      onDone();
    } catch (err) {
      setErrors([
        {
          fieldId: "roomTaskTitle",
          label: t("nodeType.task"),
          message: err instanceof Error ? err.message : t("ui.nao-foi-possivel-salvar-a-task"),
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.taskForm} onSubmit={(e) => void submit(e)} noValidate>
      <FormErrorSummary id="taskEditErrorSummary" errors={errors} />
      <label className={styles.field} htmlFor="roomTaskTitle">
        <span>{t("ui.titulo")}</span>
        <input
          id="roomTaskTitle"
          name="title"
          value={title}
          maxLength={120}
          autoComplete="off"
          aria-invalid={errors.some((e) => e.fieldId === "roomTaskTitle")}
          onChange={(event) => {
            setTitle(event.target.value);
            if (errors.length) setErrors([]);
          }}
        />
      </label>
      <label className={styles.field} htmlFor="roomTaskGoal">
        <span>{t("ui.resultado-esperado")}</span>
        <textarea
          id="roomTaskGoal"
          name="goal"
          rows={3}
          value={goal}
          aria-invalid={errors.some((e) => e.fieldId === "roomTaskGoal")}
          onChange={(event) => {
            setGoal(event.target.value);
            if (errors.length) setErrors([]);
          }}
        />
      </label>
      <TagsEditor tags={tags} onChange={(next) => setTags(next)} />
      <div className={styles.formActions}>
        <button type="button" className="btn secondary" disabled={busy} onClick={onDone}>
          {t("common.cancel")}
        </button>
        <button type="submit" className="btn primary" disabled={busy}>
          <Icon name="check" size={15} />
          {busy ? t("ui.salvando") : t("ui.salvar-task")}
        </button>
      </div>
    </form>
  );
}

function DocEditor({
  doc,
  onCancel,
  onSave,
}: {
  doc: PolvNode;
  onCancel: () => void;
  onSave: (title: string, body: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(doc.title);
  const [body, setBody] = useState(
    doc.type === "note"
      ? (doc.text ?? "")
      : (doc.body ?? (doc.sections ?? []).map((s) => `## ${s.h}\n${s.p}`).join("\n\n")),
  );
  const [errors, setErrors] = useState<FormErrorItem[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const clean = title.replace(/\s+/g, " ").trim();
    if (!clean) {
      setErrors([
        { fieldId: "roomDocTitle", label: t("ui.titulo"), message: t("ui.informe-um-titulo") },
      ]);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await onSave(clean, body);
    } catch (err) {
      setErrors([
        {
          fieldId: "roomDocTitle",
          label: t("nodeType.document"),
          message: err instanceof Error ? err.message : t("ui.nao-foi-possivel-salvar-o-documento"),
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.docEditor} onSubmit={(e) => void submit(e)} noValidate>
      <FormErrorSummary id="docEditErrorSummary" errors={errors} />
      <label className={styles.field} htmlFor="roomDocTitle">
        <span>{t("ui.titulo")}</span>
        <input
          id="roomDocTitle"
          value={title}
          maxLength={120}
          autoComplete="off"
          aria-invalid={errors.some((e) => e.fieldId === "roomDocTitle")}
          onChange={(event) => {
            setTitle(event.target.value);
            if (errors.length) setErrors([]);
          }}
        />
      </label>
      <label className={styles.field} htmlFor="roomDocBody">
        <span>{t("ui.conteudo")}</span>
        <textarea
          id="roomDocBody"
          rows={9}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </label>
      <div className={styles.formActions}>
        <button type="button" className="btn secondary" disabled={busy} onClick={onCancel}>
          {t("common.cancel")}
        </button>
        <button type="submit" className="btn primary" disabled={busy}>
          <Icon name="check" size={15} />
          {busy ? t("ui.salvando") : t("ui.salvar-documento")}
        </button>
      </div>
    </form>
  );
}

function RoomPicker({
  kind,
  task,
  snapshot,
  onClose,
  onPick,
  onCreate,
}: {
  kind: "chat" | "doc";
  task: PolvNode;
  snapshot: WorkspaceSnapshot;
  onClose: () => void;
  onPick: (id: string) => void | Promise<void>;
  onCreate: () => void | Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const linked = new Set(kind === "chat" ? (task.chats ?? []) : (task.docs ?? []));

  useEffect(() => {
    const timer = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(timer);
  }, []);

  const candidates = snapshot.nodes.filter((node) => {
    if (linked.has(node.id)) return false;
    if (kind === "chat") return node.type === "session";
    return ["document", "note", "context"].includes(node.type);
  });
  const normalized = query
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const visible = candidates.filter((node) => {
    if (!normalized) return true;
    const blob = `${node.title} ${NODE_LABEL[node.type] ?? node.type}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    return blob.includes(normalized);
  });
  const title = kind === "chat" ? t("ui.vincular-conversa") : t("ui.vincular-documento");

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop closes the picker when clicked
    <div
      className={styles.pickerOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === t("ui.escape")) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className={styles.picker} role="dialog" aria-modal="true" aria-label={title}>
        <div className={styles.pickerHead}>
          <h3>{title}</h3>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label={t("common.close")}
            onClick={onClose}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        <button type="button" className="btn primary" onClick={() => void onCreate()}>
          <Icon name="plus" size={14} />
          {kind === "chat" ? t("ui.nova-conversa") : t("ui.novo-documento")}
        </button>
        <input
          ref={inputRef}
          className={styles.pickerSearch}
          type="search"
          placeholder={t("ui.buscar-nodes")}
          aria-label={t("ui.buscar-nodes-para-vincular")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className={styles.pickerList}>
          {visible.length ? (
            visible.map((node) => (
              <button
                key={node.id}
                type="button"
                className={styles.pickerItem}
                onClick={() => void onPick(node.id)}
              >
                <span className={styles.itemIcon} aria-hidden="true">
                  <Icon name={NODE_ICON[node.type]} size={14} />
                </span>
                <span className={styles.pickerItemTxt}>
                  <strong>{node.title}</strong>
                  <small>
                    {NODE_LABEL[node.type] ?? node.type} ·{" "}
                    {node.board === "phase"
                      ? t("ui.roadmap")
                      : (snapshot.boards[node.board]?.name ?? t("ui.workspace"))}
                  </small>
                </span>
              </button>
            ))
          ) : (
            <p className={styles.emptyLine}>
              {candidates.length
                ? t("ui.nenhum-node-encontrado-para-esta-busca")
                : t("ui.nenhum-node-disponivel-para-vincular")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function TaskRoomDialog({ task, snapshot }: { task: PolvNode; snapshot: WorkspaceSnapshot }) {
  const updateNode = useWorkspace((s) => s.updateNode);
  const deleteNode = useWorkspace((s) => s.deleteNode);
  const createNode = useWorkspace((s) => s.createNode);
  const setRoomTaskId = useWorkspace((s) => s.setRoomTaskId);
  const setPendingFocusNode = useWorkspace((s) => s.setPendingFocusNode);
  const openConfirm = useWorkspace((s) => s.openConfirm);
  const openFocusFromRoom = useWorkspace((s) => s.openFocusFromRoom);
  const showToast = useWorkspace((s) => s.showToast);
  const offline = useWorkspace((s) => s.offline);
  const sessionSend = useWorkspace((s) => s.sessionSend);
  const sessionQueueMessage = useWorkspace((s) => s.sessionQueueMessage);
  const sessionRetry = useWorkspace((s) => s.sessionRetry);
  const sessionCancel = useWorkspace((s) => s.sessionCancel);

  const [full, setFull] = useState(false);
  const [sending, setSending] = useState(false);
  const [compactHeader, setCompactHeader] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 360px)").matches
      : false,
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 360px)");
    const update = () => setCompactHeader(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [chatOpen, setChatOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(false);
  const [docId, setDocId] = useState<string | null>(null);
  const [docEditing, setDocEditing] = useState(false);
  const [picker, setPicker] = useState<null | "chat" | "doc">(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    const first = (task.chats ?? [])[0];
    return first ?? null;
  });
  const [trayOpen, setTrayOpen] = useState(false);
  const [newCriterion, setNewCriterion] = useState("");
  const [criteriaOverride, setCriteriaOverride] = useState<Criterion[] | null>(null);
  const [draft, setDraft] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<HTMLDivElement>(null);

  const lookup = useMemo(
    () => new Map(snapshot.nodes.map((node) => [node.id, node])),
    [snapshot.nodes],
  );
  const criteria = criteriaOverride ?? task.criteria ?? [];
  const checkedCount = criteria.filter((c) => c.checked).length;
  const docNodes = (task.docs ?? [])
    .map((id) => lookup.get(id))
    .filter((n): n is PolvNode => Boolean(n));
  const chatNodes = (task.chats ?? [])
    .map((id) => lookup.get(id))
    .filter((n): n is PolvNode => n !== undefined && n.type === "session");
  const activeChat = chatNodes.find((chat) => chat.id === activeChatId) ?? chatNodes[0] ?? null;
  const activeDoc = docId ? (lookup.get(docId) ?? null) : null;
  const approvals = (task.approvals ?? [])
    .map((id) => lookup.get(id))
    .filter((n): n is PolvNode => Boolean(n));
  const artifacts = (task.artifacts ?? [])
    .map((id) => lookup.get(id))
    .filter((n): n is PolvNode => Boolean(n));
  const hasApprovals = approvals.length > 0 || artifacts.length > 0;

  const taskIds = taskContextIds(task, lookup);
  const ownIds = activeChat
    ? (activeChat.context ?? []).filter((id) => !taskIds.includes(id) && lookup.has(id))
    : [];
  const excluded = activeChat?.excludedContext ?? [];
  const activeTaskItems = taskIds.filter((id) => !excluded.includes(id) && lookup.has(id));
  const activeOwnItems = ownIds.filter((id) => !excluded.includes(id));
  const activeIds = [...activeTaskItems, ...activeOwnItems];
  const trayTokens = activeIds.reduce((sum, id) => sum + (lookup.get(id)?.tokens ?? 0), 0);
  const excludedCount = excluded.filter((id) => taskIds.includes(id) || ownIds.includes(id)).length;
  const dirty = activeChat?.snapshot
    ? activeIds.filter((id) => (lookup.get(id)?.version ?? 0) !== activeChat.snapshot?.[id])
    : [];
  const reason = actionReason(task, criteria);
  const acceptDisabled =
    Boolean(task.impediment) || task.state !== "review" || criteria.some((c) => !c.checked);

  useEffect(() => {
    void activeChat?.id;
    void activeChat?.messages?.length;
    const timer = requestAnimationFrame(() => {
      const log = logRef.current;
      if (log) log.scrollTop = log.scrollHeight;
    });
    return () => cancelAnimationFrame(timer);
  }, [activeChat?.id, activeChat?.messages?.length]);

  useEffect(() => {
    void activeChat?.id;
    setDraft("");
  }, [activeChat?.id]);

  useEffect(() => {
    void task.criteria;
    setCriteriaOverride(null);
  }, [task.criteria]);

  function closeRoom() {
    const id = task.id;
    setRoomTaskId(null);
    requestAnimationFrame(() => {
      const target =
        document.querySelector<HTMLElement>(
          t("ui.polvnode-data-node-id-v0-polvexpandbtn", { v0: id }),
        ) ??
        document.getElementById("stage") ??
        document.querySelector<HTMLElement>(t("ui.main-aria-label-memoria-de-contextos-h1"));
      target?.focus();
    });
  }

  function requestDelete() {
    openConfirm({
      title: t("ui.excluir-a-task-v0", { v0: task.title }),
      desc: t("ui.a-task-sai-do-board-com-criterios-e-regi"),
      detail: t("settings.reset.irreversible"),
      cancelLabel: t("ui.manter-task"),
      confirmLabel: t("ui.excluir-task"),
      onConfirm: async () => {
        await deleteNode(task.id);
        setRoomTaskId(null);
        showToast(t("ui.task-excluida"));
        requestAnimationFrame(() => document.getElementById("stage")?.focus());
      },
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: requestDelete usa a task atual deste render
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input,textarea,select,[contenteditable='true']")) return;
      if (useWorkspace.getState().confirm) return;
      event.preventDefault();
      requestDelete();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [task.id, task.title]);

  async function patchTask(patch: Record<string, unknown>, bump = true): Promise<boolean> {
    try {
      await updateNode(task.id, patch, bump);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-salvar-a-task"));
      return false;
    }
  }

  async function transition(to: "run" | "review" | "done") {
    if (to === "run") {
      if (await patchTask({ state: "run", needs: false }, true)) {
        showToast(t("ui.v0-iniciada", { v0: task.title }));
      }
    } else if (to === "review") {
      if (task.impediment) return;
      if (await patchTask({ state: "review", needs: true }, true)) {
        showToast(t("ui.v0-enviada-para-revisao", { v0: task.title }));
      }
    } else if (to === "done") {
      if (acceptDisabled) return;
      if (await patchTask({ state: "done", needs: false, impediment: null }, true)) {
        showToast(t("ui.v0-concluida-aceite-humano-registrado", { v0: task.title }));
      }
    }
  }

  async function clearImpediment() {
    if (await patchTask({ impediment: null, impedimentKind: null }, true)) {
      showToast(t("ui.impedimento-resolvido-a-task-pode-seguir"));
    }
  }

  async function toggleCriterion(index: number) {
    const next = criteria.map((c, i) => (i === index ? { ...c, checked: !c.checked } : c));
    setCriteriaOverride(next);
    try {
      await updateNode(task.id, { criteria: next }, true);
    } catch (err) {
      setCriteriaOverride(null);
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-salvar-a-task"));
    }
  }

  async function removeCriterion(index: number) {
    const removed = criteria[index];
    if (!removed) return;
    const next = criteria.filter((_, i) => i !== index);
    await updateNode(task.id, { criteria: next }, true);
    showToast(t("ui.criterio-removido-da-task"), {
      actionLabel: t("ui.desfazer"),
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        const cur = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === task.id);
        if (!cur) return;
        const restored = [...(cur.criteria ?? [])];
        if (!restored.some((c) => c.text === removed.text && c.checked === removed.checked)) {
          restored.splice(Math.min(index, restored.length), 0, removed);
          await useWorkspace.getState().updateNode(task.id, { criteria: restored }, true);
        }
        useWorkspace.getState().showToast(t("ui.acao-desfeita"));
      },
    });
  }

  async function addCriterion(event: React.FormEvent) {
    event.preventDefault();
    const text = newCriterion.replace(/\s+/g, " ").trim();
    if (!text) return;
    const next = [...criteria, { text, checked: false }];
    if (await patchTask({ criteria: next }, true)) {
      setNewCriterion("");
      showToast(t("ui.criterio-adicionado"));
    }
  }

  async function unlinkDoc(doc: PolvNode) {
    const docs = task.docs ?? [];
    const index = docs.indexOf(doc.id);
    const next = docs.filter((id) => id !== doc.id);
    if (!(await patchTask({ docs: next }, true))) return;
    if (docId === doc.id) {
      setDocId(null);
      setDocEditing(false);
    }
    showToast(t("ui.documento-v0-desvinculado-da-task-o-node", { v0: doc.title }), {
      actionLabel: t("ui.desfazer"),
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        const cur = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === task.id);
        if (!cur) return;
        const restored = [...(cur.docs ?? [])];
        if (!restored.includes(doc.id)) {
          restored.splice(Math.max(0, Math.min(index, restored.length)), 0, doc.id);
          await useWorkspace.getState().updateNode(task.id, { docs: restored }, true);
        }
        useWorkspace.getState().showToast(t("ui.acao-desfeita"));
      },
    });
  }

  async function saveDoc(doc: PolvNode, title: string, body: string) {
    const version = doc.version + 1;
    if (doc.type === "note") {
      await updateNode(
        doc.id,
        { title, text: body, meta: t("ui.nota-v-v0", { v0: version }) },
        true,
      );
    } else {
      await updateNode(
        doc.id,
        {
          title,
          body,
          excerpt: docFirstParagraph(body, doc.excerpt ?? t("nodeType.document")),
          sections: parseDocSections(body),
          meta: t("ui.documento-v-v0", { v0: version }),
        },
        true,
      );
    }
    setDocEditing(false);
    showToast(t("ui.v0-atualizado-versao-v1.2183eb", { v0: title, v1: version }));
  }

  async function linkDoc(id: string) {
    const node = lookup.get(id);
    if (!node) return;
    const docs = task.docs ?? [];
    if (!docs.includes(id)) {
      if (!(await patchTask({ docs: [...docs, id] }, true))) return;
    }
    setPicker(null);
    showToast(t("ui.documento-vinculado-a-task"));
  }

  async function createDoc() {
    const home = taskHome(task);
    const id = await createNode({
      kind: "document",
      board: home.board,
      phase: home.phase,
      title: t("ui.novo-documento"),
      x: task.x + task.w + 36,
      y: task.y + task.h + 24,
      w: 280,
      h: 240,
    });
    setPendingFocusNode(null);
    await updateNode(
      id,
      {
        meta: t("ui.documento-v1"),
        excerpt: t("ui.documento-vinculado-a-task"),
        body: t("ui.contexto-escreva-aqui-o-contexto-deste-d"),
        sections: [
          { h: t("nodeType.context"), p: t("ui.escreva-aqui-o-contexto-deste-documento") },
        ],
        tags: ["documento"],
        tokens: 200,
      },
      false,
    );
    const docs = task.docs ?? [];
    await updateNode(task.id, { docs: [...docs, id] }, true);
    setPicker(null);
    setDocId(id);
    setDocEditing(true);
    showToast(t("ui.novo-documento-criado-no-board-e-vincula"));
  }

  async function unlinkChat(chat: PolvNode) {
    const chats = task.chats ?? [];
    const index = chats.indexOf(chat.id);
    const next = chats.filter((id) => id !== chat.id);
    if (!(await patchTask({ chats: next }, true))) return;
    if (activeChat?.id === chat.id) {
      const remaining = chatNodes.filter((c) => c.id !== chat.id);
      setActiveChatId(remaining[0]?.id ?? null);
    }
    showToast(t("ui.conversa-v0-desvinculada-da-task-o-node-", { v0: chat.title }), {
      actionLabel: t("ui.desfazer"),
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        const cur = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === task.id);
        if (!cur) return;
        const restored = [...(cur.chats ?? [])];
        if (!restored.includes(chat.id)) {
          restored.splice(Math.max(0, Math.min(index, restored.length)), 0, chat.id);
          await useWorkspace.getState().updateNode(task.id, { chats: restored }, true);
        }
        setActiveChatId(chat.id);
        useWorkspace.getState().showToast(t("ui.acao-desfeita"));
      },
    });
  }

  async function linkChat(id: string) {
    const node = lookup.get(id);
    if (!node) return;
    const chats = task.chats ?? [];
    if (!chats.includes(id)) {
      if (!(await patchTask({ chats: [...chats, id] }, true))) return;
    }
    setActiveChatId(id);
    setPicker(null);
    showToast(t("ui.conversa-vinculada-a-task"));
  }

  async function createChat() {
    const home = taskHome(task);
    const id = await createNode({
      kind: "session",
      board: home.board,
      phase: home.phase,
      title: t("ui.sessao-nova-conversa"),
      x: task.x + task.w + 36,
      y: task.y,
      w: 305,
      h: 292,
    });
    setPendingFocusNode(null);
    await updateNode(
      id,
      {
        agent: "OpenCode",
        status: "active",
        context: [],
        excludedContext: [],
        snapshot: null,
        messages: [
          {
            role: "assistant",
            text: t("ui.nova-conversa-vinculada-a-v0-o-contexto-", { v0: task.title }),
          },
        ],
        tags: ["ia"],
        tokens: 0,
      },
      false,
    );
    const chats = task.chats ?? [];
    await updateNode(task.id, { chats: [...chats, id] }, true);
    setActiveChatId(id);
    setPicker(null);
    showToast(t("ui.nova-conversa-criada-no-board-e-vinculad"));
  }

  async function removeContextItem(id: string) {
    if (!activeChat) return;
    const chatId = activeChat.id;
    const title = lookup.get(id)?.title ?? t("ui.item");
    const previous = activeChat.excludedContext ?? [];
    if (previous.includes(id)) return;
    await updateNode(chatId, { excludedContext: [...previous, id] }, false);
    showToast(t("ui.v0-removido-do-contexto-desta-conversa-o", { v0: title }), {
      actionLabel: t("ui.desfazer"),
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        const cur = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === chatId);
        if (!cur) return;
        const restored = (cur.excludedContext ?? []).filter((x) => x !== id);
        await useWorkspace.getState().updateNode(chatId, { excludedContext: restored }, false);
        useWorkspace.getState().showToast(t("ui.acao-desfeita"));
      },
    });
  }

  async function restoreExcluded() {
    if (!activeChat) return;
    await updateNode(activeChat.id, { excludedContext: [] }, false);
  }

  async function sendUpdate() {
    if (!activeChat) return;
    try {
      await sessionSend({ sessionId: activeChat.id, taskId: task.id, updateContext: true });
      showToast(t("ui.contexto-atualizado-nova-sessao-do-agent"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-atualizar-o-contexto"));
    }
  }

  async function sendChatMessage(event: React.FormEvent) {
    event.preventDefault();
    if (!activeChat) return;
    const text = draft.trim();
    if (!text || activeChat.typing || sending) return;
    setSending(true);
    try {
      if (offline || (typeof navigator !== "undefined" && navigator.onLine === false)) {
        await sessionQueueMessage(activeChat.id, task.id, text);
        setDraft("");
        showToast(t("ui.voce-esta-offline-a-mensagem-ficou-salva"));
      } else {
        await sessionSend({ sessionId: activeChat.id, taskId: task.id, text });
        const latest = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === activeChat.id);
        if (latest?.error) setDraft(text);
        else setDraft("");
      }
    } catch (err) {
      setDraft(text);
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-enviar-a-mensagem"));
    } finally {
      setSending(false);
    }
  }

  async function retryChat() {
    if (!activeChat) return;
    try {
      await sessionRetry(activeChat.id, task.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-tentar-novamente"));
    }
  }

  async function cancelChat() {
    if (!activeChat) return;
    try {
      await sessionCancel(activeChat.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-cancelar"));
    }
  }

  function openReader(doc: PolvNode) {
    setDocId(doc.id);
    setDocEditing(false);
    setEditingTask(false);
  }

  function renderDocReader(doc: PolvNode) {
    const editable = doc.type === "document" || doc.type === "note";
    return (
      <>
        <div className={styles.readerHead}>
          <button
            type="button"
            className={styles.backLink}
            onClick={() => {
              setDocId(null);
              setDocEditing(false);
            }}
          >
            <Icon name="arrowLeft" size={13} /> {t("ui.voltar-ao-contexto")}
          </button>
          {editable && !docEditing ? (
            <button type="button" className="btn secondary sm" onClick={() => setDocEditing(true)}>
              <Icon name="pencil" size={13} /> {t("ui.editar")}
            </button>
          ) : null}
        </div>
        {docEditing && editable ? (
          <DocEditor
            key={doc.id}
            doc={doc}
            onCancel={() => setDocEditing(false)}
            onSave={(title, body) => saveDoc(doc, title, body)}
          />
        ) : (
          <section
            className={styles.readerScroll}
            tabIndex={0}
            aria-label={t("ui.leitura-de-v0", { v0: doc.title })}
          >
            <div className={styles.docPaper}>
              <div className={styles.ftype}>
                <Icon name={NODE_ICON[doc.type]} size={13} />
                {NODE_LABEL[doc.type] ?? doc.type} {t("ui.versao.5f979e")} {doc.version} · ≈{" "}
                {doc.tokens} {t("ui.tokens")}
              </div>
              <h3>{doc.title}</h3>
              {doc.type === "note" ? (
                <p className={styles.noteReaderText}>{doc.text ?? ""}</p>
              ) : doc.type === "document" ? (
                <div>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h1: ({ children }) => <h4>{children}</h4>,
                      h2: ({ children }) => <h4>{children}</h4>,
                      h3: ({ children }) => <h4>{children}</h4>,
                      p: ({ children }) => <p>{children}</p>,
                    }}
                  >
                    {doc.body ||
                      (doc.sections ?? [])
                        .map((section) => `## ${section.h}\n\n${section.p}`)
                        .join("\n\n") ||
                      doc.excerpt ||
                      ""}
                  </ReactMarkdown>
                </div>
              ) : (
                <div className={styles.itemList}>
                  {(doc.refs ?? []).length ? (
                    (doc.refs ?? []).map((refId) => {
                      const ref = lookup.get(refId);
                      if (!ref) return null;
                      return (
                        <div className={styles.item} key={refId}>
                          <span className={styles.itemOpen}>
                            <span className={styles.itemIcon} aria-hidden="true">
                              <Icon name={NODE_ICON[ref.type]} size={13} />
                            </span>
                            <span className={styles.itemTxt}>
                              <strong>{ref.title}</strong>
                              <small>
                                {NODE_LABEL[ref.type] ?? ref.type} · ≈ {ref.tokens}{" "}
                                {t("ui.tokens-v")} {ref.version}
                              </small>
                            </span>
                          </span>
                        </div>
                      );
                    })
                  ) : (
                    <p className={styles.emptyLine}>{t("ui.sem-referencias")}</p>
                  )}
                </div>
              )}
              <div className={styles.metaLine}>
                {(doc.tags ?? []).map((tag) => (
                  <span className="tag" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </section>
        )}
      </>
    );
  }

  const totalChats = chatNodes.length;
  const complete = criteria.length > 0 && checkedCount === criteria.length;
  const criteriaPct = criteria.length ? Math.round((checkedCount / criteria.length) * 100) : 0;
  const supportCount = approvals.length + artifacts.length + docNodes.length;
  const lastChatMessage = activeChat?.messages?.slice(-1)[0];
  const ownerBoard = taskOwnerBoard(task, snapshot);
  const decisionHint =
    task.state === "done"
      ? t("room.doneReason")
      : task.state === "plan"
        ? t("room.decisionDefaultPlan")
        : task.state === "run"
          ? task.impediment
            ? t("ui.resolva-o-impedimento-antes-de-enviar-a-")
            : t("room.decisionDefaultRun")
          : reason || t("room.decisionDefaultReview");

  return (
    <Dialog.Root open onOpenChange={(next) => (!next ? closeRoom() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          ref={roomRef}
          className={`${styles.room} ${full ? styles.full : ""}`}
          tabIndex={-1}
          aria-labelledby="roomTitle"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            roomRef.current?.focus({ preventScroll: true });
          }}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className={styles.header}>
            <span className={styles.typeIcon} aria-hidden="true">
              <Icon name="checkSquare" size={15} />
            </span>
            <Dialog.Title id="roomTitle" asChild>
              <h2>{task.title}</h2>
            </Dialog.Title>
            <div className={styles.stateRow}>
              <span
                className={`${styles.stateBadge} ${styles[`state_${task.state ?? "plan"}`] ?? ""}`}
              >
                <Icon
                  name={
                    task.state === "done"
                      ? "check"
                      : task.state === "run"
                        ? "play"
                        : task.state === "review"
                          ? "eye"
                          : "clock"
                  }
                  size={12}
                />
                {TASK_STATE_LABEL[task.state ?? "plan"] ?? t("status.plan")}
              </span>
              {task.needs && task.state !== "done" ? (
                <span className={styles.needsBadge}>
                  <span className={styles.needsDot} aria-hidden="true" /> {t("task.needs")}
                </span>
              ) : null}
            </div>
            <div className={styles.headerActions}>
              <button
                type="button"
                className={`btn secondary sm ${styles.chatToggle}`}
                aria-expanded={chatOpen}
                aria-controls="roomChatDrawer"
                aria-label={
                  compactHeader ? (totalChats ? String(totalChats) : t("ui.conversas")) : undefined
                }
                title={t("ui.abrir-conversas-vinculadas")}
                onClick={() => setChatOpen((open) => !open)}
              >
                <Icon name="chat" size={14} />
                <span className={styles.btnLabel}>{t("ui.conversas")}</span>
                {totalChats ? (
                  <>
                    {" "}
                    <span className={styles.count}>{totalChats}</span>
                  </>
                ) : null}
              </button>
              <button
                type="button"
                className={`btn ghost sm ${styles.editToggle}`}
                aria-label={compactHeader ? t("ui.editar-task") : undefined}
                title={t("ui.editar-task")}
                onClick={() => {
                  setEditingTask(true);
                  setDocId(null);
                  setDocEditing(false);
                  setPicker(null);
                }}
              >
                <Icon name="pencil" size={14} />
                <span className={styles.btnLabel}>{t("ui.editar")}</span>
              </button>
              <button
                type="button"
                className={`btn ghost sm ${styles.deleteBtn} ${styles.deleteAction}`}
                aria-label={t("ui.excluir-task-v0", { v0: task.title })}
                title={t("ui.excluir-task")}
                onClick={requestDelete}
              >
                <Icon name="trash" size={15} />
                <span className={styles.btnLabel}>{t("common.delete")}</span>
              </button>
              <button
                type="button"
                className={`iconBtn ${styles.fullBtn}`}
                aria-label={full ? t("ui.sair-da-tela-cheia") : t("ui.expandir-para-tela-cheia")}
                title={full ? t("ui.sair-da-tela-cheia") : t("ui.tela-cheia")}
                onClick={() => setFull((v) => !v)}
              >
                <Icon name={full ? "fit" : "expand"} size={16} />
              </button>
              <button
                type="button"
                className={`iconBtn ${styles.closeBtn}`}
                aria-label={t("ui.fechar-sala")}
                title={t("ui.fechar-sala")}
                onClick={closeRoom}
              >
                <Icon name="close" size={17} />
              </button>
            </div>
          </div>

          <div className={styles.dossierWrap}>
            {activeDoc ? (
              <div className={styles.docPane}>{renderDocReader(activeDoc)}</div>
            ) : editingTask ? (
              <div className={styles.docPane}>
                <div className={styles.docPaneHead}>
                  <button
                    type="button"
                    className={styles.backLink}
                    onClick={() => setEditingTask(false)}
                  >
                    <Icon name="arrowLeft" size={13} /> {t("room.backToDossier")}
                  </button>
                </div>
                <div className={styles.editorScroll}>
                  <TaskEditForm
                    key={t("ui.v0-edit-v1", { v0: task.id, v1: task.version })}
                    task={task}
                    onDone={() => setEditingTask(false)}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className={styles.dossierScroll}>
                  <section className={styles.verdict} aria-label={t("ui.resumo-da-task")}>
                    <div className={styles.verdictMain}>
                      <span className={styles.kicker}>{t("ui.resultado-esperado")}</span>
                      <h3 className={styles.goalTitle}>
                        {task.goal || t("ui.sem-resultado-esperado-definido")}
                      </h3>
                      <div className={styles.goalMeta}>
                        {(task.tags ?? []).map((tag) => (
                          <span className="tag" key={tag}>
                            {tag}
                          </span>
                        ))}
                        <span className={styles.metaPill}>
                          {ownerBoard ? (
                            <BoardBadge board={ownerBoard} size="xs" />
                          ) : (
                            <Icon name="flag" size={11} />
                          )}
                          {taskLocationLabel(task, snapshot)}
                        </span>
                        <span className={styles.roomMeta}>
                          ≈ {task.tokens} {t("ui.tokens-versao")} {task.version}
                        </span>
                      </div>
                    </div>
                    <div className={styles.verdictSide}>
                      <div className={styles.progress}>
                        <span
                          className={`${styles.ring} ${complete ? styles.ringComplete : ""}`}
                          style={{ "--pct": criteriaPct } as CSSProperties}
                          aria-hidden="true"
                        >
                          <span className={styles.ringNum}>
                            {checkedCount}/{criteria.length}
                          </span>
                        </span>
                        <div className={styles.progressCopy}>
                          <strong>{t("room.proofTitle")}</strong>
                          <span>
                            {t("room.criteriaProgress", {
                              checked: checkedCount,
                              total: criteria.length,
                            })}
                          </span>
                        </div>
                      </div>
                      {activeChat ? (
                        <div className={styles.agentLine}>
                          <span className={styles.agentAvatar} aria-hidden="true">
                            <Icon name="sparkle" size={14} />
                          </span>
                          <div>
                            <strong>
                              {activeChat.agent || "OpenCode"}
                              {activeChat.status === "active"
                                ? ` · ${t("room.liveShort").toLowerCase()}`
                                : ""}
                            </strong>
                            <span>{activeChat.title}</span>
                          </div>
                        </div>
                      ) : (
                        <div className={`${styles.agentLine} ${styles.agentQuiet}`}>
                          <span className={styles.agentAvatar} aria-hidden="true">
                            <Icon name="chat" size={14} />
                          </span>
                          <div>
                            <strong>{t("room.noChatActive")}</strong>
                            <span>{t("room.noChatActiveHint")}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </section>

                  {task.impediment ? (
                    <div className={`${styles.callout} ${styles.calloutBlocker}`} role="alert">
                      <span className={styles.calloutIcon} aria-hidden="true">
                        <Icon name="alert" size={14} />
                      </span>
                      <div>
                        <strong>{t("room.blockerTitle")}</strong>
                        <p>{task.impediment}</p>
                      </div>
                    </div>
                  ) : task.needs && task.state !== "done" ? (
                    <div className={styles.callout}>
                      <span className={styles.calloutIcon} aria-hidden="true">
                        <Icon name="eye" size={14} />
                      </span>
                      <div>
                        <strong>{t("task.needs")}</strong>
                        <p>{reason || t("room.decisionDefaultReview")}</p>
                      </div>
                    </div>
                  ) : null}

                  <div className={styles.dossierGrid}>
                    <section className={styles.proofCard} aria-labelledby="roomProofTitle">
                      <header className={styles.blockHead}>
                        <div>
                          <span className={styles.kicker}>{t("room.proofKicker")}</span>
                          <h3 id="roomProofTitle">{t("room.proofTitle")}</h3>
                        </div>
                        <span className={styles.blockCount}>
                          {criteria.length
                            ? `${checkedCount}/${criteria.length}`
                            : t("room.noCriteria")}
                        </span>
                      </header>
                      <div className={styles.proofTrack} aria-hidden="true">
                        <i style={{ width: `${criteriaPct}%` }} />
                      </div>
                      <fieldset
                        className={styles.criteriaList}
                        aria-label={t("ui.criterios-de-aceite")}
                      >
                        {criteria.map((criterion, index) => (
                          <div
                            className={`${styles.crit} ${criterion.checked ? styles.critChecked : ""}`}
                            key={`${criterion.text}-${criteria.findIndex((item) => item === criterion)}`}
                          >
                            <label>
                              <input
                                type="checkbox"
                                checked={criterion.checked}
                                aria-label={t("room.criteriaLabel", {
                                  index: index + 1,
                                  text: criterion.text,
                                })}
                                onChange={() => void toggleCriterion(index)}
                              />
                              <span className={styles.critText}>{criterion.text}</span>
                              <span
                                className={`${styles.critStatus} ${criterion.checked ? "" : styles.critStatusPending}`}
                              >
                                {criterion.checked ? t("ui.conferido") : t("room.missing")}
                              </span>
                            </label>
                            <button
                              type="button"
                              className={styles.critRemove}
                              aria-label={t("ui.remover-criterio-v0", { v0: criterion.text })}
                              title={t("ui.remover-criterio")}
                              onClick={() => void removeCriterion(index)}
                            >
                              <Icon name="close" size={13} />
                            </button>
                          </div>
                        ))}
                        {!criteria.length ? (
                          <p className={styles.emptyLine}>
                            {t("ui.nenhum-criterio-definido-adicione-o-prim")}
                          </p>
                        ) : null}
                      </fieldset>
                      <details className={styles.addCrit} open={criteria.length === 0}>
                        <summary>
                          <Icon name="plus" size={13} /> {t("room.addCriterion")}
                        </summary>
                        <form className={styles.inlineForm} onSubmit={(e) => void addCriterion(e)}>
                          <label
                            className="srOnly"
                            htmlFor={t("ui.newcriterion-v0", { v0: task.id })}
                          >
                            {t("ui.novo-criterio-de-aceite")}
                          </label>
                          <input
                            id={t("ui.newcriterion-v0", { v0: task.id })}
                            name="criterion"
                            placeholder={t("ui.adicionar-criterio-de-aceite")}
                            aria-label={t("ui.novo-criterio-de-aceite")}
                            autoComplete="off"
                            value={newCriterion}
                            onChange={(event) => setNewCriterion(event.target.value)}
                          />
                          <button type="submit" className="btn secondary sm">
                            <Icon name="plus" size={13} /> {t("common.add")}
                          </button>
                        </form>
                      </details>
                    </section>

                    <aside className={styles.support} aria-label={t("ui.apoio-da-task")}>
                      <header className={styles.blockHead}>
                        <div>
                          <span className={styles.kicker}>{t("room.supportKicker")}</span>
                          <h3>{t("room.supportTitle")}</h3>
                        </div>
                        <span className={styles.blockCount}>
                          {supportCount === 1
                            ? t("room.supportCountOne", { count: supportCount })
                            : t("room.supportCountMany", { count: supportCount })}
                        </span>
                      </header>
                      <div className={styles.evidenceGroups}>
                        {hasApprovals ? (
                          <div className={styles.evGroup}>
                            <div className={styles.evGroupTitle}>
                              <span>{t("ui.aprovacoes-e-artefatos")}</span>
                              <span>{approvals.length + artifacts.length}</span>
                            </div>
                            {approvals.map((node) => {
                              const pending = node.state === "pending";
                              const status =
                                node.state === "approved"
                                  ? t("room.approved")
                                  : node.state === "rejected"
                                    ? t("room.rejected")
                                    : t("room.pending");
                              return (
                                <div
                                  className={`${styles.evItem} ${pending ? styles.evAttention : ""}`}
                                  key={node.id}
                                >
                                  <button
                                    type="button"
                                    className={styles.evOpen}
                                    title={t("ui.abrir-aprovacao")}
                                    onClick={() => openFocusFromRoom(node.id)}
                                  >
                                    <span
                                      className={`${styles.evIcon} ${styles.evIconApproval}`}
                                      aria-hidden="true"
                                    >
                                      <Icon
                                        name={
                                          node.state === "approved"
                                            ? "check"
                                            : node.state === "rejected"
                                              ? "close"
                                              : "shield"
                                        }
                                        size={15}
                                      />
                                    </span>
                                    <span className={styles.evTxt}>
                                      <strong>{node.title}</strong>
                                      <small>
                                        {t("room.approvalPill")} · {status}
                                      </small>
                                    </span>
                                  </button>
                                  <span
                                    className={`${styles.evPill} ${pending ? styles.evPillWarn : node.state === "approved" ? styles.evPillDone : ""}`}
                                  >
                                    {status}
                                  </span>
                                </div>
                              );
                            })}
                            {artifacts.map((node) => (
                              <div className={styles.evItem} key={node.id}>
                                <button
                                  type="button"
                                  className={styles.evOpen}
                                  title={t("ui.abrir-artefato")}
                                  onClick={() => openFocusFromRoom(node.id)}
                                >
                                  <span className={styles.evIcon} aria-hidden="true">
                                    <Icon name="layers" size={15} />
                                  </span>
                                  <span className={styles.evTxt}>
                                    <strong>{node.title}</strong>
                                    <small>
                                      {t("ui.artefato")} {node.meta || t("ui.previa")}
                                    </small>
                                  </span>
                                </button>
                                <span className={styles.evPill}>{t("room.previewPill")}</span>
                              </div>
                            ))}
                          </div>
                        ) : null}

                        <div className={styles.evGroup}>
                          <div className={styles.evGroupTitle}>
                            <span>{t("ui.documentos-e-notas")}</span>
                            <span>{docNodes.length}</span>
                          </div>
                          {docNodes.length ? (
                            docNodes.map((doc) => (
                              <div className={styles.evItem} key={doc.id}>
                                <button
                                  type="button"
                                  className={styles.evOpen}
                                  title={t("ui.ler-v0", { v0: doc.title })}
                                  onClick={() => openReader(doc)}
                                >
                                  <span className={styles.evIcon} aria-hidden="true">
                                    <Icon name={NODE_ICON[doc.type]} size={15} />
                                  </span>
                                  <span className={styles.evTxt}>
                                    <strong>{doc.title}</strong>
                                    <small>
                                      {NODE_LABEL[doc.type] ?? doc.type} · ≈ {doc.tokens}{" "}
                                      {t("ui.tokens")} · v{doc.version}
                                    </small>
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  className={styles.evRemove}
                                  aria-label={t("ui.desvincular-v0-da-task", { v0: doc.title })}
                                  title={t("ui.desvincular-da-task")}
                                  onClick={() => void unlinkDoc(doc)}
                                >
                                  <Icon name="close" size={13} />
                                </button>
                              </div>
                            ))
                          ) : (
                            <p className={styles.emptyLine}>
                              {t("ui.nenhum-documento-ou-nota-vinculado-use-d")}
                            </p>
                          )}
                        </div>

                        <div className={styles.evGroup}>
                          <div className={styles.evGroupTitle}>
                            <span>{t("room.chats")}</span>
                            <span>{totalChats}</span>
                          </div>
                          {activeChat ? (
                            <div className={`${styles.evItem} ${styles.evItemChat}`}>
                              <button
                                type="button"
                                className={styles.evOpen}
                                aria-expanded={chatOpen}
                                title={t("ui.abrir-conversas")}
                                onClick={() => setChatOpen(true)}
                              >
                                <span
                                  className={`${styles.evIcon} ${styles.evIconChat}`}
                                  aria-hidden="true"
                                >
                                  <Icon name="chat" size={15} />
                                </span>
                                <span className={styles.evTxt}>
                                  <strong>{activeChat.title}</strong>
                                  <small>
                                    {lastChatMessage
                                      ? `${lastChatMessage.role === "user" ? t("ui.voce") : activeChat.agent || t("ui.agente")}: ${lastChatMessage.text}`
                                      : t("room.noMessages")}
                                  </small>
                                </span>
                              </button>
                              <span
                                className={`${styles.evPill} ${activeChat.status === "active" ? styles.evPillLive : ""}`}
                              >
                                {totalChats > 1
                                  ? totalChats
                                  : activeChat.status === "active"
                                    ? t("room.liveShort")
                                    : t("room.chatShort")}
                              </span>
                            </div>
                          ) : (
                            <p className={styles.emptyLine}>{t("room.noChatYet")}</p>
                          )}
                        </div>
                      </div>
                      <div className={styles.evidenceFoot}>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => setPicker(picker === "doc" ? null : "doc")}
                        >
                          <Icon name="plus" size={13} /> {t("nodeType.document")}
                        </button>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => setPicker(picker === "chat" ? null : "chat")}
                        >
                          <Icon name="link" size={13} /> {t("ui.vincular-conversa")}
                        </button>
                      </div>
                    </aside>
                  </div>
                </div>

                <footer className={styles.decisionBar}>
                  <div className={styles.decisionCopy}>
                    <p className={styles.actionReason}>{decisionHint}</p>
                  </div>
                  <div className={styles.decisionActions}>
                    {task.impediment ? (
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => void clearImpediment()}
                      >
                        <Icon name="check" size={14} /> {t("ui.resolver-impedimento")}
                      </button>
                    ) : null}
                    {task.state === "done" ? (
                      <span className={styles.donePill}>
                        <Icon name="check" size={14} /> {t("ui.concluida-aceite-humano-registrado")}
                      </span>
                    ) : task.state === "plan" ? (
                      <button
                        type="button"
                        className="btn primary"
                        onClick={() => void transition("run")}
                      >
                        <Icon name="play" size={14} /> {t("ui.iniciar-execucao")}
                      </button>
                    ) : task.state === "run" ? (
                      <button
                        type="button"
                        className="btn primary"
                        disabled={Boolean(task.impediment)}
                        onClick={() => void transition("review")}
                      >
                        <Icon name="eye" size={14} /> {t("ui.enviar-para-revisao")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn primary"
                        disabled={acceptDisabled}
                        onClick={() => void transition("done")}
                      >
                        <Icon name="check" size={14} /> {t("ui.aceitar-entrega")}
                      </button>
                    )}
                  </div>
                </footer>
              </>
            )}
          </div>

          {chatOpen ? (
            <aside
              className={styles.chatDrawer}
              id="roomChatDrawer"
              role="dialog"
              aria-label={t("ui.conversas-da-task")}
            >
              <header className={styles.chatDrawerHead}>
                <div>
                  <span className={styles.kicker}>{t("room.chats")}</span>
                  <strong>
                    {totalChats === 1
                      ? t("room.chatCountOne", { count: totalChats })
                      : t("room.chatCountMany", { count: totalChats })}
                  </strong>
                </div>
                <button
                  type="button"
                  className="iconBtn"
                  aria-label={t("room.closeChats")}
                  title={t("room.closeChats")}
                  onClick={() => setChatOpen(false)}
                >
                  <Icon name="close" size={16} />
                </button>
              </header>
              <section className={styles.chats} aria-label={t("ui.conversas-da-task")}>
                <div className={styles.tabsBar}>
                  <div
                    className={styles.tabs}
                    role="tablist"
                    aria-label={t("ui.conversas-vinculadas")}
                  >
                    {chatNodes.map((chat) => (
                      <button
                        key={chat.id}
                        type="button"
                        role="tab"
                        className={styles.tab}
                        aria-selected={activeChat?.id === chat.id}
                        title={chat.title}
                        onClick={() => {
                          setActiveChatId(chat.id);
                          setPicker(null);
                          setDocId(null);
                          setDocEditing(false);
                        }}
                      >
                        <span
                          className={`${styles.tabDot} ${chat.status === "active" ? "" : styles.tabDotMuted}`}
                          aria-hidden="true"
                        />
                        <span className={styles.tabTitle}>{chat.title}</span>
                      </button>
                    ))}
                  </div>
                  <div className={styles.tabsActions}>
                    {activeChat ? (
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label={t("ui.desvincular-conversa-v0", { v0: activeChat.title })}
                        title={t("ui.desvincular-conversa-o-node-permanece-no")}
                        onClick={() => void unlinkChat(activeChat)}
                      >
                        <Icon name="link" size={14} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label={t("ui.adicionar-conversa")}
                      title={t("ui.adicionar-conversa")}
                      onClick={() => setPicker(picker === "chat" ? null : "chat")}
                    >
                      <Icon name="plus" size={15} />
                    </button>
                  </div>
                </div>

                {activeChat ? (
                  <>
                    <div
                      className={styles.chatLog}
                      role="log"
                      aria-label={t("ui.historico-da-conversa")}
                      tabIndex={0}
                      ref={logRef}
                    >
                      {(activeChat.messages ?? []).map((m) => (
                        <div
                          className={`${styles.msgRow} ${m.role === "user" ? styles.msgRowUser : ""}`}
                          key={`${m.role}-${m.text}-${activeChat.messages?.findIndex((item) => item === m)}`}
                        >
                          <span
                            className={`${styles.avatar} ${m.role === "user" ? "" : styles.avatarAgent}`}
                            aria-hidden="true"
                          >
                            {m.role === "user" ? "V" : "P"}
                          </span>
                          <div>
                            <div className={styles.msgMeta}>
                              {m.role === "user"
                                ? t("ui.voce")
                                : activeChat.agent || t("ui.agente")}
                            </div>
                            <div className={styles.msgBubble}>{m.text}</div>
                          </div>
                        </div>
                      ))}
                      {activeChat.typing ? (
                        <div className={styles.msgRow}>
                          <span
                            className={`${styles.avatar} ${styles.avatarAgent}`}
                            aria-hidden="true"
                          >
                            P
                          </span>
                          <div>
                            <div className={styles.msgMeta}>
                              {activeChat.agent || t("ui.agente")}
                            </div>
                            <div className={styles.msgBubble} aria-hidden="true">
                              {activeChat.streamText || ""}
                            </div>
                          </div>
                        </div>
                      ) : null}
                      {activeChat.contextNotice ? (
                        <div className="agentNotice" role="status">
                          <span>{activeChat.contextNotice}</span>
                        </div>
                      ) : null}
                      {activeChat.typing ? (
                        <div className="agentRun" role="status" aria-live="polite">
                          <span>{t("ui.opencode-esta-respondendo")}</span>
                          <button
                            type="button"
                            className="btn secondary sm"
                            onClick={() => void cancelChat()}
                          >
                            <Icon name="close" size={13} /> {t("common.cancel")}
                          </button>
                        </div>
                      ) : null}
                      {(activeChat.pendingAsks ?? []).length ? (
                        <div className="askStack">
                          {(activeChat.pendingAsks ?? []).map((ask) => (
                            <AskCard key={ask.id} sessionId={activeChat.id} ask={ask} />
                          ))}
                        </div>
                      ) : null}
                      {activeChat.error ? (
                        <div className="agentError" role="alert">
                          <Icon name="alert" size={15} />
                          <div>
                            <strong>{t("ui.a-resposta-nao-foi-concluida")}</strong>
                            <span>{activeChat.error}</span>
                          </div>
                          <button type="button" className="btn sm" onClick={() => void retryChat()}>
                            <Icon name="refresh" size={13} /> {t("common.retry")}
                          </button>
                        </div>
                      ) : null}
                      {!activeChat.typing && !activeChat.error && activeChat.cancelled ? (
                        <div className="agentNotice" role="status">
                          <span>{t("ui.resposta-cancelada")}</span>
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => void retryChat()}
                          >
                            <Icon name="refresh" size={13} /> {t("common.retry")}
                          </button>
                        </div>
                      ) : null}
                    </div>

                    <section className={styles.tray} aria-label={t("ui.contexto-da-conversa")}>
                      <div className={styles.trayHead}>
                        <strong>
                          <Icon name="context" size={13} /> {t("ui.contexto-desta-conversa")}
                        </strong>
                        <span className={styles.roomMeta}>
                          {activeIds.length}{" "}
                          {activeIds.length === 1 ? t("ui.fonte") : t("ui.fontes")} · ≈ {trayTokens}{" "}
                          {t("ui.tokens")}
                        </span>
                        <button
                          type="button"
                          className="btn ghost sm"
                          aria-expanded={trayOpen}
                          aria-controls={trayOpen ? "roomTrayBody" : undefined}
                          onClick={() => setTrayOpen((open) => !open)}
                        >
                          {trayOpen ? t("ui.recolher") : t("ui.expandir")}
                          <Icon name={trayOpen ? "chevronDown" : "chevronUp"} size={13} />
                        </button>
                      </div>
                      {trayOpen ? (
                        <div className={styles.trayBody} id="roomTrayBody">
                          <div className={styles.trayItems}>
                            {activeTaskItems.length ? (
                              <div className={styles.trayGroup}>
                                <span className={styles.trayGroupLabel}>{t("ui.da-task")}</span>
                                <div className={styles.trayChips}>
                                  {activeTaskItems.map((id) => {
                                    const item = lookup.get(id);
                                    if (!item) return null;
                                    return (
                                      <div className={styles.trayItem} key={id}>
                                        <span className={styles.trayOrigin}>
                                          {t("nodeType.task")}
                                        </span>
                                        <span className={styles.trayTitle} title={item.title}>
                                          {item.title}
                                        </span>
                                        <small>
                                          ≈ {item.tokens} {t("ui.tk")}
                                        </small>
                                        <button
                                          type="button"
                                          className={styles.trayRemove}
                                          aria-label={t(
                                            "ui.remover-v0-do-contexto-desta-conversa",
                                            { v0: item.title },
                                          )}
                                          onClick={() => void removeContextItem(id)}
                                        >
                                          <Icon name="close" size={11} />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                            {activeOwnItems.length ? (
                              <div className={styles.trayGroup}>
                                <span className={styles.trayGroupLabel}>{t("ui.da-conversa")}</span>
                                <div className={styles.trayChips}>
                                  {activeOwnItems.map((id) => {
                                    const item = lookup.get(id);
                                    if (!item) return null;
                                    return (
                                      <div className={styles.trayItem} key={id}>
                                        <span className={styles.trayOrigin}>{t("ui.chat")}</span>
                                        <span className={styles.trayTitle} title={item.title}>
                                          {item.title}
                                        </span>
                                        <small>
                                          ≈ {item.tokens} {t("ui.tk")}
                                        </small>
                                        <button
                                          type="button"
                                          className={styles.trayRemove}
                                          aria-label={t(
                                            "ui.remover-v0-do-contexto-desta-conversa",
                                            { v0: item.title },
                                          )}
                                          onClick={() => void removeContextItem(id)}
                                        >
                                          <Icon name="close" size={11} />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                            {!activeIds.length ? (
                              <p className={styles.emptyLine}>
                                {t("ui.nenhum-contexto-ativo-o-agente-nao-lera-")}
                              </p>
                            ) : null}
                          </div>
                          {dirty.length ? (
                            <div className={styles.dirtyBox}>
                              <strong>
                                {dirty.length === 1
                                  ? t("ui.1-fonte-mudou")
                                  : t("ui.v0-fontes-mudaram", { v0: dirty.length })}{" "}
                                {t("ui.desde-o-ultimo-envio")}
                              </strong>
                              <span>
                                {dirty
                                  .map((id) => lookup.get(id)?.title)
                                  .filter(Boolean)
                                  .join(", ") || t("ui.o-contexto-foi-ajustado")}
                              </span>
                              <div>
                                <button
                                  type="button"
                                  className="btn sm"
                                  onClick={() => void sendUpdate()}
                                >
                                  <Icon name="refresh" size={13} />{" "}
                                  {t("ui.enviar-atualizacao-ao-agente")}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className={styles.snapshotBox}>
                              <Icon name="shield" size={13} />
                              <span>
                                {activeChat.snapshot
                                  ? t("ui.snapshot-ativo-v0-itens-versoes-fixadas-", {
                                      v0: Object.keys(activeChat.snapshot).length,
                                    })
                                  : t("ui.o-proximo-envio-fixa-o-snapshot-das-vers")}
                              </span>
                              {excludedCount ? (
                                <button
                                  type="button"
                                  className={styles.linkBtn}
                                  onClick={() => void restoreExcluded()}
                                >
                                  {t("ui.restaurar-removidos")}
                                  {excludedCount})
                                </button>
                              ) : null}
                            </div>
                          )}
                        </div>
                      ) : dirty.length ? (
                        <div className={styles.trayCollapsedAlert}>
                          <Icon name="alert" size={13} />
                          {dirty.length === 1
                            ? t("ui.1-fonte-mudou")
                            : t("ui.v0-fontes-mudaram", { v0: dirty.length })}{" "}
                          {t("ui.desde-o-ultimo-envio-expanda-para-revisa")}
                        </div>
                      ) : null}
                    </section>

                    <div className={styles.composer}>
                      <form
                        className={styles.composerForm}
                        onSubmit={(event) => void sendChatMessage(event)}
                      >
                        <textarea
                          aria-label={t("ui.mensagem-para-v0", { v0: activeChat.title })}
                          placeholder={
                            activeChat.typing
                              ? t("ui.respondendo-cancele-para-enviar-outra-me")
                              : t("ui.pergunte-ou-peca-uma-mudanca")
                          }
                          rows={2}
                          value={draft}
                          disabled={activeChat.typing || sending}
                          onChange={(event) => setDraft(event.target.value)}
                        />
                        <button
                          type="submit"
                          aria-label={t("ui.enviar-mensagem")}
                          disabled={activeChat.typing || sending}
                        >
                          <Icon name="send" size={15} />
                        </button>
                      </form>
                    </div>
                  </>
                ) : (
                  <div className={styles.chatEmpty}>
                    <span className={styles.chatEmptyIcon} aria-hidden="true">
                      <Icon name="chat" size={20} />
                    </span>
                    <h3>{t("ui.nenhuma-conversa-vinculada")}</h3>
                    <p>{t("ui.vincule-uma-sessao-existente-ou-crie-uma")}</p>
                    <div className={styles.chatEmptyActions}>
                      <button
                        type="button"
                        className="btn primary"
                        onClick={() => setPicker("chat")}
                      >
                        <Icon name="link" size={14} /> {t("ui.vincular-conversa")}
                      </button>
                      <button type="button" className="btn" onClick={() => void createChat()}>
                        <Icon name="plus" size={14} /> {t("ui.nova-conversa")}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </aside>
          ) : null}

          {picker ? (
            <RoomPicker
              key={picker}
              kind={picker}
              task={task}
              snapshot={snapshot}
              onClose={() => setPicker(null)}
              onPick={picker === "chat" ? linkChat : linkDoc}
              onCreate={picker === "chat" ? createChat : createDoc}
            />
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function TaskRoom() {
  const roomTaskId = useWorkspace((s) => s.roomTaskId);
  const snapshot = useWorkspace((s) => s.snapshot);
  if (!roomTaskId || !snapshot) return null;
  const task = snapshot.nodes.find((n) => n.id === roomTaskId && n.type === "task");
  if (!task) return null;
  return <TaskRoomDialog key={task.id} task={task} snapshot={snapshot} />;
}
