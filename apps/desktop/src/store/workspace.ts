import { create } from "zustand";
import { invoke } from "../lib/ipc";
import type { Edge, PolvNode, RelationType, WorkspaceSnapshot } from "../lib/types";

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
}

export interface FilterState {
  quick: string;
  tag: string | null;
  type: string;
  phase: string;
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
  filters: FilterState;
  relationFilter: RelationType[];
  tool: "select" | "hand";
  toast: ToastState | null;
  confirm: ConfirmState | null;
  pendingFocusNode: string | null;
  load: () => Promise<void>;
  updateWorkspaceName: (name: string) => Promise<void>;
  setOnboarded: (value: boolean) => Promise<void>;
  loadExample: () => Promise<void>;
  createBoard: (name: string, template: string) => Promise<string>;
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
  filters: { ...DEFAULT_FILTER },
  relationFilter: ["context", "reference", "depends", "produces", "evaluates"],
  tool: "select",
  toast: null,
  confirm: null,
  pendingFocusNode: null,

  patchSnapshot: (snapshot) => set({ snapshot }),

  load: async () => {
    set({ loading: true, loadError: null });
    try {
      const snapshot = await invoke<WorkspaceSnapshot>("workspace_load");
      set({ snapshot, loading: false });
    } catch (err) {
      set({ loading: false, loadError: err instanceof Error ? err.message : "Falha ao carregar" });
    }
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
    get().showToast("Workspace de exemplo carregado.");
  },

  createBoard: async (name, template) => {
    const res = await invoke<{ snapshot: WorkspaceSnapshot; boardId: string }>(
      "workspace_create_board",
      { name, template },
    );
    const created = res.snapshot.nodes.find((n) => n.board === res.boardId);
    set({
      snapshot: res.snapshot,
      view: res.boardId,
      selected: created ? [created.id] : [],
      focusId: null,
      pendingFocusNode: created ? created.id : null,
      filters: { ...DEFAULT_FILTER },
    });
    return res.boardId;
  },

  deleteBoard: async (boardId) => {
    const snapshot = await invoke<WorkspaceSnapshot>("workspace_delete_board", { boardId });
    set({
      snapshot,
      view: "global",
      selected: [],
      focusId: null,
    });
    get().showToast("Board excluído.");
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

  setView: (view) => set({ view, focusId: null, roomTaskId: null }),
  selectNodes: (ids) => set({ selected: ids }),
  clearSelection: () => set({ selected: [] }),
  setFocusId: (id) => set({ focusId: id, roomTaskId: null }),
  setRoomTaskId: (id) => set({ roomTaskId: id, focusId: null }),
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
  openConfirm: (state) => set({ confirm: state }),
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
