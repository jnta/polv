// biome-ignore-all lint/a11y/noNoninteractiveTabindex: scrollable reading and conversation regions must be keyboard focusable
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AskCard } from "../../components/AskCard";
import { type FormErrorItem, FormErrorSummary } from "../../components/FormErrorSummary";
import { Icon } from "../../components/Icon";
import { TagsEditor } from "../../components/TagsEditor";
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
      if (phase) return `Roadmap · ${phase.name}`;
    }
    return "Roadmap";
  }
  return `Board ${snapshot.boards[task.board]?.name ?? "Workspace"}`;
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
    return "Resolva o impedimento antes de enviar a task para revisão.";
  }
  if (task.state === "review") {
    if (task.impediment) return "Resolva o impedimento antes de aceitar a entrega.";
    const missing = criteria.filter((c) => !c.checked).length;
    if (missing) {
      return `Marque ${missing} ${missing === 1 ? "critério pendente" : "critérios pendentes"} para habilitar o aceite.`;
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
        label: "Título",
        message: "Informe um título para a task.",
      });
    }
    if (!cleanGoal) {
      nextErrors.push({
        fieldId: "roomTaskGoal",
        label: "Resultado esperado",
        message: "Descreva o resultado esperado.",
      });
    }
    setErrors(nextErrors);
    if (nextErrors.length) return;
    setBusy(true);
    try {
      await updateNode(task.id, { title: cleanTitle, goal: cleanGoal, tags }, true);
      showToast(`Task atualizada · versão ${task.version + 1}.`);
      onDone();
    } catch (err) {
      setErrors([
        {
          fieldId: "roomTaskTitle",
          label: "Task",
          message: err instanceof Error ? err.message : "Não foi possível salvar a task.",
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
        <span>Título</span>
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
        <span>Resultado esperado</span>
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
          Cancelar
        </button>
        <button type="submit" className="btn primary" disabled={busy}>
          <Icon name="check" size={15} />
          {busy ? "Salvando…" : "Salvar task"}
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
      setErrors([{ fieldId: "roomDocTitle", label: "Título", message: "Informe um título." }]);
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
          label: "Documento",
          message: err instanceof Error ? err.message : "Não foi possível salvar o documento.",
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
        <span>Título</span>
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
        <span>Conteúdo</span>
        <textarea
          id="roomDocBody"
          rows={9}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </label>
      <div className={styles.formActions}>
        <button type="button" className="btn secondary" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="btn primary" disabled={busy}>
          <Icon name="check" size={15} />
          {busy ? "Salvando…" : "Salvar documento"}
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
  const title = kind === "chat" ? "Vincular conversa" : "Vincular documento";

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop closes the picker when clicked
    <div
      className={styles.pickerOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className={styles.picker} role="dialog" aria-modal="true" aria-label={title}>
        <div className={styles.pickerHead}>
          <h3>{title}</h3>
          <button type="button" className={styles.iconBtn} aria-label="Fechar" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>
        <button type="button" className="btn primary" onClick={() => void onCreate()}>
          <Icon name="plus" size={14} />
          {kind === "chat" ? "Nova conversa" : "Novo documento"}
        </button>
        <input
          ref={inputRef}
          className={styles.pickerSearch}
          type="search"
          placeholder="Buscar nodes…"
          aria-label="Buscar nodes para vincular"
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
                      ? "Roadmap"
                      : (snapshot.boards[node.board]?.name ?? "Workspace")}
                  </small>
                </span>
              </button>
            ))
          ) : (
            <p className={styles.emptyLine}>
              {candidates.length
                ? "Nenhum node encontrado para esta busca."
                : "Nenhum node disponível para vincular."}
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
  const [split, setSplit] = useState(46);
  const [mobilePane, setMobilePane] = useState<"context" | "chats">("context");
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
  const bodyRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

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
        document.querySelector<HTMLElement>(`.polvNode[data-node-id="${id}"] .polvExpandBtn`) ??
        document.getElementById("stage") ??
        document.querySelector<HTMLElement>("main[aria-label='Memória de contextos'] h1");
      target?.focus();
    });
  }

  function requestDelete() {
    openConfirm({
      title: `Excluir a task “${task.title}”?`,
      desc: "A task sai do board com critérios e registro de aceite. Documentos, conversas e artefatos vinculados permanecem no board.",
      detail: "Esta ação não pode ser desfeita.",
      cancelLabel: "Manter task",
      confirmLabel: "Excluir task",
      onConfirm: async () => {
        await deleteNode(task.id);
        setRoomTaskId(null);
        showToast("Task excluída.");
        requestAnimationFrame(() => document.getElementById("stage")?.focus());
      },
    });
  }

  async function patchTask(patch: Record<string, unknown>, bump = true): Promise<boolean> {
    try {
      await updateNode(task.id, patch, bump);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível salvar a task.");
      return false;
    }
  }

  async function transition(to: "run" | "review" | "done") {
    if (to === "run") {
      if (await patchTask({ state: "run", needs: false }, true)) {
        showToast(`“${task.title}” iniciada.`);
      }
    } else if (to === "review") {
      if (task.impediment) return;
      if (await patchTask({ state: "review", needs: true }, true)) {
        showToast(`“${task.title}” enviada para revisão.`);
      }
    } else if (to === "done") {
      if (acceptDisabled) return;
      if (await patchTask({ state: "done", needs: false, impediment: null }, true)) {
        showToast(`“${task.title}” concluída · aceite humano registrado.`);
      }
    }
  }

  async function clearImpediment() {
    if (await patchTask({ impediment: null, impedimentKind: null }, true)) {
      showToast("Impedimento resolvido. A task pode seguir o fluxo.");
    }
  }

  async function toggleCriterion(index: number) {
    const next = criteria.map((c, i) => (i === index ? { ...c, checked: !c.checked } : c));
    setCriteriaOverride(next);
    try {
      await updateNode(task.id, { criteria: next }, true);
    } catch (err) {
      setCriteriaOverride(null);
      showToast(err instanceof Error ? err.message : "Não foi possível salvar a task.");
    }
  }

  async function removeCriterion(index: number) {
    const removed = criteria[index];
    if (!removed) return;
    const next = criteria.filter((_, i) => i !== index);
    await updateNode(task.id, { criteria: next }, true);
    showToast("Critério removido da task.", {
      actionLabel: "Desfazer",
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
        useWorkspace.getState().showToast("Ação desfeita.");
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
      showToast("Critério adicionado.");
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
    showToast(`Documento “${doc.title}” desvinculado da task. O node continua no board.`, {
      actionLabel: "Desfazer",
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
        useWorkspace.getState().showToast("Ação desfeita.");
      },
    });
  }

  async function saveDoc(doc: PolvNode, title: string, body: string) {
    const version = doc.version + 1;
    if (doc.type === "note") {
      await updateNode(doc.id, { title, text: body, meta: `Nota · v${version}` }, true);
    } else {
      await updateNode(
        doc.id,
        {
          title,
          body,
          excerpt: docFirstParagraph(body, doc.excerpt ?? "Documento"),
          sections: parseDocSections(body),
          meta: `Documento · v${version}`,
        },
        true,
      );
    }
    setDocEditing(false);
    showToast(`“${title}” atualizado · versão ${version}.`);
  }

  async function linkDoc(id: string) {
    const node = lookup.get(id);
    if (!node) return;
    const docs = task.docs ?? [];
    if (!docs.includes(id)) {
      if (!(await patchTask({ docs: [...docs, id] }, true))) return;
    }
    setPicker(null);
    showToast("Documento vinculado à task.");
  }

  async function createDoc() {
    const home = taskHome(task);
    const id = await createNode({
      kind: "document",
      board: home.board,
      phase: home.phase,
      title: "Novo documento",
      x: task.x + task.w + 36,
      y: task.y + task.h + 24,
      w: 280,
      h: 240,
    });
    setPendingFocusNode(null);
    await updateNode(
      id,
      {
        meta: "Documento · v1",
        excerpt: "Documento vinculado à task.",
        body: "## Contexto\n\nEscreva aqui o contexto deste documento.",
        sections: [{ h: "Contexto", p: "Escreva aqui o contexto deste documento." }],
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
    setMobilePane("context");
    showToast("Novo documento criado no board e vinculado à task.");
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
    showToast(`Conversa “${chat.title}” desvinculada da task. O node continua no board.`, {
      actionLabel: "Desfazer",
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
        useWorkspace.getState().showToast("Ação desfeita.");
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
    setMobilePane("chats");
    showToast("Conversa vinculada à task.");
  }

  async function createChat() {
    const home = taskHome(task);
    const id = await createNode({
      kind: "session",
      board: home.board,
      phase: home.phase,
      title: "Sessão · Nova conversa",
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
            text: `Nova conversa vinculada a ${task.title}. O Contexto da Task já está na bandeja.`,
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
    setMobilePane("chats");
    showToast("Nova conversa criada no board e vinculada à task.");
  }

  async function removeContextItem(id: string) {
    if (!activeChat) return;
    const chatId = activeChat.id;
    const title = lookup.get(id)?.title ?? "Item";
    const previous = activeChat.excludedContext ?? [];
    if (previous.includes(id)) return;
    await updateNode(chatId, { excludedContext: [...previous, id] }, false);
    showToast(`“${title}” removido do contexto desta conversa. O node permanece no board.`, {
      actionLabel: "Desfazer",
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        const cur = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === chatId);
        if (!cur) return;
        const restored = (cur.excludedContext ?? []).filter((x) => x !== id);
        await useWorkspace.getState().updateNode(chatId, { excludedContext: restored }, false);
        useWorkspace.getState().showToast("Ação desfeita.");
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
      showToast("Contexto atualizado; nova sessão do agente iniciada.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível atualizar o contexto.");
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
        showToast("Você está offline. A mensagem ficou salva para tentar depois.");
      } else {
        await sessionSend({ sessionId: activeChat.id, taskId: task.id, text });
        const latest = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === activeChat.id);
        if (latest?.error) setDraft(text);
        else setDraft("");
      }
    } catch (err) {
      setDraft(text);
      showToast(err instanceof Error ? err.message : "Não foi possível enviar a mensagem.");
    } finally {
      setSending(false);
    }
  }

  async function retryChat() {
    if (!activeChat) return;
    try {
      await sessionRetry(activeChat.id, task.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível tentar novamente.");
    }
  }

  async function cancelChat() {
    if (!activeChat) return;
    try {
      await sessionCancel(activeChat.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível cancelar.");
    }
  }

  function onSplitPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const move = (ev: PointerEvent) => {
      const rect = bodyRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplit(Math.min(70, Math.max(30, Math.round(pct))));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function onSplitKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setSplit((value) => Math.max(30, value - 4));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setSplit((value) => Math.min(70, value + 4));
    } else if (event.key === "Home") {
      event.preventDefault();
      setSplit(30);
    } else if (event.key === "End") {
      event.preventDefault();
      setSplit(70);
    }
  }

  function openReader(doc: PolvNode) {
    setDocId(doc.id);
    setDocEditing(false);
    setEditingTask(false);
    setMobilePane("context");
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
            <Icon name="arrowLeft" size={13} />
            Voltar ao Contexto
          </button>
          {editable && !docEditing ? (
            <button type="button" className="btn secondary sm" onClick={() => setDocEditing(true)}>
              <Icon name="pencil" size={13} />
              Editar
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
            aria-label={`Leitura de ${doc.title}`}
          >
            <div className={styles.docPaper}>
              <div className={styles.ftype}>
                <Icon name={NODE_ICON[doc.type]} size={13} />
                {NODE_LABEL[doc.type] ?? doc.type} · versão {doc.version} · ≈ {doc.tokens} tokens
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
                                {NODE_LABEL[ref.type] ?? ref.type} · ≈ {ref.tokens} tokens · v
                                {ref.version}
                              </small>
                            </span>
                          </span>
                        </div>
                      );
                    })
                  ) : (
                    <p className={styles.emptyLine}>Sem referências.</p>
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

  return (
    <Dialog.Root open onOpenChange={(next) => (!next ? closeRoom() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className={`${styles.room} ${full ? styles.full : ""}`}
          style={{ ["--room-split" as string]: `${split}%` }}
          aria-labelledby="roomTitle"
          aria-describedby={undefined}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className={styles.header}>
            <div className={styles.headerRow}>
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
                  {TASK_STATE_LABEL[task.state ?? "plan"] ?? "Em planejamento"}
                </span>
                {task.needs && task.state !== "done" ? (
                  <span className={styles.needsBadge}>
                    <span className={styles.needsDot} aria-hidden="true" />
                    Precisa de você
                  </span>
                ) : null}
              </div>
              <div className={styles.headerActions}>
                <button
                  type="button"
                  className="btn ghost sm"
                  aria-label={`Excluir task: ${task.title}`}
                  onClick={requestDelete}
                >
                  <Icon name="trash" size={13} />
                  Excluir
                </button>
                <button
                  type="button"
                  className="iconBtn"
                  aria-label={full ? "Sair da tela cheia" : "Expandir para tela cheia"}
                  title={full ? "Sair da tela cheia" : "Tela cheia"}
                  onClick={() => setFull((v) => !v)}
                >
                  <Icon name={full ? "fit" : "expand"} size={16} />
                </button>
                <button
                  type="button"
                  className="iconBtn"
                  aria-label="Fechar Sala"
                  title="Fechar Sala"
                  onClick={closeRoom}
                >
                  <Icon name="close" size={17} />
                </button>
              </div>
            </div>
            {task.impediment ? (
              <div className={styles.impedimentBar} role="status">
                <Icon name="alert" size={14} />
                <span>Impedida · {task.impediment}</span>
              </div>
            ) : null}
          </div>

          <div className={styles.mobileTabs} role="tablist" aria-label="Seções da Sala">
            <button
              type="button"
              role="tab"
              className={styles.mobileTab}
              aria-selected={mobilePane === "context"}
              onClick={() => setMobilePane("context")}
            >
              <Icon name="context" size={14} />
              Contexto
            </button>
            <button
              type="button"
              role="tab"
              className={styles.mobileTab}
              aria-selected={mobilePane === "chats"}
              onClick={() => setMobilePane("chats")}
            >
              <Icon name="chat" size={14} />
              Conversas
              {totalChats ? <span>{totalChats}</span> : null}
            </button>
          </div>

          <div className={styles.body} data-pane={mobilePane} ref={bodyRef}>
            <section className={`${styles.col} ${styles.contextCol}`} aria-label="Contexto da task">
              {activeDoc ? (
                renderDocReader(activeDoc)
              ) : (
                <>
                  <div className={styles.contextHead}>
                    <h3>Contexto da task</h3>
                    {!editingTask ? (
                      <div className={styles.contextActions}>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => {
                            setEditingTask(true);
                            setDocId(null);
                            setDocEditing(false);
                            setPicker(null);
                          }}
                        >
                          <Icon name="pencil" size={13} />
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => setPicker(picker === "doc" ? null : "doc")}
                        >
                          <Icon name="plus" size={13} />
                          Documento
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <div className={styles.contextScroll}>
                    {editingTask ? (
                      <TaskEditForm
                        key={`${task.id}-edit-${task.version}`}
                        task={task}
                        onDone={() => setEditingTask(false)}
                      />
                    ) : (
                      <>
                        <div className={styles.goalBox}>
                          <small>Resultado esperado</small>
                          <p>{task.goal || "Sem resultado esperado definido."}</p>
                          <div className={styles.goalMeta}>
                            {(task.tags ?? []).map((tag) => (
                              <span className="tag" key={tag}>
                                {tag}
                              </span>
                            ))}
                            <span className={styles.metaPill}>
                              <Icon name="flag" size={11} />
                              {taskLocationLabel(task, snapshot)}
                            </span>
                            <span className={styles.roomMeta}>
                              ≈ {task.tokens} tokens · versão {task.version}
                            </span>
                          </div>
                        </div>

                        <div className={styles.section}>
                          <div className={styles.sectionHead}>
                            <h3>Documentos e notas</h3>
                            <span className={styles.roomMeta}>
                              {docNodes.length} {docNodes.length === 1 ? "fonte" : "fontes"} · ≈{" "}
                              {docNodes.reduce((sum, d) => sum + (d.tokens || 0), 0)} tokens
                            </span>
                          </div>
                          <div className={styles.itemList}>
                            {docNodes.length ? (
                              docNodes.map((doc) => (
                                <div className={styles.item} key={doc.id}>
                                  <button
                                    type="button"
                                    className={styles.itemOpen}
                                    onClick={() => openReader(doc)}
                                  >
                                    <span className={styles.itemIcon} aria-hidden="true">
                                      <Icon name={NODE_ICON[doc.type]} size={13} />
                                    </span>
                                    <span className={styles.itemTxt}>
                                      <strong>{doc.title}</strong>
                                      <small>
                                        {NODE_LABEL[doc.type] ?? doc.type} · ≈ {doc.tokens} tokens ·
                                        v{doc.version}
                                      </small>
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.iconBtn}
                                    aria-label={`Desvincular ${doc.title} da task`}
                                    title="Desvincular da task"
                                    onClick={() => void unlinkDoc(doc)}
                                  >
                                    <Icon name="close" size={13} />
                                  </button>
                                </div>
                              ))
                            ) : (
                              <p className={styles.emptyLine}>
                                Nenhum documento ou nota vinculado. Use “Documento” para trazer um
                                existente ou criar.
                              </p>
                            )}
                          </div>
                        </div>

                        <div className={styles.section}>
                          <div className={styles.sectionHead}>
                            <h3>Critérios de aceite</h3>
                            <span className={styles.roomMeta}>
                              {checkedCount} de {criteria.length} conferidos
                            </span>
                          </div>
                          <fieldset
                            className={`${styles.criteria} groupReset`}
                            aria-label="Critérios de aceite"
                          >
                            {criteria.length ? (
                              criteria.map((criterion, index) => (
                                <div className={styles.critRow} key={criterion.text}>
                                  <label
                                    className={`${styles.critLabel} ${criterion.checked ? styles.checkedText : ""}`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={criterion.checked}
                                      onChange={() => void toggleCriterion(index)}
                                    />
                                    <span>{criterion.text}</span>
                                    {criterion.checked ? (
                                      <span className={styles.critStatus}>conferido</span>
                                    ) : null}
                                  </label>
                                  <button
                                    type="button"
                                    className={styles.iconBtn}
                                    aria-label={`Remover critério: ${criterion.text}`}
                                    title="Remover critério"
                                    onClick={() => void removeCriterion(index)}
                                  >
                                    <Icon name="close" size={13} />
                                  </button>
                                </div>
                              ))
                            ) : (
                              <p className={styles.emptyLine}>
                                Nenhum critério definido. Adicione o primeiro critério abaixo.
                              </p>
                            )}
                          </fieldset>
                          <form
                            className={styles.inlineForm}
                            onSubmit={(e) => void addCriterion(e)}
                          >
                            <label className="srOnly" htmlFor={`newCriterion-${task.id}`}>
                              Novo critério de aceite
                            </label>
                            <input
                              id={`newCriterion-${task.id}`}
                              name="criterion"
                              placeholder="Adicionar critério de aceite…"
                              aria-label="Novo critério de aceite"
                              autoComplete="off"
                              value={newCriterion}
                              onChange={(event) => setNewCriterion(event.target.value)}
                            />
                            <button type="submit" className="btn ghost sm">
                              <Icon name="plus" size={13} />
                              Adicionar
                            </button>
                          </form>
                        </div>

                        {hasApprovals ? (
                          <div className={styles.section}>
                            <div className={styles.sectionHead}>
                              <h3>Aprovações e artefatos</h3>
                              <span className={styles.roomMeta}>
                                {approvals.length + artifacts.length}{" "}
                                {approvals.length + artifacts.length === 1 ? "item" : "itens"}
                              </span>
                            </div>
                            <div className={styles.itemList}>
                              {approvals.map((node) => (
                                <div className={styles.item} key={node.id}>
                                  <button
                                    type="button"
                                    className={styles.itemOpen}
                                    onClick={() => openFocusFromRoom(node.id)}
                                  >
                                    <span className={styles.itemIcon} aria-hidden="true">
                                      <Icon name="shield" size={13} />
                                    </span>
                                    <span className={styles.itemTxt}>
                                      <strong>{node.title}</strong>
                                      <small>
                                        Aprovação ·{" "}
                                        {node.state === "pending"
                                          ? "Aguardando decisão"
                                          : node.state === "approved"
                                            ? "Aprovada"
                                            : "Recusada"}
                                      </small>
                                    </span>
                                  </button>
                                </div>
                              ))}
                              {artifacts.map((node) => (
                                <div className={styles.item} key={node.id}>
                                  <button
                                    type="button"
                                    className={styles.itemOpen}
                                    onClick={() => openFocusFromRoom(node.id)}
                                  >
                                    <span className={styles.itemIcon} aria-hidden="true">
                                      <Icon name="layers" size={13} />
                                    </span>
                                    <span className={styles.itemTxt}>
                                      <strong>{node.title}</strong>
                                      <small>Artefato · {node.meta || "prévia"}</small>
                                    </span>
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                  {!editingTask ? (
                    <div className={styles.taskFoot}>
                      <div className={styles.footActions}>
                        {task.impediment ? (
                          <button
                            type="button"
                            className="btn secondary"
                            onClick={() => void clearImpediment()}
                          >
                            <Icon name="check" size={14} />
                            Resolver impedimento
                          </button>
                        ) : null}
                        {task.state === "done" ? (
                          <span className={styles.doneBadge}>
                            <Icon name="check" size={14} />
                            Concluída · aceite humano registrado
                          </span>
                        ) : task.state === "plan" ? (
                          <button
                            type="button"
                            className="btn primary"
                            onClick={() => void transition("run")}
                          >
                            <Icon name="play" size={14} />
                            Iniciar execução
                          </button>
                        ) : task.state === "run" ? (
                          <button
                            type="button"
                            className="btn primary"
                            disabled={Boolean(task.impediment)}
                            onClick={() => void transition("review")}
                          >
                            <Icon name="eye" size={14} />
                            Enviar para revisão
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn primary"
                            disabled={acceptDisabled}
                            onClick={() => void transition("done")}
                          >
                            <Icon name="check" size={14} />
                            Aceitar entrega
                          </button>
                        )}
                      </div>
                      {reason ? <p className={styles.actionReason}>{reason}</p> : null}
                    </div>
                  ) : null}
                </>
              )}
            </section>

            <hr
              className={styles.splitter}
              aria-orientation="vertical"
              aria-label="Ajustar largura do contexto"
              aria-valuemin={30}
              aria-valuemax={70}
              aria-valuenow={split}
              tabIndex={0}
              onPointerDown={onSplitPointerDown}
              onKeyDown={onSplitKeyDown}
            />

            <section className={`${styles.col} ${styles.chatsCol}`} aria-label="Conversas da task">
              <div className={styles.tabsBar}>
                <div className={styles.tabs} role="tablist" aria-label="Conversas vinculadas">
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
                        setMobilePane("chats");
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
                      aria-label={`Desvincular conversa ${activeChat.title}`}
                      title="Desvincular conversa (o node permanece no board)"
                      onClick={() => void unlinkChat(activeChat)}
                    >
                      <Icon name="link" size={14} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label="Adicionar conversa"
                    title="Adicionar conversa"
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
                    aria-label="Histórico da conversa"
                    tabIndex={0}
                    ref={logRef}
                  >
                    {(activeChat.messages ?? []).map((m) => (
                      <div
                        className={`${styles.msgRow} ${m.role === "user" ? styles.msgRowUser : ""}`}
                        key={`${m.role}-${m.text}`}
                      >
                        <span
                          className={`${styles.avatar} ${m.role === "user" ? "" : styles.avatarAgent}`}
                          aria-hidden="true"
                        >
                          {m.role === "user" ? "V" : "P"}
                        </span>
                        <div>
                          <div className={styles.msgMeta}>
                            {m.role === "user" ? "Você" : activeChat.agent || "Agente"}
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
                          <div className={styles.msgMeta}>{activeChat.agent || "Agente"}</div>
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
                        <span>OpenCode está respondendo…</span>
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => void cancelChat()}
                        >
                          <Icon name="close" size={13} />
                          Cancelar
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
                          <strong>A resposta não foi concluída.</strong>
                          <span>{activeChat.error}</span>
                        </div>
                        <button type="button" className="btn sm" onClick={() => void retryChat()}>
                          <Icon name="refresh" size={13} />
                          Tentar de novo
                        </button>
                      </div>
                    ) : null}
                    {!activeChat.typing && !activeChat.error && activeChat.cancelled ? (
                      <div className="agentNotice" role="status">
                        <span>Resposta cancelada.</span>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => void retryChat()}
                        >
                          <Icon name="refresh" size={13} />
                          Tentar de novo
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <section className={styles.tray} aria-label="Contexto da conversa">
                    <div className={styles.trayHead}>
                      <strong>
                        <Icon name="context" size={13} />
                        Contexto desta conversa
                      </strong>
                      <span className={styles.roomMeta}>
                        {activeIds.length} {activeIds.length === 1 ? "fonte" : "fontes"} · ≈{" "}
                        {trayTokens} tokens
                      </span>
                      <button
                        type="button"
                        className="btn ghost sm"
                        aria-expanded={trayOpen}
                        aria-controls={trayOpen ? "roomTrayBody" : undefined}
                        onClick={() => setTrayOpen((open) => !open)}
                      >
                        {trayOpen ? "Recolher" : "Expandir"}
                        <Icon name={trayOpen ? "chevronDown" : "chevronUp"} size={13} />
                      </button>
                    </div>
                    {trayOpen ? (
                      <div className={styles.trayBody} id="roomTrayBody">
                        <div className={styles.trayItems}>
                          {activeTaskItems.length ? (
                            <div className={styles.trayGroup}>
                              <span className={styles.trayGroupLabel}>Da task</span>
                              <div className={styles.trayChips}>
                                {activeTaskItems.map((id) => {
                                  const item = lookup.get(id);
                                  if (!item) return null;
                                  return (
                                    <div className={styles.trayItem} key={id}>
                                      <span className={styles.trayOrigin}>Task</span>
                                      <span className={styles.trayTitle} title={item.title}>
                                        {item.title}
                                      </span>
                                      <small>≈ {item.tokens} tk</small>
                                      <button
                                        type="button"
                                        className={styles.trayRemove}
                                        aria-label={`Remover ${item.title} do contexto desta conversa`}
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
                              <span className={styles.trayGroupLabel}>Da conversa</span>
                              <div className={styles.trayChips}>
                                {activeOwnItems.map((id) => {
                                  const item = lookup.get(id);
                                  if (!item) return null;
                                  return (
                                    <div className={styles.trayItem} key={id}>
                                      <span className={styles.trayOrigin}>Chat</span>
                                      <span className={styles.trayTitle} title={item.title}>
                                        {item.title}
                                      </span>
                                      <small>≈ {item.tokens} tk</small>
                                      <button
                                        type="button"
                                        className={styles.trayRemove}
                                        aria-label={`Remover ${item.title} do contexto desta conversa`}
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
                              Nenhum contexto ativo. O agente não lerá conteúdo desta conversa até
                              você adicionar itens à bandeja.
                            </p>
                          ) : null}
                        </div>
                        {dirty.length ? (
                          <div className={styles.dirtyBox}>
                            <strong>
                              {dirty.length === 1
                                ? "1 fonte mudou"
                                : `${dirty.length} fontes mudaram`}{" "}
                              desde o último envio
                            </strong>
                            <span>
                              {dirty
                                .map((id) => lookup.get(id)?.title)
                                .filter(Boolean)
                                .join(", ") || "O contexto foi ajustado."}
                            </span>
                            <div>
                              <button
                                type="button"
                                className="btn sm"
                                onClick={() => void sendUpdate()}
                              >
                                <Icon name="refresh" size={13} />
                                Enviar atualização ao agente
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className={styles.snapshotBox}>
                            <Icon name="shield" size={13} />
                            <span>
                              {activeChat.snapshot
                                ? `Snapshot ativo · ${Object.keys(activeChat.snapshot).length} itens · versões fixadas no último envio`
                                : "O próximo envio fixa o snapshot das versões atuais"}
                            </span>
                            {excludedCount ? (
                              <button
                                type="button"
                                className={styles.linkBtn}
                                onClick={() => void restoreExcluded()}
                              >
                                Restaurar removidos ({excludedCount})
                              </button>
                            ) : null}
                          </div>
                        )}
                      </div>
                    ) : dirty.length ? (
                      <div className={styles.trayCollapsedAlert}>
                        <Icon name="alert" size={13} />
                        {dirty.length === 1 ? "1 fonte mudou" : `${dirty.length} fontes mudaram`}{" "}
                        desde o último envio. Expanda para revisar.
                      </div>
                    ) : null}
                  </section>

                  <div className={styles.composer}>
                    <form
                      className={styles.composerForm}
                      onSubmit={(event) => void sendChatMessage(event)}
                    >
                      <textarea
                        aria-label={`Mensagem para ${activeChat.title}`}
                        placeholder={
                          activeChat.typing
                            ? "Respondendo… cancele para enviar outra mensagem."
                            : "Pergunte ou peça uma mudança…"
                        }
                        rows={2}
                        value={draft}
                        disabled={activeChat.typing || sending}
                        onChange={(event) => setDraft(event.target.value)}
                      />
                      <button
                        type="submit"
                        aria-label="Enviar mensagem"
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
                  <h3>Nenhuma conversa vinculada</h3>
                  <p>
                    Vincule uma sessão existente ou crie uma nova. Ela também aparece como node no
                    board.
                  </p>
                  <div className={styles.chatEmptyActions}>
                    <button type="button" className="btn primary" onClick={() => setPicker("chat")}>
                      <Icon name="link" size={14} />
                      Vincular conversa
                    </button>
                    <button type="button" className="btn" onClick={() => void createChat()}>
                      <Icon name="plus" size={14} />
                      Nova conversa
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>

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
