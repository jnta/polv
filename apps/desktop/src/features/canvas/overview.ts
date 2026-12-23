import type { Board, PolvNode, WorkspaceSnapshot } from "../../lib/types";

export interface OverviewBoardSummary {
  board: Board;
  items: PolvNode[];
  tasks: PolvNode[];
  done: number;
  blocked: number;
  needs: number;
  live: number;
  progressPct: number;
  countText: string;
  score: number;
}

export interface GlobalOverviewModel {
  totalAttention: number;
  attention: PolvNode[];
  boards: OverviewBoardSummary[];
}

export function isAttentionNode(node: PolvNode): boolean {
  if (node.type === "task") {
    return node.state !== "done" && Boolean(node.needs || node.impediment);
  }
  if (node.type === "approval") return node.state === "pending";
  return false;
}

export function boardItems(board: Board, nodes: PolvNode[]): PolvNode[] {
  if (board.layout === "roadmap") {
    const phaseIds = new Set((board.phases ?? []).map((phase) => phase.id));
    return nodes.filter(
      (node) => node.board === "phase" && Boolean(node.phase) && phaseIds.has(node.phase ?? ""),
    );
  }
  return nodes.filter((node) => node.board === board.id && !node.phase);
}

export function buildGlobalOverview(snapshot: WorkspaceSnapshot): GlobalOverviewModel {
  const nodes = snapshot.nodes;
  const attention = nodes.filter(isAttentionNode);
  const boards = Object.values(snapshot.boards)
    .map((board) => {
      const items = boardItems(board, nodes);
      const tasks = items.filter((node) => node.type === "task");
      const done = tasks.filter((node) => node.state === "done").length;
      const blocked = items.filter((node) => Boolean(node.impediment)).length;
      const needs = items.filter(isAttentionNode).length;
      const live = items.filter(
        (node) => node.type === "session" && node.status === "active",
      ).length;
      const countText =
        board.layout === "roadmap"
          ? `${(board.phases ?? []).length} fases · ${tasks.length} entregáveis`
          : `${tasks.length} tasks · ${items.length} nodes`;
      return {
        board,
        items,
        tasks,
        done,
        blocked,
        needs,
        live,
        progressPct: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
        countText,
        score: needs * 10 + blocked * 5 + live,
      };
    })
    .sort((a, b) => b.score - a.score || a.board.x - b.board.x);

  return { totalAttention: attention.length, attention, boards };
}
