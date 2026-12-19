import { describe, expect, it } from "vitest";
import type { PolvNode } from "../../lib/types";
import { countQuick, filterLabel, matchesNode, matchesPartial } from "./filters";

function node(partial: Partial<PolvNode>): PolvNode {
  return {
    id: partial.id ?? "n",
    board: "b",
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

const nodes: PolvNode[] = [
  node({ id: "1", type: "task", state: "plan", tags: ["checkout"], phase: "foundation" }),
  node({ id: "2", type: "task", state: "run", needs: true, tags: ["checkout", "frete"] }),
  node({ id: "3", type: "task", state: "review", impediment: "API", tags: ["frete"] }),
  node({ id: "4", type: "task", state: "done", tags: [] }),
  node({ id: "5", type: "approval", state: "approved", tags: ["checkout"] }),
  node({ id: "6", type: "session", status: "active", tags: ["ia"] }),
  node({ id: "7", type: "note", tags: ["checkout"] }),
];

describe("filters", () => {
  const base = { quick: "all", tag: null, type: "all", phase: "all" };

  it("matches quick filters both sides", () => {
    expect(
      nodes.filter((n) => matchesNode(n, { ...base, quick: "needs" })).map((n) => n.id),
    ).toEqual(["2"]);
    expect(
      nodes.filter((n) => matchesNode(n, { ...base, quick: "blocked" })).map((n) => n.id),
    ).toEqual(["3"]);
    expect(
      nodes.filter((n) => matchesNode(n, { ...base, quick: "progress" })).map((n) => n.id),
    ).toEqual(["1", "2", "3", "6"]);
    expect(
      nodes.filter((n) => matchesNode(n, { ...base, quick: "done" })).map((n) => n.id),
    ).toEqual(["4", "5"]);
  });

  it("intersects quick, tag, type and phase", () => {
    const f = { quick: "progress", tag: "checkout", type: "task", phase: "all" };
    expect(
      nodes.filter((n) => matchesPartial(n, base) && matchesNode(n, f)).map((n) => n.id),
    ).toEqual(["1", "2"]);
    expect(
      nodes.filter((n) => matchesNode(n, { ...f, phase: "foundation" })).map((n) => n.id),
    ).toEqual(["1"]);
    expect(countQuick(nodes, { ...base, tag: "checkout" }, "progress")).toBe(2);
    expect(countQuick(nodes, base, "done")).toBe(2);
  });

  it("handles tie and missing fields", () => {
    const noTags = node({ id: "x", type: "note" });
    expect(matchesNode(noTags, { ...base, tag: "checkout" })).toBe(false);
    expect(matchesNode(noTags, { ...base, type: "task" })).toBe(false);
    expect(matchesNode(noTags, { ...base, phase: "foundation" })).toBe(false);
    expect(matchesNode(noTags, base)).toBe(true);
    expect(
      filterLabel({ quick: "needs", tag: "checkout", type: "task", phase: "foundation" }),
    ).toBe("Precisa de você · #checkout · task · foundation");
  });
});
