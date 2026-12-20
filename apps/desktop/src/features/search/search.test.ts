import { beforeEach, describe, expect, it } from "vitest";
import type { Board, PolvNode, WorkspaceSnapshot } from "../../lib/types";
import {
  boardFilterOptions,
  boardLabel,
  buildSnippet,
  clearSearchRecents,
  filterSearchResults,
  getSearchRecents,
  normalizeSearch,
  resultMeta,
  saveSearchRecent,
  scopeOfNode,
} from "./search";

function node(partial: Partial<PolvNode>): PolvNode {
  return {
    id: partial.id ?? "n",
    board: partial.board ?? "b",
    type: partial.type ?? "note",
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

const baseBoard = (id: string, name: string, y: number, extra: Partial<Board> = {}): Board => ({
  id,
  name,
  kind: "Projeto",
  desc: "",
  x: 0,
  y,
  w: 1000,
  h: 700,
  color: "mauve",
  letter: name.charAt(0),
  layout: "canvas",
  ...extra,
});

const snapshot: WorkspaceSnapshot = {
  workspaceName: "Teste",
  onboarded: true,
  boards: {
    checkout: baseBoard("checkout", "Checkout", 0),
    roadmap: baseBoard("roadmap", "Roadmap de integrações", 900, {
      layout: "roadmap",
      phases: [
        { id: "foundation", label: "Fase 01", name: "Fundação", goal: "Base" },
        { id: "integrations", label: "Fase 02", name: "Integrações", goal: "APIs" },
      ],
    }),
  },
  nodes: [
    node({ id: "note", board: "checkout", type: "note", title: "Pesquisa", text: "Frete caro" }),
    node({ id: "doc", board: "checkout", type: "document", title: "PRD", body: "Cotação" }),
    node({
      id: "session",
      board: "checkout",
      type: "session",
      title: "Sessão",
      snapshot: { note: 1 },
    }),
    node({
      id: "rm-contracts",
      board: "phase",
      phase: "foundation",
      type: "task",
      title: "Contratos de webhook",
    }),
    node({
      id: "rm-idempotency",
      board: "phase",
      phase: "foundation",
      type: "task",
      title: "Modelo de idempotência",
    }),
  ],
  edges: [],
  preferences: {},
};

describe("search helpers", () => {
  beforeEach(() => clearSearchRecents());

  it("normalizes accents and case", () => {
    expect(normalizeSearch("COTAÇÃO Ção")).toBe("cotacao cao");
  });

  it("filters by type and board/phase intersection", () => {
    const ids = ["note", "rm-contracts", "rm-idempotency", "doc", "session"];
    expect(filterSearchResults(ids, snapshot, "task", "foundation").map((n) => n.id)).toEqual([
      "rm-contracts",
      "rm-idempotency",
    ]);
    expect(filterSearchResults(ids, snapshot, "note", "all").map((n) => n.id)).toEqual(["note"]);
    expect(filterSearchResults(ids, snapshot, "task", "checkout")).toEqual([]);
    expect(scopeOfNode(snapshot.nodes[3])).toBe("foundation");
    expect(boardLabel(snapshot.nodes[3], snapshot)).toBe("Roadmap · Fundação");
    expect(boardFilterOptions(snapshot).some((o) => o.value === "foundation")).toBe(true);
  });

  it("builds a snippet with match from body and snapshot meta", () => {
    const note = snapshot.nodes[0];
    const snippet = buildSnippet(note, snapshot, "frete");
    expect(snippet).not.toBeNull();
    expect(normalizeSearch(snippet?.match ?? "")).toBe("frete");
    const session = snapshot.nodes[2];
    expect(resultMeta(session, snapshot)).toContain("snapshot ativo");
    expect(resultMeta(session, snapshot)).toContain("Checkout · snapshot ativo");
    expect(buildSnippet(note, snapshot, "frete caro")?.match).toBe("Frete caro");
  });

  it("stores up to five unique recents case/accent-insensitively", () => {
    saveSearchRecent("cotação");
    saveSearchRecent("COTACAO");
    for (const q of ["a", "b", "c", "d", "e"]) saveSearchRecent(q);
    expect(getSearchRecents()).toHaveLength(5);
    expect(getSearchRecents()[0]).toBe("e");
    clearSearchRecents();
    expect(getSearchRecents()).toEqual([]);
  });
});
