import type { FactoryLineView, FactoryStageInfo } from "../../lib/types";

/** Orders stages by the flow starting at `start`, ignoring cycles, then appends leftovers. */
export function orderedStages(line: FactoryLineView): FactoryStageInfo[] {
  const stages = line.graph.stages ?? [];
  const edges = line.graph.edges ?? [];
  const byName = new Map(stages.map((stage) => [stage.name, stage]));
  const order: FactoryStageInfo[] = [];
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const edge of edges) {
    if (edge.from === "start" && edge.to !== "end" && byName.has(edge.to)) {
      queue.push(edge.to);
    }
  }
  if (!queue.length && stages.length) queue.push(stages[0].name);
  while (queue.length) {
    const name = queue.shift();
    if (!name || visited.has(name)) continue;
    const stage = byName.get(name);
    if (!stage) continue;
    visited.add(name);
    order.push(stage);
    for (const edge of edges) {
      if (edge.from === name && edge.to !== "end" && !visited.has(edge.to) && byName.has(edge.to)) {
        queue.push(edge.to);
      }
    }
  }
  for (const stage of stages) {
    if (!visited.has(stage.name)) {
      visited.add(stage.name);
      order.push(stage);
    }
  }
  return order;
}

export function stageDisplayName(
  line: FactoryLineView | null | undefined,
  stageName: string,
  endLabel = "Fim",
): string {
  if (stageName === "end") return endLabel;
  const stage = line?.graph.stages.find((item) => item.name === stageName);
  return stage?.displayName || stage?.name || stageName;
}
