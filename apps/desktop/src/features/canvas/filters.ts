import { t } from "../../i18n/ptBR";
import type { PolvNode } from "../../lib/types";
import type { FilterState } from "../../store/workspace";

export function matchQuick(node: PolvNode, quick: string): boolean {
  if (quick === "needs") return Boolean(node.needs);
  if (quick === "blocked") return Boolean(node.impediment);
  if (quick === "done")
    return (
      node.state === "done" ||
      (node.type === "approval" && (node as { state?: string }).state === "approved")
    );
  if (quick === "progress") {
    return (
      (typeof node.state === "string" && ["plan", "run", "review"].includes(node.state)) ||
      (node.type === "session" && node.status === "active")
    );
  }
  return true;
}

export function matchesPartial(node: PolvNode, filter: FilterState): boolean {
  if (filter.tag && !(node.tags ?? []).includes(filter.tag)) return false;
  if (filter.type !== "all" && node.type !== filter.type) return false;
  if (filter.phase !== "all" && node.phase !== filter.phase) return false;
  return true;
}

export function matchesNode(node: PolvNode, filter: FilterState): boolean {
  return matchesPartial(node, filter) && matchQuick(node, filter.quick);
}

export function countQuick(nodes: PolvNode[], filter: FilterState, quick: string): number {
  return nodes.filter((n) => matchesPartial(n, filter) && matchQuick(n, quick)).length;
}

export function filterLabel(filter: FilterState): string {
  const parts: string[] = [];
  if (filter.quick === "needs") parts.push(t("task.needs"));
  if (filter.quick === "blocked") parts.push(t("ui.impedidos"));
  if (filter.quick === "progress") parts.push(t("ui.em-andamento"));
  if (filter.quick === "done") parts.push(t("ui.concluidos"));
  if (filter.tag) parts.push(`#${filter.tag}`);
  if (filter.type !== "all") parts.push(filter.type);
  if (filter.phase !== "all") parts.push(filter.phase);
  return parts.join(" · ") || t("ui.tudo");
}

export function isDefaultFilter(filter: FilterState): boolean {
  return filter.quick === "all" && !filter.tag && filter.type === "all" && filter.phase === "all";
}
