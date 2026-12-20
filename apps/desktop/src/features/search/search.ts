import { t } from "../../i18n/ptBR";
import { type Board, NODE_LABEL, type PolvNode, type WorkspaceSnapshot } from "../../lib/types";

export const SEARCH_RECENTS_KEY = "polv.searchRecent";

export function normalizeSearch(value: string): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function scopeOfNode(node: PolvNode): string {
  return node.board === "phase" ? (node.phase ?? "") : node.board;
}

export function phaseName(snapshot: WorkspaceSnapshot, phaseId: string): string | null {
  for (const board of Object.values(snapshot.boards)) {
    const phase = (board.phases ?? []).find((p) => p.id === phaseId);
    if (phase) return phase.name;
  }
  return null;
}

export function boardLabel(node: PolvNode, snapshot: WorkspaceSnapshot): string {
  if (node.board === "phase" && node.phase) {
    return t("ui.roadmap-v0", { v0: phaseName(snapshot, node.phase) ?? node.phase });
  }
  return snapshot.boards[node.board]?.name ?? t("ui.workspace");
}

export function matchesSearchFilters(node: PolvNode, type: string, board: string): boolean {
  if (type !== "all" && node.type !== type) return false;
  if (board !== "all" && scopeOfNode(node) !== board) return false;
  return true;
}

function snippetFields(node: PolvNode, snapshot: WorkspaceSnapshot): string[] {
  const fields: (string | undefined)[] = [node.text, node.excerpt, node.goal, node.desc, node.body];
  if (node.sections?.length) {
    for (const section of node.sections) fields.push(`${section.h} ${section.p}`);
  }
  if (node.criteria?.length) {
    fields.push(node.criteria.map((c) => c.text).join(" · "));
  }
  if (node.tags?.length) fields.push(node.tags.join(" · "));
  if (node.messages?.length) {
    for (const message of node.messages.slice(-3)) fields.push(message.text);
  }
  if (node.items?.length) {
    for (const item of node.items) {
      const linked = item.nodeId ? snapshot.nodes.find((n) => n.id === item.nodeId) : null;
      fields.push(item.text || linked?.title || "");
    }
  }
  if (node.refs?.length) {
    fields.push(
      node.refs
        .map((id) => snapshot.nodes.find((n) => n.id === id)?.title ?? "")
        .filter(Boolean)
        .join(" · "),
    );
  }
  if (node.columns?.length) {
    for (const col of node.columns) {
      for (const id of col.refs ?? []) {
        const ref = snapshot.nodes.find((n) => n.id === id);
        if (ref) fields.push(ref.title);
      }
    }
  }
  return fields.filter((f): f is string => Boolean(f?.trim()));
}

export interface SnippetParts {
  before: string;
  match: string;
  after: string;
}

export function buildSnippet(
  node: PolvNode,
  snapshot: WorkspaceSnapshot,
  query: string,
): SnippetParts | null {
  const full = normalizeSearch(query).trim();
  if (!full) return null;
  const tokens = full.split(/\s+/).filter(Boolean);
  for (const field of snippetFields(node, snapshot)) {
    const normalized = normalizeSearch(field);
    let idx = normalized.indexOf(full);
    let len = full.length;
    if (idx < 0) {
      for (const token of tokens) {
        idx = normalized.indexOf(token);
        if (idx >= 0) {
          len = token.length;
          break;
        }
      }
    }
    if (idx < 0) continue;
    const start = Math.max(0, idx - 30);
    const end = Math.min(field.length, idx + len + 60);
    const before = `${start > 0 ? "…" : ""}${field.slice(start, idx).replace(/\s+/g, " ")}`;
    const match = field.slice(idx, idx + len);
    const after = `${field.slice(idx + len, end).replace(/\s+/g, " ")}${end < field.length ? "…" : ""}`;
    return { before, match, after };
  }
  return null;
}

export function filterSearchResults(
  ids: string[],
  snapshot: WorkspaceSnapshot,
  type: string,
  board: string,
): PolvNode[] {
  const lookup = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const result: PolvNode[] = [];
  for (const id of ids) {
    const node = lookup.get(id);
    if (node && matchesSearchFilters(node, type, board)) result.push(node);
  }
  return result;
}

export function resultMeta(node: PolvNode, snapshot: WorkspaceSnapshot): string {
  const label = NODE_LABEL[node.type] ?? node.type;
  const snapshotMark =
    node.type === "session" && node.snapshot ? t("ui.snapshot-ativo.9fabcb") : "";
  return `${label} · ${boardLabel(node, snapshot)}${snapshotMark ? ` ${snapshotMark}` : ""}`;
}

export interface BoardFilterOption {
  value: string;
  label: string;
}

export function boardFilterOptions(snapshot: WorkspaceSnapshot): BoardFilterOption[] {
  const boards = Object.values(snapshot.boards).sort((a, b) => a.y - b.y || a.x - b.x);
  const options: BoardFilterOption[] = [{ value: "all", label: t("ui.todos-os-boards") }];
  const phaseOptions: BoardFilterOption[] = [];
  for (const board of boards) {
    options.push({ value: board.id, label: board.name });
    for (const phase of board.phases ?? []) {
      phaseOptions.push({ value: phase.id, label: t("ui.roadmap-v0", { v0: phase.name }) });
    }
  }
  return [...options, ...phaseOptions];
}

export function boardNameById(snapshot: WorkspaceSnapshot, boardId: string): string {
  const board: Board | undefined = snapshot.boards[boardId];
  return board?.name ?? t("ui.workspace");
}

const memoryStore = new Map<string, string>();

function readStore(key: string): string | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // cai para o armazenamento em memória da sessão
  }
  return memoryStore.get(key) ?? null;
}

function writeStore(key: string, value: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // cai para o armazenamento em memória da sessão
  }
  memoryStore.set(key, value);
}

function removeStore(key: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(key);
      return;
    }
  } catch {
    // cai para o armazenamento em memória da sessão
  }
  memoryStore.delete(key);
}

export function getSearchRecents(): string[] {
  try {
    const raw = JSON.parse(readStore(SEARCH_RECENTS_KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((x): x is string => typeof x === "string").slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

export function saveSearchRecent(query: string): string[] {
  const clean = query.trim();
  if (!clean) return getSearchRecents();
  const list = [
    clean,
    ...getSearchRecents().filter((x) => normalizeSearch(x) !== normalizeSearch(clean)),
  ].slice(0, 5);
  writeStore(SEARCH_RECENTS_KEY, JSON.stringify(list));
  return list;
}

export function clearSearchRecents(): void {
  removeStore(SEARCH_RECENTS_KEY);
}
