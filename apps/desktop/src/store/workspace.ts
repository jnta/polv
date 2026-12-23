import { create } from "zustand";
import { t } from "../i18n/ptBR";
import { invoke } from "../lib/ipc";
import type {
  Edge,
  FactoryDetail,
  FactoryGate,
  FactoryListResponse,
  FactoryRunDetail,
  FactoryRunsResponse,
  PolvNode,
  RelationType,
  WorkspaceExport,
  WorkspaceSnapshot,
} from "../lib/types";

export interface ToastState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  duration: number;
  kind?: "info" | "undo";
}

export interface ConfirmState {
  title: string;
  desc: string;
  detail?: string;
  cancelLabel: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  openerId?: string;
  opener?: HTMLElement | null;
}

export interface NewSessionRequest {
  id: number;
  step: number;
  scope: string | null;
  contextIds: string[];
  suggestedTitle?: string;
}

export interface FilterState {
  quick: string;
  tag: string | null;
  type: string;
  phase: string;
}

export interface FactoryFileDraft {
  content: string;
  baseContent: string;
  baseVersion: string;
  revision: number;
}

export function factoryFileDraftKey(factoryId: string, path: string): string {
  return `${factoryId}\u0000${path}`;
}

export interface WorkspaceStore {
  snapshot: WorkspaceSnapshot | null;
  loading: boolean;
  loadError: string | null;
  offline: boolean;
  localError: string | null;
  view: string;
  selected: string[];
  focusId: string | null;
  roomTaskId: string | null;
  roomReturnTaskId: string | null;
  searchOpen: boolean;
  searchSeed: string;
  newSessionRequest: NewSessionRequest | null;
  filters: FilterState;
  relationFilter: RelationType[];
  tool: "select" | "hand";
  toast: ToastState | null;
  confirm: ConfirmState | null;
  pendingFocusNode: string | null;
  factoryRuns: FactoryRunDetail[];
  factoryPendingGates: FactoryGate[];
  factoryRegistry: Record<string, FactoryDetail>;
  factoryRoomNodeId: string | null;
  factoryRoomRunId: string | null;
  factoryLineTarget: string | null;
  factoryFileDrafts: Record<string, FactoryFileDraft>;
  setFactoryLineTarget: (lineId: string | null) => void;
  ensureFactoryFileDraft: (
    factoryId: string,
    path: string,
    content: string,
    version: string,
  ) => FactoryFileDraft;
  editFactoryFileDraft: (factoryId: string, path: string, content: string) => void;
  discardFactoryFileDraft: (factoryId: string, path: string) => void;
  rebaseFactoryFileDraft: (
    factoryId: string,
    path: string,
    baseContent: string,
    baseVersion: string,
  ) => void;
  reloadFactoryFileDraft: (
    factoryId: string,
    path: string,
    content: string,
    version: string,
  ) => void;
  pollFactory: () => Promise<void>;
  loadFactoryRegistry: () => Promise<void>;
  openFactoryRoom: (nodeId: string, runId?: string | null) => void;
  closeFactoryRoom: () => void;
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  exportWorkspace: () => Promise<WorkspaceExport>;
  importWorkspace: (data: unknown) => Promise<void>;
  resetWorkspace: () => Promise<void>;
  updateWorkspaceName: (name: string) => Promise<void>;
  setOnboarded: (value: boolean) => Promise<void>;
  loadExample: () => Promise<void>;
  createBoard: (name: string, color?: string, icon?: string) => Promise<string>;
  updateBoard: (
    boardId: string,
    patch: { name?: string; color?: string; icon?: string },
  ) => Promise<void>;
  deleteBoard: (boardId: string) => Promise<void>;
  setPreference: (key: string, value: string) => Promise<void>;
  createNode: (input: {
    kind: string;
    board: string;
    phase?: string | null;
    title: string;
    x: number;
    y: number;
    w: number;
    h: number;
    factoryId?: string;
    lineId?: string;
    defaultPrompt?: string;
    contextNodeIds?: string[];
    startStage?: string;
    automations?: Record<string, boolean>;
  }) => Promise<string>;
  updateNode: (id: string, patch: Record<string, unknown>, bumpVersion?: boolean) => Promise<void>;
  deleteNode: (id: string) => Promise<void>;
  moveNodes: (moves: { id: string; x: number; y: number }[]) => Promise<void>;
  createEdge: (input: {
    from: string;
    to: string;
    kind: RelationType;
    scope?: string;
  }) => Promise<string>;
  deleteEdge: (id: string) => Promise<void>;
  createContextFromSelection: (
    ids: string[],
    scope: string,
    x: number,
    y: number,
  ) => Promise<string>;
  setView: (view: string) => void;
  selectNodes: (ids: string[]) => void;
  clearSelection: () => void;
  setFocusId: (id: string | null) => void;
  setRoomTaskId: (id: string | null) => void;
  setRoomReturnTaskId: (id: string | null) => void;
  openFocusFromRoom: (id: string) => void;
  backToRoom: () => void;
  openSearch: (initial?: string) => void;
  closeSearch: () => void;
  openNewSession: (opts?: {
    step?: number;
    scope?: string | null;
    contextIds?: string[];
    suggestedTitle?: string;
  }) => void;
  closeNewSession: () => void;
  createSession: (input: {
    board: string;
    phase: string | null;
    title: string;
    context: string[];
    model?: string;
    modelProvider?: string;
    modelVariant?: string;
  }) => Promise<string>;
  sessionSend: (input: {
    sessionId: string;
    taskId?: string | null;
    text?: string;
    updateContext?: boolean;
  }) => Promise<void>;
  sessionQueueMessage: (
    sessionId: string,
    taskId: string | null | undefined,
    text: string,
  ) => Promise<void>;
  sessionRetry: (sessionId: string, taskId?: string | null) => Promise<void>;
  sessionCancel: (sessionId: string) => Promise<void>;
  sessionReconcile: (sessionId?: string) => Promise<void>;
  sessionPermissionReply: (
    sessionId: string,
    requestId: string,
    decision: "once" | "reject",
  ) => Promise<void>;
  sessionFormReply: (
    sessionId: string,
    formId: string,
    answer: Record<string, unknown>,
  ) => Promise<void>;
  setFilter: (patch: Partial<FilterState>) => void;
  clearFilter: () => void;
  toggleRelation: (rel: RelationType) => void;
  setTool: (tool: "select" | "hand") => void;
  showToast: (
    message: string,
    opts?: {
      actionLabel?: string;
      onAction?: () => void;
      duration?: number;
      kind?: ToastState["kind"];
    },
  ) => void;
  clearToast: () => void;
  openConfirm: (state: ConfirmState) => void;
  closeConfirm: () => void;
  setPendingFocusNode: (id: string | null) => void;
  setOffline: (offline: boolean) => void;
  setLocalError: (message: string | null) => void;
  patchSnapshot: (snapshot: WorkspaceSnapshot) => void;
  moveDeliverable: (nodeId: string, phaseId: string) => Promise<void>;
  firstNote: (boardId: string) => Promise<string>;
}

const DEFAULT_FILTER: FilterState = { quick: "all", tag: null, type: "all", phase: "all" };
let toastSeq = 0;

export const useWorkspace = create<WorkspaceStore>((set, get) => ({
  snapshot: null,
  loading: true,
  loadError: null,
  offline: false,
  localError: null,
  view: "global",
  selected: [],
  focusId: null,
  roomTaskId: null,
  roomReturnTaskId: null,
  searchOpen: false,
  searchSeed: "",
  newSessionRequest: null,
  filters: { ...DEFAULT_FILTER },
  relationFilter: ["context", "reference", "depends", "produces", "evaluates", "related"],
  tool: "select",
  toast: null,
  confirm: null,
  pendingFocusNode: null,
  factoryRuns: [],
  factoryPendingGates: [],
  factoryRegistry: {},
  factoryRoomNodeId: null,
  factoryRoomRunId: null,
  factoryLineTarget: null,
  factoryFileDrafts: {},

  setFactoryLineTarget: (lineId) => set({ factoryLineTarget: lineId }),

  ensureFactoryFileDraft: (factoryId, path, content, version) => {
    const key = factoryFileDraftKey(factoryId, path);
    const existing = get().factoryFileDrafts[key];
    if (existing) return existing;
    const draft: FactoryFileDraft = {
      content,
      baseContent: content,
      baseVersion: version,
      revision: 0,
    };
    set((state) => ({
      factoryFileDrafts: { ...state.factoryFileDrafts, [key]: draft },
    }));
    return draft;
  },

  editFactoryFileDraft: (factoryId, path, content) => {
    const key = factoryFileDraftKey(factoryId, path);
    set((state) => {
      const current = state.factoryFileDrafts[key];
      if (!current) return state;
      return {
        factoryFileDrafts: {
          ...state.factoryFileDrafts,
          [key]: {
            ...current,
            content,
            revision: current.revision + 1,
          },
        },
      };
    });
  },

  discardFactoryFileDraft: (factoryId, path) => {
    const key = factoryFileDraftKey(factoryId, path);
    set((state) => {
      const current = state.factoryFileDrafts[key];
      if (!current) return state;
      return {
        factoryFileDrafts: {
          ...state.factoryFileDrafts,
          [key]: {
            ...current,
            content: current.baseContent,
            revision: current.revision + 1,
          },
        },
      };
    });
  },

  rebaseFactoryFileDraft: (factoryId, path, baseContent, baseVersion) => {
    const key = factoryFileDraftKey(factoryId, path);
    set((state) => {
      const current = state.factoryFileDrafts[key];
      if (!current) return state;
      return {
        factoryFileDrafts: {
          ...state.factoryFileDrafts,
          [key]: {
            ...current,
            baseContent,
            baseVersion,
          },
        },
      };
    });
  },

  reloadFactoryFileDraft: (factoryId, path, content, version) => {
    const key = factoryFileDraftKey(factoryId, path);
    set((state) => {
      const current = state.factoryFileDrafts[key];
      return {
        factoryFileDrafts: {
          ...state.factoryFileDrafts,
          [key]: {
            content,
            baseContent: content,
            baseVersion: version,
            revision: (current?.revision ?? 0) + 1,
          },
        },
      };
    });
  },

  patchSnapshot: (snapshot) => set({ snapshot }),

  pollFactory: async () => {
    try {
      const res = await invoke<FactoryRunsResponse>("factory_reconcile", {});
      set({ factoryRuns: res.runs, factoryPendingGates: res.pendingGates });
    } catch {
      // sem fábricas registradas ou OpenCode indisponível: o próximo ciclo tenta de novo
    }
  },

  loadFactoryRegistry: async () => {
    try {
      const list = await invoke<FactoryListResponse>("factory_list");
      const entries = await Promise.all(
        list.factories.map(async (item) => {
          try {
            const detail = await invoke<FactoryDetail>("factory_detail", { factoryId: item.id });
            return [item.id, detail] as const;
          } catch {
            return null;
          }
        }),
      );
      const registry: Record<string, FactoryDetail> = {};
      for (const entry of entries) {
        if (entry) registry[entry[0]] = entry[1];
      }
      set({ factoryRegistry: registry });
    } catch {
      // sem fábricas registradas ainda
    }
  },

  openFactoryRoom: (nodeId, runId = null) => {
    set({
      factoryRoomNodeId: nodeId,
      factoryRoomRunId: runId ?? null,
      focusId: null,
      roomTaskId: null,
    });
  },

  closeFactoryRoom: () => set({ factoryRoomNodeId: null, factoryRoomRunId: null }),

  load: async () => {
    set({ loading: true, loadError: null });
    try {
      const snapshot = await invoke<WorkspaceSnapshot>("workspace_load");
      set({ snapshot, loading: false });
    } catch (err) {
      set({
        loading: false,
        loadError: err instanceof Error ? err.message : t("ui.falha-ao-carregar"),
      });
    }
  },

  refresh: async () => {
    try {
      const snapshot = await invoke<WorkspaceSnapshot>("workspace_load");
      const current = get().snapshot;
      if (current && JSON.stringify(current) === JSON.stringify(snapshot)) return;
      set({ snapshot });
    } catch {
      // Mantém o snapshot atual se a leitura local falhar temporariamente.
    }
  },

  exportWorkspace: () => invoke<WorkspaceExport>("workspace_export"),

  importWorkspace: async (data) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_import", { data });
    set({
      snapshot,
      view: "global",
      selected: [],
      focusId: null,
      roomTaskId: null,
      roomReturnTaskId: null,
      searchOpen: false,
      newSessionRequest: null,
      filters: { ...DEFAULT_FILTER },
      tool: "select",
    });
    get().showToast(t("ui.backup-importado-neste-dispositivo"));
  },

  resetWorkspace: async () => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_reset");
    try {
      window.localStorage.removeItem("polv.searchRecent");
    } catch {
      // localStorage indisponível: nada a limpar
    }
    set({
      snapshot,
      view: "global",
      selected: [],
      focusId: null,
      roomTaskId: null,
      roomReturnTaskId: null,
      searchOpen: false,
      newSessionRequest: null,
      filters: { ...DEFAULT_FILTER },
      tool: "select",
    });
    get().showToast(t("ui.dados-locais-apagados-o-onboarding-foi-r"));
  },

  updateWorkspaceName: async (name) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_update_name", { name });
    set({ snapshot });
  },

  setOnboarded: async (value) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_set_onboarded", { value });
    set({ snapshot, view: "global" });
  },

  loadExample: async () => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_load_example");
    set({
      snapshot,
      view: "global",
      selected: [],
      focusId: null,
      filters: { ...DEFAULT_FILTER },
      tool: "select",
    });
    get().showToast(t("toast.exampleLoaded"));
  },

  createBoard: async (name, color, icon) => {
    const res = await invoke<{ snapshot: WorkspaceSnapshot; boardId: string }>(
      "workspace_create_board",
      { name, color, icon },
    );
    set({
      snapshot: res.snapshot,
      view: res.boardId,
      selected: [],
      focusId: null,
      pendingFocusNode: null,
      filters: { ...DEFAULT_FILTER },
    });
    return res.boardId;
  },

  updateBoard: async (boardId, patch) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_update_board", {
      id: boardId,
      patch,
    });
    set({ snapshot });
  },

  deleteBoard: async (boardId) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_delete_board", { boardId });
    set({
      snapshot,
      view: "global",
      selected: [],
      focusId: null,
    });
    get().showToast(t("ui.board-excluido"));
  },

  setPreference: async (key, value) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_set_preference", { key, value });
    set({ snapshot });
  },

  createNode: async (input) => {
    const res = await invoke<{ snapshot: WorkspaceSnapshot; nodeId: string }>(
      "workspace_create_node",
      { ...input },
    );
    set({
      snapshot: res.snapshot,
      selected: [res.nodeId],
      pendingFocusNode: res.nodeId,
    });
    return res.nodeId;
  },

  updateNode: async (id, patch, bumpVersion = false) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_update_node", {
      id,
      patch,
      bumpVersion,
    });
    set({ snapshot });
  },

  deleteNode: async (id) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_delete_node", { id });
    set((s) => ({
      snapshot,
      selected: s.selected.filter((x) => x !== id),
      focusId: s.focusId === id ? null : s.focusId,
    }));
  },

  moveNodes: async (moves) => {
    if (!moves.length) return;
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_move_nodes", { moves });
    set({ snapshot });
  },

  createEdge: async (input) => {
    const res = await invoke<{ snapshot: WorkspaceSnapshot; edgeId: string }>(
      "workspace_create_edge",
      { ...input },
    );
    set({ snapshot: res.snapshot });
    return res.edgeId;
  },

  deleteEdge: async (id) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_delete_edge", { id });
    set({ snapshot });
  },

  createContextFromSelection: async (ids, scope, x, y) => {
    const res = await invoke<{ snapshot: WorkspaceSnapshot; nodeId: string }>(
      "workspace_create_context",
      { ids, scope, x, y },
    );
    set({
      snapshot: res.snapshot,
      selected: [res.nodeId],
      pendingFocusNode: res.nodeId,
    });
    return res.nodeId;
  },

  moveDeliverable: async (nodeId, phaseId) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_move_deliverable", {
      nodeId,
      phaseId,
    });
    set({ snapshot });
  },

  sessionSend: async ({ sessionId, taskId = null, text = "", updateContext = false }) => {
    const snapshot = await invoke<WorkspaceSnapshot>("session_send", {
      sessionId,
      taskId,
      text,
      updateContext,
    });
    set({ snapshot });
  },
  sessionQueueMessage: async (sessionId, taskId, text) => {
    const snapshot = await invoke<WorkspaceSnapshot>("session_queue_message", {
      sessionId,
      taskId,
      text,
    });
    set({ snapshot });
  },
  sessionRetry: async (sessionId, taskId = null) => {
    const snapshot = await invoke<WorkspaceSnapshot>("session_retry", { sessionId, taskId });
    set({ snapshot });
  },
  sessionCancel: async (sessionId) => {
    const snapshot = await invoke<WorkspaceSnapshot>("session_cancel", { sessionId });
    set({ snapshot });
  },
  sessionReconcile: async (sessionId) => {
    const snapshot = await invoke<WorkspaceSnapshot>("session_reconcile", { sessionId });
    set({ snapshot });
  },
  sessionPermissionReply: async (sessionId, requestId, decision) => {
    const snapshot = await invoke<WorkspaceSnapshot>("session_permission_reply", {
      sessionId,
      requestId,
      decision,
    });
    set({ snapshot });
  },
  sessionFormReply: async (sessionId, formId, answer) => {
    const snapshot = await invoke<WorkspaceSnapshot>("session_form_reply", {
      sessionId,
      formId,
      answer,
    });
    set({ snapshot });
  },

  firstNote: async (boardId) => {
    const res = await invoke<{ snapshot: WorkspaceSnapshot; nodeId: string }>(
      "workspace_first_note",
      { boardId },
    );
    set({
      snapshot: res.snapshot,
      selected: [res.nodeId],
      pendingFocusNode: res.nodeId,
    });
    return res.nodeId;
  },

  setView: (view) =>
    set({
      view,
      focusId: null,
      roomTaskId: null,
      roomReturnTaskId: null,
      searchOpen: false,
      newSessionRequest: null,
      filters: { ...DEFAULT_FILTER },
      selected: [],
    }),
  selectNodes: (ids) => set({ selected: ids }),
  clearSelection: () => set({ selected: [] }),
  setFocusId: (id) =>
    set({ focusId: id, roomTaskId: null, roomReturnTaskId: null, searchOpen: false }),
  setRoomTaskId: (id) =>
    set({ roomTaskId: id, focusId: null, roomReturnTaskId: null, searchOpen: false }),
  setRoomReturnTaskId: (id) => set({ roomReturnTaskId: id }),
  openFocusFromRoom: (id) =>
    set((state) => ({
      focusId: id,
      roomTaskId: null,
      roomReturnTaskId: state.roomTaskId ?? state.roomReturnTaskId,
      searchOpen: false,
    })),
  backToRoom: () =>
    set((state) => ({
      roomTaskId: state.roomReturnTaskId,
      roomReturnTaskId: null,
      focusId: null,
    })),
  openSearch: (initial = "") =>
    set({
      searchOpen: true,
      searchSeed: initial,
      focusId: null,
      roomTaskId: null,
      roomReturnTaskId: null,
    }),
  closeSearch: () => set({ searchOpen: false }),
  openNewSession: (opts) => {
    const snapshot = get().snapshot;
    const boards = snapshot
      ? Object.values(snapshot.boards).sort((a, b) => a.y - b.y || a.x - b.x)
      : [];
    const dests: string[] = [];
    for (const board of boards) {
      if (board.layout !== "roadmap") dests.push(board.id);
      for (const phase of board.phases ?? []) dests.push(phase.id);
    }
    let scope = opts?.scope ?? null;
    if (scope && !dests.includes(scope)) scope = null;
    if (!scope) {
      const active = currentScope(get().view, snapshot);
      scope = active && dests.includes(active) ? active : (dests[0] ?? null);
    }
    const contextIds = (opts?.contextIds ?? []).filter((id) => {
      const node = snapshot?.nodes.find((n) => n.id === id);
      if (!node || !scope) return false;
      const nodeScope = node.board === "phase" ? (node.phase ?? "") : node.board;
      return nodeScope === scope;
    });
    set({
      newSessionRequest: {
        id: Date.now(),
        step: opts?.step ?? 1,
        scope,
        contextIds,
        suggestedTitle: opts?.suggestedTitle,
      },
      focusId: null,
      roomTaskId: null,
      roomReturnTaskId: null,
      searchOpen: false,
      confirm: null,
    });
  },
  closeNewSession: () => set({ newSessionRequest: null }),
  createSession: async (input) => {
    const snapshot = get().snapshot;
    if (!snapshot) throw new Error(t("ui.workspace-indisponivel"));
    let width = 900;
    let height = 640;
    if (input.board === "phase" && input.phase) {
      for (const board of Object.values(snapshot.boards)) {
        if ((board.phases ?? []).some((p) => p.id === input.phase)) {
          width = board.w;
          height = board.h;
          break;
        }
      }
    } else if (snapshot.boards[input.board]) {
      width = snapshot.boards[input.board].w;
      height = snapshot.boards[input.board].h;
    }
    const x = Math.max(24, Math.round((width - 305) / 2));
    const y = Math.max(130, Math.round((height - 300) / 2));
    const res = await invoke<{ snapshot: WorkspaceSnapshot; nodeId: string }>(
      "workspace_create_session",
      {
        board: input.board,
        phase: input.phase,
        title: input.title,
        context: input.context,
        x,
        y,
        model: input.model,
        modelProvider: input.modelProvider,
        modelVariant: input.modelVariant,
      },
    );
    const view = input.board === "phase" && input.phase ? `phase:${input.phase}` : input.board;
    set({
      snapshot: res.snapshot,
      view,
      selected: [res.nodeId],
      focusId: res.nodeId,
      roomTaskId: null,
      roomReturnTaskId: null,
      newSessionRequest: null,
      pendingFocusNode: res.nodeId,
      filters: { ...DEFAULT_FILTER },
    });
    get().showToast(
      input.context.length
        ? t("ui.sessao-criada-com-v0-v1-de-contexto", {
            v0: input.context.length,
            v1: input.context.length === 1 ? "fonte" : "fontes",
          })
        : t("ui.nova-sessao-criada"),
    );
    return res.nodeId;
  },
  setFilter: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  clearFilter: () => set({ filters: { ...DEFAULT_FILTER }, selected: [] }),
  toggleRelation: (rel) =>
    set((s) => ({
      relationFilter: s.relationFilter.includes(rel)
        ? s.relationFilter.filter((r) => r !== rel)
        : [...s.relationFilter, rel],
    })),
  setTool: (tool) => set({ tool }),

  showToast: (message, opts) => {
    const id = ++toastSeq;
    set({
      toast: {
        id,
        message,
        actionLabel: opts?.actionLabel,
        onAction: opts?.onAction,
        duration: opts?.duration ?? 6500,
        kind: opts?.kind ?? "info",
      },
    });
  },
  clearToast: () => set({ toast: null }),
  openConfirm: (state) => {
    const active = typeof document !== "undefined" ? document.activeElement : null;
    set({
      confirm: {
        ...state,
        opener: state.opener ?? (active instanceof HTMLElement ? active : null),
      },
    });
  },
  closeConfirm: () => set({ confirm: null }),
  setPendingFocusNode: (id) => set({ pendingFocusNode: id }),
  setOffline: (offline) => set({ offline }),
  setLocalError: (localError) => set({ localError }),
}));

export function nodeById(snapshot: WorkspaceSnapshot | null, id: string | null): PolvNode | null {
  if (!snapshot || !id) return null;
  return snapshot.nodes.find((n) => n.id === id) ?? null;
}

export function boardScopeOfNode(node: PolvNode): string {
  return node.board === "phase" ? (node.phase ?? "") : node.board;
}

export function currentScope(view: string, snapshot: WorkspaceSnapshot | null): string | null {
  if (view === "global" || view === "memory" || view === "settings") return null;
  if (view.startsWith("phase:")) {
    return view.slice("phase:".length);
  }
  return snapshot?.boards[view] ? view : null;
}

export function isNodeInScope(node: PolvNode, scope: string | null, view: string): boolean {
  if (view === "global") return true;
  if (!scope) return false;
  return node.board === "phase" ? node.phase === scope : node.board === scope;
}

export function findEdge(edges: Edge[], id: string): Edge | undefined {
  return edges.find((e) => e.id === id);
}
