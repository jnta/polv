import { describe, expect, it } from "vitest";
import type { Board, PolvNode, WorkspaceSnapshot } from "../../lib/types";
import { boardItems, buildGlobalOverview, isAttentionNode } from "./overview";

function board(partial: Partial<Board>): Board {
  return {
    id: "b",
    name: "Board",
    kind: "Projeto",
    desc: "",
    x: 0,
    y: 0,
    w: 1160,
    h: 720,
    color: "mauve",
    letter: "B",
    layout: "canvas",
    ...partial,
  };
}

function node(partial: Partial<PolvNode>): PolvNode {
  return {
    id: partial.id ?? "n",
    board: partial.board ?? "b",
    type: partial.type ?? "task",
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    title: "T",
    version: 1,
    tokens: 0,
    tags: [],
    ...partial,
  };
}

function snapshot(boards: Board[], nodes: PolvNode[]): WorkspaceSnapshot {
  return {
    workspaceName: "W",
    onboarded: true,
    boards: Object.fromEntries(boards.map((item) => [item.id, item])),
    nodes,
    edges: [],
    preferences: {},
  } as WorkspaceSnapshot;
}

describe("global overview", () => {
  it("collects attention tasks and pending approvals only", () => {
    expect(isAttentionNode(node({ type: "task", state: "run", needs: true }))).toBe(true);
    expect(isAttentionNode(node({ type: "task", state: "done", needs: true }))).toBe(false);
    expect(isAttentionNode(node({ type: "task", state: "run", impediment: "API" }))).toBe(true);
    expect(isAttentionNode(node({ type: "approval", state: "pending" }))).toBe(true);
    expect(isAttentionNode(node({ type: "approval", state: "approved" }))).toBe(false);
    expect(isAttentionNode(node({ type: "note" }))).toBe(false);
  });

  it("orders boards by attention score and computes real counts", () => {
    const roadmap = board({
      id: "r",
      name: "Roadmap",
      layout: "roadmap",
      x: 20,
      phases: [
        { id: "p1", label: "Fase 01", name: "Fase 1", goal: "" },
        { id: "p2", label: "Fase 02", name: "Fase 2", goal: "" },
      ],
    });
    const checkout = board({ id: "c", name: "Checkout", x: 40 });
    const model = buildGlobalOverview(
      snapshot(
        [checkout, roadmap],
        [
          node({ id: "t1", board: "c", state: "review", needs: true }),
          node({ id: "t2", board: "c", state: "done" }),
          node({ id: "t3", board: "c", state: "run", impediment: "API" }),
          node({ id: "s1", board: "c", type: "session", status: "active" }),
          node({ id: "p-t1", board: "phase", phase: "p1", state: "done" }),
          node({ id: "p-t2", board: "phase", phase: "p2", state: "plan" }),
          node({ id: "p-n1", board: "phase", phase: "p1", type: "note" }),
          node({ id: "a1", board: "c", type: "approval", state: "pending" }),
          node({ id: "x", board: "other", type: "task", needs: true }),
        ],
      ),
    );

    expect(model.totalAttention).toBe(4);
    // checkout: needs 3*10 + blocked 1*5 + live 1 = 36; roadmap: needs 0, blocked 0 = 0
    expect(model.boards.map((item) => item.board.id)).toEqual(["c", "r"]);
    const card = model.boards[0];
    expect(card.done).toBe(1);
    expect(card.tasks).toHaveLength(3);
    expect(card.blocked).toBe(1);
    expect(card.needs).toBe(3);
    expect(card.live).toBe(1);
    expect(card.progressPct).toBe(33);
    expect(card.countText).toBe("3 tasks · 5 nodes");
    const roadmapCard = model.boards[1];
    expect(roadmapCard.tasks).toHaveLength(2);
    expect(roadmapCard.done).toBe(1);
    expect(roadmapCard.progressPct).toBe(50);
    expect(roadmapCard.countText).toBe("2 fases · 2 entregáveis");
    expect(roadmapCard.items).toHaveLength(3);
  });

  it("keeps phase nodes scoped to their board phases", () => {
    const list = board({ layout: "roadmap", phases: [] });
    expect(boardItems(list, [])).toEqual([]);
    const roadmap = board({
      layout: "roadmap",
      phases: [{ id: "p1", label: "F1", name: "F1", goal: "" }],
    });
    const nodes = [
      node({ id: "a", board: "phase", phase: "p1" }),
      node({ id: "b", board: "phase", phase: "p2" }),
      node({ id: "c", board: "x" }),
    ];
    expect(boardItems(roadmap, nodes).map((item) => item.id)).toEqual(["a"]);
  });
});
