import { t } from "../i18n/ptBR";
export type NodeType =
  | "note"
  | "document"
  | "context"
  | "session"
  | "task"
  | "approval"
  | "artifact"
  | "kanban"
  | "list";

export type RelationType =
  "context" | "reference" | "depends" | "produces" | "evaluates" | "related";

export interface Phase {
  id: string;
  label: string;
  name: string;
  goal: string;
}

export interface Board {
  id: string;
  name: string;
  kind: string;
  desc: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  letter: string;
  layout: "canvas" | "roadmap" | string;
  phases?: Phase[];
  [key: string]: unknown;
}

export interface RuntimeOption {
  id: string;
  agent: string;
  model: string;
  available: boolean;
  providerId?: string;
  modelId?: string;
  variant?: string;
}

export interface RuntimeInfo {
  options: RuntimeOption[];
  opencodeAvailable: boolean;
  opencodeVersion?: string;
  detail?: string;
}

export interface Message {
  role: "user" | "assistant";
  text: string;
}

export interface Criterion {
  text: string;
  checked: boolean;
}

export interface KanbanColumn {
  id: string;
  title: string;
  refs: string[];
}

export interface ListItem {
  id: string;
  nodeId: string | null;
  text: string;
  checked: boolean;
}

export interface PolvNode {
  id: string;
  board: string;
  phase?: string;
  type: NodeType;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  version: number;
  tokens: number;
  tags: string[];
  text?: string;
  source?: string;
  meta?: string;
  excerpt?: string;
  body?: string;
  sections?: { h: string; p: string }[];
  refs?: string[];
  agent?: string;
  model?: string;
  modelProvider?: string;
  modelVariant?: string;
  contextNotice?: string | null;
  status?: string;
  messages?: Message[];
  context?: string[];
  snapshot?: Record<string, number> | null;
  typing?: boolean;
  streamText?: string;
  error?: string | null;
  cancelled?: boolean;
  expiredAsk?: string;
  excludedContext?: string[];
  lastPrompt?: string;
  lastPromptId?: string;
  state?: "plan" | "run" | "review" | "done" | "pending" | "approved" | "rejected";
  goal?: string;
  needs?: boolean;
  criteria?: Criterion[];
  impediment?: string | null;
  impedimentKind?: string | null;
  docs?: string[];
  chats?: string[];
  approvals?: string[];
  artifacts?: string[];
  desc?: string;
  requester?: string;
  columns?: KanbanColumn[];
  items?: ListItem[];
  pendingAsks?: PendingAsk[];
  [key: string]: unknown;
}

export interface PendingAsk {
  id: string;
  kind: "permission" | "form";
  action?: string;
  resources?: string[];
  message?: string;
  title?: string;
  fields?: FormField[];
}

export interface FormField {
  key: string;
  type: "string" | "number" | "integer" | "boolean" | "multiselect" | "external";
  title?: string;
  description?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
  default?: unknown;
}

export interface Edge {
  id: string;
  scope: string;
  from: string;
  to: string;
  type: RelationType;
}

export interface HarnessStatus {
  id: string;
  name: string;
  mark: string;
  connected: boolean;
  detail: string;
  models: string[];
}

export interface IntegrationStatus {
  harnesses: HarnessStatus[];
  usage: { limits?: unknown; stats?: unknown } | null;
  usageError?: string | null;
}

export interface WorkspaceExport {
  format: "polv-workspace";
  version: 1;
  exportedAt: string;
  workspaceName: string;
  boards: Record<string, Board>;
  nodes: PolvNode[];
  edges: Edge[];
}

export interface WorkspaceSnapshot {
  workspaceName: string;
  onboarded: boolean;
  boards: Record<string, Board>;
  nodes: PolvNode[];
  edges: Edge[];
  preferences: Record<string, string>;
}

export const NODE_LABEL: Record<NodeType, string> = {
  note: t("canvas.newNote"),
  document: t("nodeType.document"),
  context: t("nodeType.context"),
  session: t("nodeType.session"),
  task: t("nodeType.task"),
  approval: t("nodeType.approval"),
  artifact: t("nodeType.artifact"),
  kanban: t("onboarding.template.kanban"),
  list: t("canvas.newList"),
};

export const NODE_ICON: Record<NodeType, string> = {
  note: "note",
  document: "file",
  context: "context",
  session: "sparkle",
  task: "checkSquare",
  approval: "shield",
  artifact: "layers",
  kanban: "kanban",
  list: "listCheck",
};

export const REL_LABEL: Record<RelationType, string> = {
  context: t("rel.context"),
  reference: t("ui.referencia"),
  depends: t("rel.depends"),
  produces: t("rel.produces"),
  evaluates: t("rel.evaluates"),
  related: t("rel.related"),
};

export const REL_ORDER: RelationType[] = [
  "context",
  "reference",
  "depends",
  "produces",
  "evaluates",
  "related",
];

export const TASK_STATE_LABEL: Record<string, string> = {
  plan: t("status.plan"),
  run: t("status.run"),
  review: t("status.review"),
  done: t("status.done"),
};

export const SESSION_STATUS_LABEL: Record<string, string> = {
  active: t("ui.ao-vivo"),
  waiting: t("ui.aguardando-resposta"),
  failed: t("ui.falha-na-rodada"),
  closed: t("ui.encerrada"),
};
