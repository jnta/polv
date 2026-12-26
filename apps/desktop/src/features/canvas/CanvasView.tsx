import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  type ConnectionLineType,
  type EdgeTypes,
  type Edge as FlowEdge,
  type Node as FlowNode,
  MarkerType,
  type NodeChange,
  type NodeTypes,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FirstBoardDialog } from "../../components/FirstBoardDialog";
import { Icon } from "../../components/Icon";
import { RelationDialog } from "../../components/RelationDialog";
import { Select } from "../../components/Select";
import { t } from "../../i18n/ptBR";
import { DELETE_COPY } from "../../lib/nodeDelete";
import {
  type FactoryDetail,
  NODE_LABEL,
  type NodeType,
  type PolvNode,
  REL_LABEL,
  REL_ORDER,
  type RelationType,
  type WorkspaceSnapshot,
} from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import { FactoryInstantiateDialog } from "../factory/FactoryInstantiateDialog";
import { scopeOfNode } from "../search/search";
import styles from "./Canvas.module.css";
import { countQuick, isDefaultFilter, matchesNode } from "./filters";
import { GlobalOverview } from "./GlobalOverview";
import {
  type BoardNodeData,
  EDGE_TYPES_MAP,
  NODE_TYPES_MAP,
  type NodeLookup,
  type PhaseNodeData,
  type PolvEdgeData,
  type PolvNodeData,
  type RoadmapNodeData,
} from "./NodeCard";

const EDGE_TYPES = EDGE_TYPES_MAP as unknown as EdgeTypes;
const NODE_TYPES = NODE_TYPES_MAP as unknown as NodeTypes;
const RELATION_FILTER_ORDER = REL_ORDER;
const CANVAS_EXTENT = 100_000;

const REL_HEX: Record<RelationType, string> = {
  context: "#7051a3",
  reference: "#64566d",
  depends: "#9b294b",
  produces: "#2a1b38",
  evaluates: "#a34417",
  related: "#64566d",
};
const REL_ARROW: Record<RelationType, boolean> = {
  context: true,
  reference: false,
  depends: true,
  produces: true,
  evaluates: true,
  related: false,
};

const QUICK_FILTERS: { value: string; label: string }[] = [
  { value: "all", label: t("ui.tudo") },
  { value: "needs", label: t("task.needs") },
  { value: "blocked", label: t("ui.impedidos") },
  { value: "progress", label: t("ui.em-andamento") },
  { value: "done", label: t("ui.concluidos") },
];

function BoardCanvasInner() {
  const snapshot = useWorkspace((s) => s.snapshot) as WorkspaceSnapshot;
  const view = useWorkspace((s) => s.view);
  const filters = useWorkspace((s) => s.filters);
  const relationFilter = useWorkspace((s) => s.relationFilter);
  const selected = useWorkspace((s) => s.selected);
  const tool = useWorkspace((s) => s.tool);
  const selectNodes = useWorkspace((s) => s.selectNodes);
  const clearSelection = useWorkspace((s) => s.clearSelection);
  const setFocusId = useWorkspace((s) => s.setFocusId);
  const setRoomTaskId = useWorkspace((s) => s.setRoomTaskId);
  const openFactoryRoom = useWorkspace((s) => s.openFactoryRoom);
  const setFilter = useWorkspace((s) => s.setFilter);
  const clearFilter = useWorkspace((s) => s.clearFilter);
  const toggleRelation = useWorkspace((s) => s.toggleRelation);
  const setTool = useWorkspace((s) => s.setTool);
  const setView = useWorkspace((s) => s.setView);
  const moveNodes = useWorkspace((s) => s.moveNodes);
  const createNode = useWorkspace((s) => s.createNode);
  const createContextFromSelection = useWorkspace((s) => s.createContextFromSelection);
  const moveDeliverable = useWorkspace((s) => s.moveDeliverable);
  const openNewSession = useWorkspace((s) => s.openNewSession);
  const deleteBoard = useWorkspace((s) => s.deleteBoard);
  const deleteNode = useWorkspace((s) => s.deleteNode);
  const openConfirm = useWorkspace((s) => s.openConfirm);
  const focusId = useWorkspace((s) => s.focusId);
  const roomTaskId = useWorkspace((s) => s.roomTaskId);
  const firstNote = useWorkspace((s) => s.firstNote);
  const showToast = useWorkspace((s) => s.showToast);
  const pendingFocusNode = useWorkspace((s) => s.pendingFocusNode);
  const setPendingFocusNode = useWorkspace((s) => s.setPendingFocusNode);

  const [rfNodes, setRfNodes] = useState<FlowNode[]>([]);
  const [syncedFlowNodes, setSyncedFlowNodes] = useState<FlowNode[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [relationOpen, setRelationOpen] = useState(false);
  const [instantiateOpen, setInstantiateOpen] = useState(false);
  const [editBoardId, setEditBoardId] = useState<string | null>(null);
  const [nodeMenu, setNodeMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const nodeMenuRef = useRef<HTMLDivElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [fitReady, setFitReady] = useState(0);
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const filterPanelRef = useRef<HTMLFieldSetElement>(null);
  const filterToggleRef = useRef<HTMLButtonElement>(null);
  const legendDockRef = useRef<HTMLDivElement>(null);
  const legendToggleRef = useRef<HTMLButtonElement>(null);
  const { zoomIn, zoomOut, fitView, zoomTo, screenToFlowPosition, setViewport } = useReactFlow();
  const viewport = useViewport();
  const boards = useMemo(
    () => Object.values(snapshot.boards).sort((a, b) => a.y - b.y || a.x - b.x),
    [snapshot.boards],
  );
  const isGlobal = view === "global";
  const isPhase = view.startsWith("phase:");
  const phaseId = isPhase ? view.slice("phase:".length) : null;
  const activeBoard = !isGlobal && !isPhase ? (snapshot.boards[view] ?? null) : null;
  const phaseParent = isPhase
    ? (boards.find((b) => (b.phases ?? []).some((p) => p.id === phaseId)) ?? null)
    : null;
  const activePhase = (phaseParent?.phases ?? []).find((p) => p.id === phaseId) ?? null;

  const lookup: NodeLookup = useMemo(() => {
    const map: NodeLookup = {};
    for (const n of snapshot.nodes) map[n.id] = n;
    return map;
  }, [snapshot.nodes]);

  const baseScopeNodes = useMemo(() => {
    if (isGlobal) return snapshot.nodes;
    if (isPhase) return snapshot.nodes.filter((n) => n.board === "phase" && n.phase === phaseId);
    if (activeBoard) {
      if (activeBoard.layout === "roadmap") {
        const phaseIds = new Set((activeBoard.phases ?? []).map((p) => p.id));
        return snapshot.nodes.filter(
          (n) =>
            n.board === "phase" &&
            n.type === "task" &&
            n.phase !== undefined &&
            phaseIds.has(n.phase),
        );
      }
      return snapshot.nodes.filter((n) => n.board === activeBoard.id);
    }
    return [];
  }, [snapshot.nodes, isGlobal, isPhase, phaseId, activeBoard]);

  const filteredNodes = useMemo(
    () => baseScopeNodes.filter((n) => matchesNode(n, filters)),
    [baseScopeNodes, filters],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: close popovers whenever the view changes
  useEffect(() => {
    setFiltersOpen(false);
    setLegendOpen(false);
  }, [view]);

  useEffect(() => {
    if (!filtersOpen && !legendOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (filtersOpen) {
        const inSelect = Boolean(
          target.closest('[role="listbox"], [data-radix-popper-content-wrapper]'),
        );
        if (
          !inSelect &&
          !filterPanelRef.current?.contains(target) &&
          !filterToggleRef.current?.contains(target)
        ) {
          setFiltersOpen(false);
        }
      }
      if (legendOpen) {
        if (!legendDockRef.current?.contains(target)) setLegendOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== t("ui.escape")) return;
      if (filtersOpen) {
        setFiltersOpen(false);
        filterToggleRef.current?.focus();
      } else if (legendOpen) {
        setLegendOpen(false);
        legendToggleRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [filtersOpen, legendOpen]);
  const filteredIds = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes]);
  const phaseOptions = useMemo(() => {
    if (activeBoard?.layout !== "roadmap") return [];
    return (activeBoard.phases ?? []).map((phase) => ({ value: phase.id, label: phase.name }));
  }, [activeBoard]);

  const nodeOrigin = useCallback(
    (node: PolvNode): { ox: number; oy: number } => {
      if (node.board === "phase") return { ox: 0, oy: 0 };
      const board = snapshot.boards[node.board];
      return { ox: board?.x ?? 0, oy: board?.y ?? 0 };
    },
    [snapshot.boards],
  );

  const handleOpenNode = useCallback(
    (node: PolvNode, event?: React.MouseEvent) => {
      if (tool === "hand") return;
      if (event && (event.shiftKey || event.metaKey || event.ctrlKey)) {
        const cur = useWorkspace.getState().selected;
        selectNodes(cur.includes(node.id) ? cur.filter((id) => id !== node.id) : [...cur, node.id]);
        return;
      }
      selectNodes([node.id]);
      if (node.type === "factory") {
        openFactoryRoom(node.id);
      } else if (node.type === "task") setRoomTaskId(node.id);
      else setFocusId(node.id);
    },
    [tool, selectNodes, setFocusId, setRoomTaskId, openFactoryRoom],
  );

  const handleOpenNodeById = useCallback(
    (id: string) => {
      if (tool === "hand") return;
      const target = lookup[id];
      if (!target) return;
      selectNodes([id]);
      if (target.type === "factory") {
        openFactoryRoom(id);
      } else if (target.type === "task") setRoomTaskId(id);
      else setFocusId(id);
    },
    [tool, lookup, selectNodes, setFocusId, setRoomTaskId, openFactoryRoom],
  );

  const updateNode = useWorkspace((s) => s.updateNode);
  const handleResizeNode = useCallback(
    (id: string, w: number, h: number) => {
      void updateNode(id, { w, h }, false).catch((err) => {
        showToast(err instanceof Error ? err.message : t("error.generic"));
      });
    },
    [updateNode, showToast],
  );

  const handleNewSessionFromSelection = useCallback(() => {
    const chosen = snapshot.nodes.filter((n) => selected.includes(n.id));
    if (!chosen.length) return;
    const scopes = new Set(chosen.map(scopeOfNode));
    if (scopes.size !== 1) {
      showToast(t("ui.selecione-nodes-do-mesmo-board-ou-fase"));
      return;
    }
    const scope = [...scopes][0] ?? null;
    const ids: string[] = [];
    for (const node of chosen) {
      if (node.type === "context" && (node.refs ?? []).length) {
        for (const refId of node.refs ?? []) {
          const ref = snapshot.nodes.find((n) => n.id === refId);
          if (ref && scopeOfNode(ref) === scope && !ids.includes(refId)) ids.push(refId);
        }
      } else if (scopeOfNode(node) === scope && !ids.includes(node.id)) {
        ids.push(node.id);
      }
    }
    const first = chosen[0];
    const base = first.title
      .replace(/^Contexto · /, "")
      .replace(/^Sessão · /, "")
      .slice(0, 96);
    openNewSession({
      step: 1,
      scope,
      contextIds: ids,
      suggestedTitle: t("ui.sessao-v0", { v0: base || t("ui.nova-exploracao") }),
    });
  }, [snapshot.nodes, selected, showToast, openNewSession]);

  const handleOpenBoard = useCallback((id: string) => setView(id), [setView]);
  const handleEditBoard = useCallback((id: string) => setEditBoardId(id), []);
  const handleDeleteBoard = useCallback(
    (boardId: string) => {
      const board = snapshot.boards[boardId];
      if (!board) return;
      const count = snapshot.nodes.filter((n) => {
        if (n.board === boardId) return true;
        return n.board === "phase" && (board.phases ?? []).some((p) => p.id === n.phase);
      }).length;
      openConfirm({
        title: t("ui.excluir-o-board-v0", { v0: board.name }),
        desc: t("ui.o-board-v0-v1-e-as-relacoes-deste-board-", {
          v0: count,
          v1: count === 1 ? "node" : "nodes",
        }),
        detail: t("settings.reset.irreversible"),
        cancelLabel: t("ui.manter-board"),
        confirmLabel: t("board.delete"),
        onConfirm: () => deleteBoard(boardId),
      });
    },
    [snapshot.boards, snapshot.nodes, openConfirm, deleteBoard],
  );

  const requestDeleteNodes = useCallback(
    (ids: string[]) => {
      const state = useWorkspace.getState();
      const nodes = state.snapshot?.nodes ?? [];
      const existing = ids.filter((id) => nodes.some((n) => n.id === id));
      if (!existing.length) return;
      if (existing.length === 1) {
        const node = nodes.find((n) => n.id === existing[0]);
        if (!node) return;
        const copy = DELETE_COPY[node.type] ?? DELETE_COPY.note;
        openConfirm({
          title: t("ui.excluir-v0-v1", { v0: copy.art, v1: node.title }),
          desc: copy.desc,
          detail: t("settings.reset.irreversible"),
          cancelLabel: t("ui.manter-v0", { v0: copy.label }),
          confirmLabel: t("ui.excluir-v0", { v0: copy.label }),
          onConfirm: async () => {
            await deleteNode(node.id);
            showToast(copy.noun);
            requestAnimationFrame(() => document.getElementById("stage")?.focus());
          },
        });
        return;
      }
      openConfirm({
        title: t("ui.excluir-nodes-title", { count: existing.length }),
        desc: t("ui.nodes-selected-delete-desc"),
        detail: t("settings.reset.irreversible"),
        cancelLabel: t("ui.manter-nodes"),
        confirmLabel: t("ui.excluir-nodes-confirm", { count: existing.length }),
        onConfirm: async () => {
          let deleted = 0;
          for (const id of existing) {
            await deleteNode(id);
            deleted += 1;
          }
          showToast(t("ui.nodes-excluidos", { count: deleted }));
          requestAnimationFrame(() => document.getElementById("stage")?.focus());
        },
      });
    },
    [deleteNode, openConfirm, showToast],
  );

  const handleOpenPhase = useCallback((pid: string) => setView(`phase:${pid}`), [setView]);

  const handleNodeContextMenu = useCallback(
    (event: React.MouseEvent, flowNode: FlowNode) => {
      if (flowNode.type !== "polvNode") return;
      const targetId = (flowNode.data as unknown as PolvNodeData).node?.id;
      if (!targetId) return;
      event.preventDefault();
      selectNodes([targetId]);
      const width = 200;
      const height = 92;
      setNodeMenu({
        x: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)),
        y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8)),
        id: targetId,
      });
    },
    [selectNodes],
  );

  useEffect(() => {
    if (!nodeMenu) return;
    const menu = nodeMenuRef.current;
    requestAnimationFrame(() => {
      menu?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    });
    function onPointerDown(event: PointerEvent) {
      if (menu && !menu.contains(event.target as Node)) setNodeMenu(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setNodeMenu(null);
        document.getElementById("stage")?.focus();
      }
    }
    function close() {
      setNodeMenu(null);
    }
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    window.addEventListener("wheel", close, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("wheel", close, true);
    };
  }, [nodeMenu]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: fecha o menu ao trocar de view
  useEffect(() => {
    setNodeMenu(null);
  }, [view]);

  const handleInstantiateFactory = useCallback(async () => {
    const hasUsable = (registry: Record<string, FactoryDetail>) =>
      Object.values(registry).some(
        (detail) => detail.exists && (detail.view?.lines.length ?? 0) > 0,
      );
    const state = useWorkspace.getState();
    if (!hasUsable(state.factoryRegistry)) {
      await state.loadFactoryRegistry();
    }
    if (!hasUsable(useWorkspace.getState().factoryRegistry)) {
      setView("factory");
      return;
    }
    setInstantiateOpen(true);
  }, [setView]);

  const handleAddDeliverable = useCallback(
    async (pid: string) => {
      try {
        const phase = boards.flatMap((b) => b.phases ?? []).find((p) => p.id === pid);
        const count = snapshot.nodes.filter((n) => n.board === "phase" && n.phase === pid).length;
        const id = await createNode({
          kind: "task",
          board: "phase",
          phase: pid,
          title: t("ui.novo-entregavel"),
          x: 34 + (count % 3) * 356,
          y: 148 + Math.floor(count / 3) * 270,
          w: 330,
          h: 236,
        });
        await useWorkspace.getState().updateNode(
          id,
          {
            state: "plan",
            needs: false,
            impediment: null,
            goal: t("ui.descreva-o-resultado-esperado-em-uma-fra"),
            criteria: [{ text: t("ui.definir-o-primeiro-criterio-de-aceite"), checked: false }],
            tags: [t("ui.integracao")],
            tokens: 250,
          },
          false,
        );
        showToast(t("ui.entregavel-adicionado-em-v0", { v0: phase?.name ?? "fase" }));
      } catch (err) {
        showToast(err instanceof Error ? err.message : t("error.generic"));
      }
    },
    [boards, snapshot.nodes, createNode, showToast],
  );

  const handleMoveDeliverable = useCallback(
    async (nodeId: string, phaseId: string) => {
      try {
        await moveDeliverable(nodeId, phaseId);
        showToast(t("ui.entregavel-movido-de-fase"));
      } catch (err) {
        showToast(err instanceof Error ? err.message : t("error.generic"));
      }
    },
    [moveDeliverable, showToast],
  );

  const selectedNodes = useMemo(
    () => selected.map((id) => lookup[id]).filter((n): n is PolvNode => Boolean(n)),
    [selected, lookup],
  );

  const handleCreateContext = useCallback(async () => {
    if (!selectedNodes.length) return;
    const first = selectedNodes[0];
    let scope: string;
    if (activePhase) scope = activePhase.id;
    else if (activeBoard) scope = activeBoard.id;
    else scope = first.board === "phase" ? (first.phase ?? "") : first.board;
    const cx = selectedNodes.reduce((sum, n) => sum + n.x + n.w / 2, 0) / selectedNodes.length;
    const cy = selectedNodes.reduce((sum, n) => sum + n.y + n.h / 2, 0) / selectedNodes.length;
    const sx = Math.max(24, Math.round(cx - 120));
    const sy = Math.max(110, Math.round(cy - 97));
    try {
      await createContextFromSelection(
        selectedNodes.map((n) => n.id),
        scope,
        sx,
        sy,
      );
      showToast(t("toast.contextCreated", { count: selectedNodes.length }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("error.generic"));
    }
  }, [selectedNodes, activePhase, activeBoard, createContextFromSelection, showToast]);

  const baseFlowNodes = useMemo(() => {
    if (isGlobal) return [] as FlowNode[];
    const flow: FlowNode[] = [];
    const makeNodeData = (node: PolvNode): PolvNodeData => ({
      node,
      lookup,
      inGlobal: false,
      onOpen: handleOpenNode,
      onOpenNode: handleOpenNodeById,
      onResize: handleResizeNode,
    });
    const positionOf = (n: PolvNode) => {
      if (n.board === "phase") return { x: n.x, y: n.y };
      const b = snapshot.boards[n.board];
      return { x: (b?.x ?? 0) + n.x, y: (b?.y ?? 0) + n.y };
    };

    if (activeBoard) {
      if (activeBoard.layout === "roadmap") {
        const data: RoadmapNodeData = {
          board: activeBoard,
          nodes: lookup,
          visibleIds: filteredIds,
          inBoardView: true,
          onOpenBoard: handleOpenBoard,
          onEditBoard: handleEditBoard,
          onDeleteBoard: handleDeleteBoard,
          onOpenPhase: handleOpenPhase,
          onAddDeliverable: (pid) => void handleAddDeliverable(pid),
          onMoveDeliverable: (nid, pid) => void handleMoveDeliverable(nid, pid),
        };
        flow.push({
          id: `board-${activeBoard.id}`,
          type: "roadmapBoard",
          position: { x: activeBoard.x, y: activeBoard.y },
          width: activeBoard.w,
          height: activeBoard.h,
          data: data as unknown as Record<string, unknown>,
          draggable: false,
          selectable: false,
          zIndex: -1,
        });
      } else {
        const data: BoardNodeData = {
          board: activeBoard,
          boardIndex: boards.findIndex((b) => b.id === activeBoard.id) + 1,
          nodeCount: baseScopeNodes.length,
          edgeCount: snapshot.edges.filter((e) => e.scope === activeBoard.id).length,
          impedimentCount: baseScopeNodes.filter((n) => n.impediment).length,
          liveSessionCount: baseScopeNodes.filter(
            (n) => n.type === "session" && n.status === "active",
          ).length,
          inBoardView: true,
          onOpenBoard: handleOpenBoard,
          onEditBoard: handleEditBoard,
          onDeleteBoard: handleDeleteBoard,
        };
        flow.push({
          id: `board-${activeBoard.id}`,
          type: "board",
          position: { x: activeBoard.x, y: activeBoard.y },
          width: activeBoard.w,
          height: activeBoard.h,
          data: data as unknown as Record<string, unknown>,
          draggable: false,
          selectable: false,
          zIndex: -1,
        });
        for (const n of filteredNodes) {
          const pos = positionOf(n);
          flow.push({
            id: n.id,
            type: "polvNode",
            position: pos,
            width: n.w,
            height: n.h,
            data: makeNodeData(n) as unknown as Record<string, unknown>,
            selected: selected.includes(n.id),
            draggable: tool === "select",
            zIndex: 2,
          });
        }
      }
    } else if (phaseParent && activePhase) {
      const data: PhaseNodeData = { phase: activePhase, parentBoard: phaseParent };
      flow.push({
        id: `phase-${activePhase.id}`,
        type: "phaseBoard",
        position: { x: 0, y: 0 },
        width: 1120,
        height: 650,
        data: data as unknown as Record<string, unknown>,
        draggable: false,
        selectable: false,
        zIndex: -1,
      });
      for (const n of filteredNodes) {
        flow.push({
          id: n.id,
          type: "polvNode",
          position: { x: n.x, y: n.y },
          width: n.w,
          height: n.h,
          data: makeNodeData(n) as unknown as Record<string, unknown>,
          selected: selected.includes(n.id),
          draggable: tool === "select",
          zIndex: 2,
        });
      }
    }
    return flow;
  }, [
    boards,
    snapshot.boards,
    snapshot.edges,
    lookup,
    filteredNodes,
    filteredIds,
    selected,
    tool,
    isGlobal,
    activeBoard,
    phaseParent,
    activePhase,
    baseScopeNodes,
    handleOpenNode,
    handleOpenNodeById,
    handleResizeNode,
    handleOpenBoard,
    handleEditBoard,
    handleDeleteBoard,
    handleOpenPhase,
    handleAddDeliverable,
    handleMoveDeliverable,
  ]);

  if (baseFlowNodes !== syncedFlowNodes) {
    setSyncedFlowNodes(baseFlowNodes);
    setRfNodes(baseFlowNodes);
  }

  const flowEdges = useMemo(() => {
    const visibleIds = new Set(rfNodes.filter((n) => n.type === "polvNode").map((n) => n.id));
    const edgeScope =
      view === "global"
        ? new Set([...boards.filter((b) => b.layout !== "roadmap").map((b) => b.id), "global"])
        : isPhase
          ? new Set([phaseId ?? ""])
          : activeBoard && activeBoard.layout !== "roadmap"
            ? new Set([activeBoard.id])
            : new Set<string>();
    if (!edgeScope.size) return [] as FlowEdge[];
    const list: FlowEdge[] = [];
    for (const e of snapshot.edges) {
      if (!edgeScope.has(e.scope)) continue;
      if (!relationFilter.includes(e.type)) continue;
      if (!visibleIds.has(e.from) || !visibleIds.has(e.to)) continue;
      const data: PolvEdgeData = { relation: e.type };
      list.push({
        id: e.id,
        source: e.from,
        target: e.to,
        type: "polvRelation",
        data: data as unknown as Record<string, unknown>,
        markerEnd: REL_ARROW[e.type]
          ? { type: MarkerType.ArrowClosed, color: REL_HEX[e.type], width: 14, height: 14 }
          : undefined,
        zIndex: 0,
      });
    }
    return list;
  }, [snapshot.edges, rfNodes, relationFilter, view, boards, isPhase, phaseId, activeBoard]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      const clamped = changes.map((change) => {
        if (change.type !== "position" || !change.position) return change;
        const orig = lookup[change.id];
        if (!orig) return change;
        const origin =
          orig.board === "phase"
            ? { x: 0, y: 0 }
            : {
                x: snapshot.boards[orig.board]?.x ?? 0,
                y: snapshot.boards[orig.board]?.y ?? 0,
              };
        const minX = origin.x - CANVAS_EXTENT;
        const minY = origin.y - CANVAS_EXTENT;
        const maxX = Math.max(minX, origin.x + CANVAS_EXTENT - orig.w);
        const maxY = Math.max(minY, origin.y + CANVAS_EXTENT - orig.h);
        return {
          ...change,
          position: {
            x: Math.min(maxX, Math.max(minX, change.position.x)),
            y: Math.min(maxY, Math.max(minY, change.position.y)),
          },
        };
      });
      setRfNodes((nds) => applyNodeChanges(clamped, nds));
    },
    [lookup, snapshot.boards],
  );

  const onNodeDragStop = useCallback(
    async (_event: unknown, _node: FlowNode, dragged: FlowNode[]) => {
      const moves = dragged
        .filter((n) => n.type === "polvNode")
        .map((n) => {
          const orig = lookup[n.id];
          if (!orig) return null;
          const origin = nodeOrigin(orig);
          const rawX = n.position.x - origin.ox;
          const rawY = n.position.y - origin.oy;
          const maxX = Math.max(-CANVAS_EXTENT, CANVAS_EXTENT - (orig.w ?? 200));
          const maxY = Math.max(-CANVAS_EXTENT, CANVAS_EXTENT - (orig.h ?? 180));
          const x = Math.min(Math.max(-CANVAS_EXTENT, rawX), maxX);
          const y = Math.min(Math.max(-CANVAS_EXTENT, rawY), maxY);
          return { id: n.id, x: Math.round(x), y: Math.round(y) };
        })
        .filter((m): m is { id: string; x: number; y: number } => Boolean(m));
      if (moves.length) {
        try {
          await moveNodes(moves);
        } catch (err) {
          showToast(err instanceof Error ? err.message : t("error.generic"));
        }
      }
    },
    [lookup, nodeOrigin, moveNodes, showToast],
  );

  const createAtCenter = useCallback(
    async (kind: "note" | "task" | "list" | "kanban") => {
      if (busy) return;
      const targetBoard =
        (activeBoard && activeBoard.layout !== "roadmap" ? activeBoard : null) ??
        boards.find((b) => b.layout !== "roadmap");
      if (!targetBoard) return;
      setBusy(true);
      try {
        const defaults: Record<string, { title: string; w: number; h: number }> = {
          note: { title: t("ui.nova-nota"), w: 240, h: 180 },
          task: { title: t("ui.nova-task"), w: 330, h: 236 },
          list: { title: t("ui.nova-lista"), w: 340, h: 360 },
          kanban: { title: t("ui.novo-quadro-kanban"), w: 560, h: 380 },
        };
        const def = defaults[kind];
        const rect = document.querySelector(`.${styles.canvasArea}`)?.getBoundingClientRect();
        const world = screenToFlowPosition({
          x: (rect?.left ?? 400) + (rect?.width ?? 800) / 2,
          y: (rect?.top ?? 200) + (rect?.height ?? 500) / 2,
        });
        const originX = activePhase ? 0 : targetBoard.x;
        const originY = activePhase ? 0 : targetBoard.y;
        const x = Math.round(world.x - originX - def.w / 2);
        const y = Math.round(world.y - originY - def.h / 2);
        const scope = activePhase ? activePhase.id : targetBoard.id;
        const siblings = snapshot.nodes.filter((n) =>
          scope === activePhase?.id
            ? n.board === "phase" && n.phase === scope
            : n.board === targetBoard.id,
        );
        const margin = 16;
        const fits = (px: number, py: number) =>
          siblings.every(
            (n) =>
              px + def.w + margin <= n.x ||
              n.x + n.w + margin <= px ||
              py + def.h + margin <= n.y ||
              n.y + n.h + margin <= py,
          );
        const minX = -CANVAS_EXTENT;
        const minY = -CANVAS_EXTENT;
        const maxX = Math.max(minX, CANVAS_EXTENT - def.w);
        const maxY = Math.max(minY, CANVAS_EXTENT - def.h);
        const clampX = (value: number) => Math.min(Math.max(minX, value), maxX);
        const clampY = (value: number) => Math.min(Math.max(minY, value), maxY);
        let fx = Math.round(clampX(x));
        let fy = Math.round(clampY(y));
        if (!fits(fx, fy)) {
          const step = 16;
          const maxRadius = 1024;
          const baseX = fx;
          const baseY = fy;
          let best: [number, number] | null = null;
          let bestDistance = Number.POSITIVE_INFINITY;
          for (let radius = step; radius <= maxRadius && !best; radius += step) {
            const candidates: [number, number][] = [];
            for (let offset = -radius; offset <= radius; offset += step) {
              candidates.push([baseX + offset, baseY - radius]);
              candidates.push([baseX + offset, baseY + radius]);
              if (Math.abs(offset) < radius) {
                candidates.push([baseX - radius, baseY + offset]);
                candidates.push([baseX + radius, baseY + offset]);
              }
            }
            for (const [px, py] of candidates) {
              if (px < minX || px > maxX || py < minY || py > maxY) continue;
              if (!fits(px, py)) continue;
              const distance = (px - x) ** 2 + (py - y) ** 2;
              if (distance < bestDistance) {
                bestDistance = distance;
                best = [px, py];
              }
            }
          }
          if (best) {
            fx = best[0];
            fy = best[1];
          }
        }
        const nodeId = await createNode({
          kind,
          board: activePhase ? "phase" : targetBoard.id,
          phase: activePhase ? activePhase.id : null,
          title: def.title,
          x: fx,
          y: fy,
          w: def.w,
          h: def.h,
        });
        if (kind === "task") {
          await useWorkspace.getState().updateNode(
            nodeId,
            {
              state: "plan",
              needs: false,
              impediment: null,
              goal: t("ui.descreva-o-resultado-esperado-em-uma-fra"),
              criteria: [{ text: t("ui.definir-o-primeiro-criterio-de-aceite"), checked: false }],
              tags: [],
            },
            false,
          );
          showToast(t("toast.taskCreated"));
          setPendingFocusNode(null);
          setRoomTaskId(nodeId);
        } else {
          if (kind === "note") showToast(t("toast.noteCreated"));
          if (kind === "list") showToast(t("toast.listCreated"));
          if (kind === "kanban") showToast(t("toast.kanbanCreated"));
          setPendingFocusNode(nodeId);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : t("error.generic"));
      } finally {
        setBusy(false);
      }
    },
    [
      busy,
      activeBoard,
      activePhase,
      boards,
      snapshot.nodes,
      createNode,
      showToast,
      screenToFlowPosition,
      setPendingFocusNode,
      setRoomTaskId,
    ],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run after canvas nodes mount
  useEffect(() => {
    if (!pendingFocusNode) return;
    const id = pendingFocusNode;
    const timer = window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(
        t("ui.data-node-id-v0", { v0: CSS.escape(id) }),
      );
      if (el) {
        el.focus({ preventScroll: true });
        setPendingFocusNode(null);
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [pendingFocusNode, setPendingFocusNode, rfNodes]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.closest(t("ui.input-textarea-select-contenteditable-tr")) ||
          target.getAttribute("role") === "textbox")
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        const current = useWorkspace.getState();
        if (current.selected.length) {
          e.preventDefault();
          requestDeleteNodes(current.selected);
          return;
        }
      }
      if (e.key === "v" || e.key === "V") {
        setTool("select");
      } else if (e.key === "h" || e.key === "H") {
        setTool(useWorkspace.getState().tool === "hand" ? "select" : "hand");
      } else if (e.key === "n" || e.key === "N") {
        void createAtCenter("note");
      } else if (e.key === "t" || e.key === "T") {
        void createAtCenter("task");
      } else if (e.key === "+" || e.key === "=") {
        void zoomIn({ duration: 0 });
      } else if (e.key === "-") {
        void zoomOut({ duration: 0 });
      } else if (e.key === "0") {
        void zoomTo(1, { duration: 0 });
      } else if (e.key === t("ui.escape")) {
        clearSelection();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setTool, zoomIn, zoomOut, zoomTo, clearSelection, createAtCenter, requestDeleteNodes]);

  const applyCanvasFit = useCallback(() => {
    const el = canvasAreaRef.current;
    if (!el) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    if (!width || !height) return;
    if (isGlobal) {
      void fitView({ padding: 0.06, duration: 0 });
      return;
    }
    let bounds: { x: number; y: number; w: number; h: number } | null = null;
    if (activeBoard) {
      const bx = activeBoard.x;
      const by = activeBoard.y;
      let minX = bx;
      let minY = by;
      let maxX = bx + activeBoard.w;
      let maxY = by + activeBoard.h;
      if (activeBoard.layout !== "roadmap") {
        for (const n of snapshot.nodes) {
          if (n.board !== activeBoard.id) continue;
          minX = Math.min(minX, bx + n.x);
          minY = Math.min(minY, by + n.y);
          maxX = Math.max(maxX, bx + n.x + n.w);
          maxY = Math.max(maxY, by + n.y + n.h);
        }
      }
      bounds = {
        x: minX,
        y: minY,
        w: Math.max(1, maxX - minX),
        h: Math.max(1, maxY - minY),
      };
    } else if (activePhase) {
      let minX = 0;
      let minY = 0;
      let maxX = 1120;
      let maxY = 650;
      for (const n of snapshot.nodes) {
        if (n.board !== "phase" || n.phase !== activePhase.id) continue;
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.w);
        maxY = Math.max(maxY, n.y + n.h);
      }
      bounds = {
        x: minX,
        y: minY,
        w: Math.max(1, maxX - minX),
        h: Math.max(1, maxY - minY),
      };
    }
    if (!bounds) return;
    const padX = isGlobal ? 28 : 40;
    const padTop = isGlobal ? 32 : 24;
    const padBottom = isGlobal ? 32 : 88;
    let z = Math.max(
      0.15,
      Math.min(
        1.28,
        Math.min((width - padX * 2) / bounds.w, (height - padTop - padBottom) / bounds.h),
      ),
    );
    let x: number;
    let y: number;
    if (typeof window !== "undefined" && window.innerWidth < 640 && !isGlobal) {
      z = Math.min(0.8, Math.max(z, 0.64));
      x = 14 - bounds.x * z;
      y =
        bounds.h * z <= height - 100
          ? (height - 100 - bounds.h * z) / 2 + 12 - bounds.y * z
          : 14 - bounds.y * z;
    } else {
      x = (width - bounds.w * z) / 2 - bounds.x * z;
      y = padTop + Math.max(0, (height - padTop - padBottom - bounds.h * z) / 2) - bounds.y * z;
    }
    void setViewport({ x, y, zoom: z }, { duration: 0 });
  }, [activeBoard, activePhase, fitView, isGlobal, setViewport, snapshot.nodes]);

  const fitKey = `${view}:${boards.length}:${activeBoard?.x ?? ""}:${activeBoard?.y ?? ""}:${activeBoard?.w ?? ""}:${activeBoard?.h ?? ""}:${phaseId ?? ""}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: fitKey triggers refits when the view or board geometry changes
  useEffect(() => {
    if (!fitReady) return;
    const frame = requestAnimationFrame(() => applyCanvasFit());
    return () => cancelAnimationFrame(frame);
  }, [fitReady, fitKey, applyCanvasFit]);

  const emptyBoard = activeBoard && activeBoard.layout !== "roadmap" && baseScopeNodes.length === 0;
  const hasBoards = boards.length > 0;
  const availableTags = useMemo(() => {
    const tags = new Set<string>();
    for (const n of baseScopeNodes)
      for (const tag of n.tags ?? []) if (tag !== "nota") tags.add(tag);
    return [...tags];
  }, [baseScopeNodes]);
  const typeOptions = useMemo(() => {
    const types = new Set<NodeType>();
    for (const n of baseScopeNodes) types.add(n.type);
    return [...types];
  }, [baseScopeNodes]);

  if (!hasBoards) return null;
  if (isPhase && !activePhase) return null;

  if (isGlobal) {
    return (
      <main id="stage" tabIndex={-1} className={styles.canvasShell}>
        <GlobalOverview />
      </main>
    );
  }

  const activeFilterCount = [
    filters.quick !== "all",
    Boolean(filters.tag),
    filters.type !== "all",
    filters.phase !== "all",
  ].filter(Boolean).length;
  const defaultFilter = isDefaultFilter(filters);
  const tagsRanked = [...availableTags]
    .sort((a, b) => {
      const ca = baseScopeNodes.filter((n) => (n.tags ?? []).includes(a)).length;
      const cb = baseScopeNodes.filter((n) => (n.tags ?? []).includes(b)).length;
      return cb - ca;
    })
    .slice(0, 4);
  const visibleTags =
    filters.tag && !tagsRanked.includes(filters.tag) ? [...tagsRanked, filters.tag] : tagsRanked;
  const nodeCountLabel = defaultFilter
    ? filteredNodes.length === 1
      ? t("canvas.nodesCountOne", { count: filteredNodes.length })
      : t("canvas.nodesCount", { count: filteredNodes.length })
    : t("canvas.nodesCountOf", {
        count: filteredNodes.length,
        total: baseScopeNodes.length,
      });

  return (
    <main id="stage" tabIndex={-1} className={styles.canvasShell}>
      <section
        className={`${styles.filterBar} ${filtersOpen ? styles.filterBarOpen : styles.filterBarCollapsed}`}
        aria-label={t("canvas.filtersRegion")}
      >
        {!filtersOpen ? (
          <>
            <button
              ref={filterToggleRef}
              type="button"
              className={styles.filterToggle}
              aria-expanded="false"
              aria-controls="filterPanel"
              onClick={() => setFiltersOpen(true)}
            >
              <Icon name="filter" size={14} />
              {t("canvas.filters")}
              {activeFilterCount > 0 ? (
                <span className={styles.filterBadge}>{activeFilterCount}</span>
              ) : null}
            </button>
            {!defaultFilter ? (
              <button
                type="button"
                className={styles.filterActiveReset}
                aria-label={t("canvas.clearFilters")}
                title={t("canvas.clearFilters")}
                onClick={() => clearFilter()}
              >
                <Icon name="close" size={14} />
              </button>
            ) : null}
          </>
        ) : (
          <fieldset
            ref={filterPanelRef}
            id="filterPanel"
            className={styles.filterPanel}
            aria-label={t("canvas.filtersRegion")}
          >
            <div className={styles.filterPanelHead}>
              <strong>{t("canvas.filters")}</strong>
              <span className={styles.filterCountPanel}>{nodeCountLabel}</span>
              <button
                type="button"
                className="iconBtn"
                aria-label={t("canvas.closeFilters")}
                title={t("canvas.closeFilters")}
                onClick={() => {
                  setFiltersOpen(false);
                  filterToggleRef.current?.focus();
                }}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            <div className={styles.filterPanelBody}>
              <fieldset className={styles.filterChips} aria-label={t("ui.filtros-rapidos")}>
                {QUICK_FILTERS.map((qf) => {
                  const count =
                    qf.value === "all"
                      ? baseScopeNodes.length
                      : countQuick(baseScopeNodes, filters, qf.value);
                  return (
                    <button
                      key={qf.value}
                      type="button"
                      className={`${styles.filterChip} ${filters.quick === qf.value ? styles.active : ""}`}
                      aria-pressed={filters.quick === qf.value}
                      onClick={() => setFilter({ quick: qf.value })}
                    >
                      {qf.label}
                      {qf.value !== "all" ? (
                        <span className={styles.chipCount}>{count}</span>
                      ) : null}
                    </button>
                  );
                })}
              </fieldset>
              {visibleTags.length > 0 ? (
                <fieldset className={styles.filterTagGroup} aria-label={t("canvas.filterTag")}>
                  {visibleTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={styles.filterTagChip}
                      aria-pressed={filters.tag === tag}
                      onClick={() => setFilter({ tag: filters.tag === tag ? null : tag })}
                    >
                      # {tag}
                    </button>
                  ))}
                </fieldset>
              ) : null}
              <Select
                size="sm"
                className={`${styles.filterSelect} ${styles.tagFilter}`}
                label={t("ui.filtrar-por-tag")}
                value={filters.tag ?? "all"}
                onChange={(v) => setFilter({ tag: v === "all" ? null : v })}
                options={[
                  { value: "all", label: t("ui.todas-as-tags") },
                  ...availableTags.map((tag) => ({ value: tag, label: tag })),
                ]}
              />
              <Select
                size="sm"
                className={styles.filterSelect}
                label={t("ui.filtrar-por-tipo-de-node")}
                value={filters.type}
                onChange={(v) => setFilter({ type: v })}
                options={[
                  { value: "all", label: t("ui.todos-os-tipos") },
                  ...typeOptions.map((type) => ({ value: type, label: NODE_LABEL[type] })),
                ]}
              />
              {phaseOptions.length > 0 ? (
                <Select
                  size="sm"
                  className={styles.filterSelect}
                  label={t("ui.filtrar-por-fase")}
                  value={filters.phase}
                  onChange={(v) => setFilter({ phase: v })}
                  options={[{ value: "all", label: t("ui.todas-as-fases") }, ...phaseOptions]}
                />
              ) : null}
              <div className={styles.filterRight}>
                {!defaultFilter ? (
                  <button type="button" className="btn ghost sm" onClick={() => clearFilter()}>
                    {t("common.clear")}
                  </button>
                ) : null}
              </div>
            </div>
          </fieldset>
        )}
      </section>

      <div
        ref={canvasAreaRef}
        className={`${styles.canvasArea} ${tool === "hand" ? styles.hand : ""}`}
        data-view={view}
      >
        <ReactFlow
          nodes={rfNodes}
          edges={flowEdges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={onNodesChange}
          onNodeDragStop={onNodeDragStop}
          onNodeContextMenu={handleNodeContextMenu}
          onPaneClick={() => {
            clearSelection();
            setNodeMenu(null);
          }}
          nodesConnectable={false}
          elementsSelectable={false}
          nodesDraggable={tool === "select"}
          panOnDrag={tool === "hand" ? true : [1, 2]}
          selectionOnDrag={false}
          zoomOnDoubleClick={false}
          minZoom={0.15}
          maxZoom={2.5}
          fitView={isGlobal}
          defaultViewport={{
            x: 14 - (activeBoard?.x ?? 0) * 0.64,
            y: 34 - (activeBoard?.y ?? 0) * 0.64,
            zoom: 0.64,
          }}
          fitViewOptions={{ padding: 0.06, maxZoom: 1 }}
          onInit={() => setFitReady((tick) => tick + 1)}
          connectionLineType={"default" as ConnectionLineType}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={18}
            size={1.1}
            color="rgba(42, 27, 56, 0.16)"
          />
        </ReactFlow>

        {emptyBoard ? (
          <div className={styles.emptyBoardOverlay}>
            <div className="emptyState" style={{ margin: "0 auto", padding: 18 }}>
              <span className="emptyIcon">
                <Icon name="note" size={22} />
              </span>
              <h2>{t("onboarding.emptyBoardTitle")}</h2>
              <p>{t("onboarding.emptyBoardBody")}</p>
              <div className="formActions" style={{ justifyContent: "center", marginTop: 12 }}>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    void firstNote(activeBoard.id).then(() =>
                      showToast(t("toast.firstNoteCreated")),
                    );
                  }}
                >
                  {t("onboarding.firstNote")}
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => void createAtCenter("task")}
                >
                  <Icon name="checkSquare" size={14} />
                  {t("canvas.newTask")}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {selected.length > 0 && !focusId && !roomTaskId ? (
          <div className={styles.selectionBar} role="toolbar" aria-label={t("ui.selecao")}>
            <span className={styles.selectionCount}>
              {selected.length === 1
                ? t("selection.countOne", { count: selected.length })
                : t("selection.count", { count: selected.length })}
            </span>
            <button
              type="button"
              className="btn secondary sm"
              onClick={handleNewSessionFromSelection}
            >
              <Icon name="sparkle" size={13} />
              {t("selection.newSession")}
            </button>
            <button
              type="button"
              className="btn secondary sm"
              onClick={() => void handleCreateContext()}
            >
              <Icon name="context" size={13} />
              {t("selection.createContext")}
            </button>
            <button
              type="button"
              className="btn secondary sm"
              disabled={selectedNodes.length < 2}
              title={selectedNodes.length < 2 ? t("ui.selecione-pelo-menos-2-nodes") : undefined}
              onClick={() => setRelationOpen(true)}
            >
              <Icon name="link" size={13} />
              {t("selection.relate")}
            </button>
            <button
              type="button"
              className={`btn ghost sm ${styles.selectionDelete}`}
              title={t("selection.deleteHint")}
              onClick={() => requestDeleteNodes(selected)}
            >
              <Icon name="trash" size={13} />
              {t("selection.delete")}
            </button>
            <button type="button" className="btn ghost sm" onClick={() => clearSelection()}>
              {t("selection.clear")}
            </button>
          </div>
        ) : null}

        {nodeMenu ? (
          <div
            ref={nodeMenuRef}
            className={styles.nodeMenu}
            role="menu"
            aria-label={t("canvas.nodeMenu")}
            style={{ left: nodeMenu.x, top: nodeMenu.y }}
            onKeyDown={(event) => {
              const items = Array.from(
                nodeMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
              );
              const index = items.indexOf(document.activeElement as HTMLButtonElement);
              if (event.key === "ArrowDown") {
                event.preventDefault();
                items[(index + 1) % items.length]?.focus();
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                items[(index - 1 + items.length) % items.length]?.focus();
              } else if (event.key === "Home") {
                event.preventDefault();
                items[0]?.focus();
              } else if (event.key === "End") {
                event.preventDefault();
                items[items.length - 1]?.focus();
              }
            }}
          >
            <button
              type="button"
              role="menuitem"
              className={styles.nodeMenuItem}
              onClick={() => {
                const id = nodeMenu.id;
                setNodeMenu(null);
                handleOpenNodeById(id);
              }}
            >
              <Icon name="arrowUpRight" size={14} />
              {t("canvas.openNode")}
            </button>
            <button
              type="button"
              role="menuitem"
              className={`${styles.nodeMenuItem} ${styles.nodeMenuItemDanger}`}
              onClick={() => {
                const id = nodeMenu.id;
                setNodeMenu(null);
                requestDeleteNodes([id]);
              }}
            >
              <Icon name="trash" size={14} />
              {t("canvas.deleteNode")}
            </button>
          </div>
        ) : null}

        {relationOpen ? (
          <RelationDialog
            open={relationOpen}
            onOpenChange={setRelationOpen}
            nodes={selectedNodes}
            initialFrom={selectedNodes[0]?.id}
            initialTo={selectedNodes[1]?.id ?? selectedNodes[0]?.id}
          />
        ) : null}

        {instantiateOpen ? (
          <FactoryInstantiateDialog
            defaultBoardId={activeBoard && activeBoard.layout !== "roadmap" ? activeBoard.id : null}
            onClose={() => setInstantiateOpen(false)}
          />
        ) : null}

        {editBoardId && snapshot.boards[editBoardId] ? (
          <FirstBoardDialog
            open
            board={snapshot.boards[editBoardId]}
            onOpenChange={(open) => {
              if (!open) setEditBoardId(null);
            }}
          />
        ) : null}

        <div className={styles.canvasBottom}>
          <div className={styles.legendDock} ref={legendDockRef}>
            {legendOpen ? (
              <fieldset className={styles.legendPopover} aria-label={t("canvas.legend")}>
                {RELATION_FILTER_ORDER.map((rel) => {
                  const pressed = relationFilter.includes(rel);
                  return (
                    <button
                      key={rel}
                      type="button"
                      className={styles.legendItem}
                      aria-pressed={pressed}
                      onClick={() => toggleRelation(rel)}
                    >
                      <span
                        className={`${styles.legendLine} ${styles[rel] ?? ""}`}
                        aria-hidden="true"
                      />
                      {REL_LABEL[rel]}
                    </button>
                  );
                })}
              </fieldset>
            ) : null}
            <button
              ref={legendToggleRef}
              type="button"
              className={styles.legendToggle}
              aria-expanded={legendOpen}
              onClick={() => setLegendOpen((open) => !open)}
            >
              <Icon name="link" size={14} />
              {t("canvas.legendToggle")}
            </button>
          </div>

          <div
            className={styles.toolDock}
            role="toolbar"
            aria-label={t("ui.ferramentas-do-canvas")}
          >
            <button
              type="button"
              className={styles.toolBtn}
              aria-label={t("canvas.select")}
              aria-pressed={tool === "select"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTool("select")}
            >
              <Icon name="cursor" size={17} />
            </button>
            <button
              type="button"
              className={styles.toolBtn}
              aria-label={t("canvas.hand")}
              aria-pressed={tool === "hand"}
              title={t("canvas.handHint")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTool("hand")}
            >
              <Icon name="hand" size={17} />
            </button>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  className={`${styles.toolBtn} ${styles.newMenuTrigger}`}
                  aria-label={t("canvas.newNode")}
                  onMouseDown={(e) => e.preventDefault()}
                >
                  <Icon name="plus" size={17} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className={styles.newMenuContent}
                  sideOffset={8}
                  align="start"
                >
                  <DropdownMenu.Item
                    className={styles.newMenuItem}
                    onSelect={() => void createAtCenter("note")}
                  >
                    <Icon name="note" size={15} />
                    {t("canvas.newNote")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className={`${styles.newMenuItem} ${styles.newMenuAccent}`}
                    onSelect={() => void createAtCenter("task")}
                  >
                    <Icon name="checkSquare" size={15} />
                    {t("canvas.newTask")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator className={styles.newMenuSeparator} />
                  <DropdownMenu.Item
                    className={styles.newMenuItem}
                    onSelect={() => void createAtCenter("list")}
                  >
                    <Icon name="listCheck" size={15} />
                    {t("canvas.newList")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className={styles.newMenuItem}
                    onSelect={() => void createAtCenter("kanban")}
                  >
                    <Icon name="kanban" size={15} />
                    {t("canvas.newKanban")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator className={styles.newMenuSeparator} />
                  <DropdownMenu.Item
                    className={styles.newMenuItem}
                    onSelect={() => openNewSession()}
                  >
                    <Icon name="sparkle" size={15} />
                    {t("shell.newSession")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className={styles.newMenuItem}
                    onSelect={() => void handleInstantiateFactory()}
                  >
                    <Icon name="layers" size={15} />
                    {t("canvas.instantiateFactory")}
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>

          <fieldset className={styles.zoomDock} aria-label={t("ui.zoom")}>
            <button
              type="button"
              className={styles.toolBtn}
              aria-label={t("canvas.zoomOut")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void zoomOut({ duration: 0 })}
            >
              <Icon name="minus" size={15} />
            </button>
            <span className={styles.zoomValue} aria-live="polite">
              {Math.round(viewport.zoom * 100)}%
            </span>
            <button
              type="button"
              className={styles.toolBtn}
              aria-label={t("canvas.zoomIn")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void zoomIn({ duration: 0 })}
            >
              <Icon name="plus" size={15} />
            </button>
            <button
              type="button"
              className={styles.toolBtn}
              aria-label={t("canvas.fit")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCanvasFit()}
            >
              <Icon name="fit" size={16} />
            </button>
          </fieldset>
        </div>
      </div>
    </main>
  );
}

export function CanvasView() {
  return (
    <ReactFlowProvider>
      <BoardCanvasInner />
    </ReactFlowProvider>
  );
}
