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
  | "list"
  | "factory";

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
  icon?: string;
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
  factoryId?: string;
  lineId?: string;
  defaultPrompt?: string;
  contextNodeIds?: string[];
  startStage?: string;
  automations?: Record<string, boolean>;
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

export interface FactoryIssue {
  severity: "error" | "warning" | string;
  code: string;
  path: string;
  message: string;
  blocksRun: boolean;
}

export interface FactoryOverview {
  id: string;
  name: string;
  path: string;
  updatedAt: number;
  exists: boolean;
  kind: string | null;
  lineCount: number;
  valid: boolean;
  errorCount: number;
  warningCount: number;
  error?: string;
}

export interface FactoryRegistration {
  id: string;
  name: string;
  path: string;
  createdAt: number;
  updatedAt: number;
}

export interface FactoryGateInfo {
  name: string;
  prompt: string;
  outputs: string;
  when?: string | null;
}

export interface FactoryTransitionInfo {
  to: string;
  when?: string | null;
}

export interface FactoryStageInfo {
  name: string;
  displayName?: string | null;
  description?: string | null;
  worker?: string | null;
  promptPreview: string;
  promptFile?: string | null;
  inputs?: string | null;
  outputs?: string | null;
  gates: FactoryGateInfo[];
  transitions: FactoryTransitionInfo[];
  nested: boolean;
  imported: boolean;
}

export interface FactoryGraphEdge {
  id: string;
  from: string;
  to: string;
  when?: string | null;
}

export interface FactoryWorkerInfo {
  name: string;
  role: string;
  description?: string | null;
  model?: string | null;
  harness: boolean;
  runner?: string | null;
  bodyPreview: string;
  spawnableBy?: string[] | null;
  extends: boolean;
}

export interface FactoryTriggerInfo {
  provider: string;
  event: string;
  filter?: unknown;
  cron?: string | null;
  scheduleName?: string | null;
}

export interface FactoryAutomationInfo {
  name: string;
  displayName?: string | null;
  enabled: boolean;
  worker?: string | null;
  stage?: string | null;
  triggers: FactoryTriggerInfo[];
  bodyPreview: string;
}

export interface FactoryNamedSummary {
  name: string;
  description?: string | null;
}

export interface FactoryLineView {
  id: string;
  name: string;
  path: string;
  valid: boolean;
  diagnostics: FactoryIssue[];
  factory: {
    name: string;
    description?: string | null;
    schemaVersion?: string | null;
    foreman?: string | null;
    repositories: number;
    configHash?: string;
  };
  graph: {
    stages: FactoryStageInfo[];
    edges: FactoryGraphEdge[];
  };
  workers: FactoryWorkerInfo[];
  automations: FactoryAutomationInfo[];
  runners: FactoryNamedSummary[];
  webhooks: FactoryNamedSummary[];
  scorers: FactoryNamedSummary[];
  benchmarks: FactoryNamedSummary[];
  imports: string[];
  runSupport: { supported: boolean; blockers: string[] };
}

export interface FactoryView {
  name: string;
  path: string;
  kind: string;
  lines: FactoryLineView[];
  diagnostics: FactoryIssue[];
}

export interface FactoryDetail {
  registration: FactoryRegistration;
  exists: boolean;
  view: FactoryView | null;
  overview: FactoryOverview;
  error?: string;
}

export interface FactoryListResponse {
  factories: FactoryOverview[];
}
export interface FactoryFileEntry {
  path: string;
  displayPath: string;
  lineId?: string | null;
  linePath?: string | null;
  group: string;
  kind: string;
  label: string;
  sizeBytes: number;
}

export interface FactoryFilesList {
  factory: FactoryRegistration;
  files: FactoryFileEntry[];
}

export interface FactoryFileRead {
  path: string;
  displayPath: string;
  content: string;
  version: string;
  sizeBytes: number;
}

export interface FactoryFileWrite {
  path: string;
  displayPath: string;
  version: string;
  detail: FactoryDetail;
}

export interface FactoryRun {
  id: string;
  factoryId: string;
  lineId: string;
  linePath: string;
  trigger: string;
  prompt: string;
  status: "queued" | "running" | "waiting_gate" | "succeeded" | "failed" | "cancelled" | string;
  error?: string | null;
  stateJson: string;
  configHash?: string | null;
  configSnapshotJson?: string | null;
  instanceNodeId?: string | null;
  boardId?: string | null;
  taskNodeId?: string | null;
  contextJson?: string | null;
  createdAt: number;
  startedAt?: number | null;
  finishedAt?: number | null;
  updatedAt: number;
}

export interface FactoryScopeRow {
  id: string;
  runId: string;
  parentScopeId?: string | null;
  scopePath: string;
  worker: string;
  status: string;
  createdAt: number;
  startedAt?: number | null;
  finishedAt?: number | null;
}

export interface FactoryTransitionRow {
  id: string;
  runId: string;
  scopePath: string;
  fromStageRunId?: string | null;
  fromStage?: string | null;
  toStage: string;
  kind: string;
  ruleIndex?: number | null;
  whenText?: string | null;
  reason?: string | null;
  decisionId?: string | null;
  createdAt: number;
}

export interface FactoryDecisionRow {
  id: string;
  runId: string;
  scopePath: string;
  fromStageRunId?: string | null;
  promptKind: string;
  attempt: number;
  status: string;
  allowedJson: string;
  rawResponse?: string | null;
  parsedNext?: string | null;
  reason?: string | null;
  validationError?: string | null;
  ruleIndex?: number | null;
  chosenTarget?: string | null;
  workerKey?: string | null;
  sessionId?: string | null;
  messageId?: string | null;
  createdAt: number;
  decidedAt?: number | null;
}

export type FactoryPosition =
  | { kind: "queued"; reason?: string; startStage?: string | null; since: number }
  | {
      kind: "stage_running";
      stageRunId: string;
      stage: string;
      worker: string;
      visit: number;
      attempt: number;
      since: number;
    }
  | {
      kind: "decision_pending";
      decisionId: string;
      stageRunId?: string | null;
      stage?: string | null;
      promptKind: string;
      allowedTargets: string[];
      retry: number;
      since: number;
    }
  | {
      kind: "gate_open";
      stageRunId?: string | null;
      stage?: string | null;
      worker?: string | null;
      gates: FactoryGate[];
      since: number;
    }
  | { kind: "finished"; outcome: string; error?: string | null; since: number }
  | { kind: "idle"; since: number };

export interface FactoryStageRun {
  id: string;
  runId: string;
  stage: string;
  worker: string;
  ordinal: number;
  scopePath?: string;
  visit?: number;
  entryKind?: string;
  status: string;
  output?: string | null;
  error?: string | null;
  createdAt: number;
  startedAt?: number | null;
  finishedAt?: number | null;
}

export interface FactoryAttempt {
  id: string;
  stageRunId: string;
  runId: string;
  attempt: number;
  status: string;
  sessionId: string;
  messageId: string;
  prompt: string;
  output?: string | null;
  error?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  costUsd?: number | null;
  createdAt: number;
  startedAt?: number | null;
  finishedAt?: number | null;
}

export interface FactoryGate {
  id: string;
  runId: string;
  stageRunId: string;
  stage: string;
  gate: string;
  prompt: string;
  outputs: string;
  status: string;
  answer?: string | null;
  createdAt: number;
  answeredAt?: number | null;
}

export interface FactoryEvent {
  id: number;
  runId: string;
  factoryId: string;
  lineId: string;
  kind: string;
  payloadJson: string;
  createdAt: number;
}

export interface FactoryRunDetail {
  run: FactoryRun;
  stages: FactoryStageRun[];
  attempts: FactoryAttempt[];
  gates: FactoryGate[];
  events: FactoryEvent[];
  transitions: FactoryTransitionRow[];
  decisions: FactoryDecisionRow[];
  scopes: FactoryScopeRow[];
  position: FactoryPosition;
}

export interface FactoryRunsResponse {
  runs: FactoryRunDetail[];
  pendingGates: FactoryGate[];
}

export interface FactoryStageMetric {
  stage: string;
  runs: number;
  succeeded: number;
  failed: number;
  attempts: number;
  retries: number;
  avgDurationMs?: number | null;
}

export interface FactoryMetrics {
  runsTotal: number;
  succeeded: number;
  failed: number;
  cancelled: number;
  queued: number;
  running: number;
  waitingGate: number;
  avgQueueMs?: number | null;
  avgDurationMs?: number | null;
  avgGateWaitMs?: number | null;
  gatesAnswered: number;
  pendingGates: number;
  attemptsTotal: number;
  retriesTotal: number;
  successRate?: number | null;
  stageRunsTotal: number;
  stageSuccessRate?: number | null;
  usageAvailable: boolean;
  tokensInput?: number | null;
  tokensOutput?: number | null;
  costUsd?: number | null;
  throughput: { date: string; total: number; succeeded: number; failed: number }[];
  stages: FactoryStageMetric[];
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
  factory: t("nodeType.factory"),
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
  factory: "layers",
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
