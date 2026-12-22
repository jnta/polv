import {
  Background,
  BackgroundVariant,
  type Edge as FlowEdge,
  type Node as FlowNode,
  Handle,
  MarkerType,
  type NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { TextPromptDialog } from "../../components/TextPromptDialog";
import { t } from "../../i18n/ptBR";
import { invoke } from "../../lib/ipc";
import type {
  FactoryDetail,
  FactoryGate,
  FactoryIssue,
  FactoryLineView,
  FactoryListResponse,
  FactoryMetrics,
  FactoryOverview,
  FactoryRegistration,
  FactoryRunDetail,
  FactoryStageInfo,
} from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import styles from "./FactoryPage.module.css";

type StageNodeData = { stage: FactoryStageInfo };
type TerminalNodeData = { label: string; kind: "start" | "end" };

function StageFlowNode({ data }: NodeProps) {
  const { stage } = data as unknown as StageNodeData;
  return (
    <div className={styles.stageNode}>
      <Handle type="target" position={Position.Left} className={styles.hiddenHandle} />
      <div className={styles.stageNodeHead}>
        <span className={styles.stageNodeName}>{stage.displayName || stage.name}</span>
        {stage.gates.length > 0 ? (
          <span className={styles.stageNodeBadge}>
            {t("factory.gateCount", { count: stage.gates.length })}
          </span>
        ) : null}
      </div>
      <div className={styles.stageNodeMeta}>
        {stage.worker ? t("factory.worker", { name: stage.worker }) : "—"}
      </div>
      <div className={styles.stageNodePrompt}>{stage.promptPreview || "—"}</div>
      <Handle type="source" position={Position.Right} className={styles.hiddenHandle} />
    </div>
  );
}

function TerminalFlowNode({ data }: NodeProps) {
  const { label, kind } = data as unknown as TerminalNodeData;
  return (
    <div className={kind === "start" ? styles.terminalNodeStart : styles.terminalNodeEnd}>
      <span>{label}</span>
      {kind === "start" ? (
        <Handle type="source" position={Position.Right} className={styles.hiddenHandle} />
      ) : (
        <Handle type="target" position={Position.Left} className={styles.hiddenHandle} />
      )}
    </div>
  );
}

const FLOW_NODE_TYPES = {
  factoryStage: StageFlowNode,
  factoryTerminal: TerminalFlowNode,
};

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return t("factory.durationMs", { value: Math.round(ms) });
  if (ms < 60_000) return t("factory.durationS", { value: (ms / 1000).toFixed(1) });
  if (ms < 3_600_000) return t("factory.durationM", { value: Math.round(ms / 60_000) });
  return t("factory.durationH", { value: (ms / 3_600_000).toFixed(1) });
}

function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(
      new Date(ms),
    );
  } catch {
    return String(ms);
  }
}

function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return t("factory.percent", { value: Math.round(value * 100) });
}

function runStatusLabel(status: string): string {
  switch (status) {
    case "queued":
      return t("factory.statusQueued");
    case "running":
      return t("factory.statusRunning");
    case "waiting_gate":
      return t("factory.statusWaitingGate");
    case "succeeded":
      return t("factory.statusSucceeded");
    case "failed":
      return t("factory.statusFailed");
    case "cancelled":
      return t("factory.statusCancelled");
    default:
      return status;
  }
}

function stageStatusLabel(status: string): string {
  switch (status) {
    case "pending":
      return t("factory.stagePending");
    case "running":
      return t("factory.stageRunning");
    case "succeeded":
      return t("factory.stageSucceeded");
    case "failed":
      return t("factory.stageFailed");
    case "cancelled":
      return t("factory.stageCancelled");
    default:
      return status;
  }
}

function statusTone(status: string): string {
  if (status === "succeeded") return styles.toneSuccess;
  if (status === "failed") return styles.toneDanger;
  if (status === "running" || status === "queued") return styles.toneInfo;
  if (status === "waiting_gate") return styles.toneWarning;
  return styles.toneNeutral;
}

function buildFlow(line: FactoryLineView): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const levels = new Map<string, number>();
  for (const stage of line.graph.stages) levels.set(stage.name, 1);
  for (let i = 0; i < line.graph.stages.length; i += 1) {
    for (const edge of line.graph.edges) {
      if (edge.from === "start" || edge.from === "end") continue;
      if (edge.to === "end") continue;
      if (!levels.has(edge.from) || !levels.has(edge.to)) continue;
      const next = (levels.get(edge.from) ?? 0) + 1;
      if (next > (levels.get(edge.to) ?? 0)) levels.set(edge.to, next);
    }
  }
  let maxLevel = 1;
  for (const level of levels.values()) maxLevel = Math.max(maxLevel, level);
  const endLevel = maxLevel + 1;
  const byLevel = new Map<number, FactoryStageInfo[]>();
  for (const stage of line.graph.stages) {
    const level = levels.get(stage.name) ?? 1;
    const list = byLevel.get(level) ?? [];
    list.push(stage);
    byLevel.set(level, list);
  }
  const nodes: FlowNode[] = [
    {
      id: "__start",
      type: "factoryTerminal",
      position: { x: 0, y: 20 },
      data: { label: t("factory.start"), kind: "start" },
      draggable: false,
      selectable: false,
      connectable: false,
    },
    {
      id: "__end",
      type: "factoryTerminal",
      position: { x: endLevel * 250, y: 20 },
      data: { label: t("factory.end"), kind: "end" },
      draggable: false,
      selectable: false,
      connectable: false,
    },
  ];
  for (let level = 1; level <= maxLevel; level += 1) {
    const stages = byLevel.get(level) ?? [];
    stages.forEach((stage, index) => {
      nodes.push({
        id: stage.name,
        type: "factoryStage",
        position: { x: level * 250, y: 20 + index * 176 },
        data: { stage },
        draggable: false,
        selectable: false,
        connectable: false,
      });
    });
  }
  const edges: FlowEdge[] = line.graph.edges.map((edge, index) => ({
    id: edge.id || `${edge.from}-${edge.to}-${index}`,
    source: edge.from === "start" ? "__start" : edge.from,
    target: edge.to === "end" ? "__end" : edge.to,
    label: edge.when ? t("factory.transitionWhen", { when: edge.when }) : undefined,
    markerEnd: { type: MarkerType.ArrowClosed },
    className: styles.flowEdge,
    labelStyle: { fontSize: 10 },
  }));
  return { nodes, edges };
}

function IssueList({ issues, title }: { issues: FactoryIssue[]; title: string }) {
  if (!issues.length) return null;
  return (
    <div className={styles.issueGroup}>
      <h4>{title}</h4>
      <ul className={styles.issueList}>
        {issues.map((issue) => (
          <li
            key={`${issue.path}-${issue.code}-${issue.message}`}
            className={issue.severity === "error" ? styles.issueError : styles.issueWarning}
          >
            <span className={styles.issuePath}>{issue.path}</span>
            <span>{issue.message}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FactoryGraph({ line }: { line: FactoryLineView }) {
  const flow = useMemo(() => buildFlow(line), [line]);
  if (!line.graph.stages.length) {
    return <p className={styles.muted}>{t("factory.graphEmpty")}</p>;
  }
  return (
    <div className={styles.graphWrap}>
      <ReactFlow
        key={line.id}
        nodes={flow.nodes}
        edges={flow.edges}
        nodeTypes={FLOW_NODE_TYPES}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={1.4}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
      </ReactFlow>
    </div>
  );
}

function RunCard({
  detail,
  onCancel,
  onRetry,
}: {
  detail: FactoryRunDetail;
  onCancel: (runId: string) => void;
  onRetry: (runId: string) => void;
}) {
  const { run, stages, gates, events } = detail;
  const active = ["queued", "running", "waiting_gate"].includes(run.status);
  const triggerLabel = run.trigger.startsWith("schedule:")
    ? t("factory.runTriggerSchedule", { name: run.trigger.slice("schedule:".length) })
    : t("factory.runTriggerManual");
  return (
    <article className={styles.runCard} aria-label={run.id}>
      <div className={styles.runHead}>
        <span className={`${styles.badge} ${statusTone(run.status)}`}>
          {runStatusLabel(run.status)}
        </span>
        <span className={styles.muted}>{triggerLabel}</span>
        <span className={styles.muted}>
          {t("factory.runCreated", { date: formatDate(run.createdAt) })}
        </span>
        {active ? (
          <button type="button" className="btn ghost sm" onClick={() => onCancel(run.id)}>
            <Icon name="close" size={12} />
            {t("factory.runCancel")}
          </button>
        ) : null}
        {run.status === "failed" ? (
          <button type="button" className="btn secondary sm" onClick={() => onRetry(run.id)}>
            <Icon name="refresh" size={12} />
            {t("factory.runRetry")}
          </button>
        ) : null}
      </div>
      <p className={styles.runPrompt}>{run.prompt}</p>
      {run.error ? (
        <p className={styles.runError} role="alert">
          <Icon name="alert" size={14} />
          {run.error}
        </p>
      ) : null}
      {stages.length > 0 ? (
        <div className={styles.runBlock}>
          <h4>{t("factory.runStages")}</h4>
          <ul className={styles.stageRunList}>
            {stages.map((stage) => {
              const duration =
                stage.startedAt && stage.finishedAt
                  ? Math.max(0, stage.finishedAt - stage.startedAt)
                  : null;
              return (
                <li key={stage.id} className={styles.stageRunItem}>
                  <span className={`${styles.badge} ${statusTone(stage.status)}`}>
                    {stageStatusLabel(stage.status)}
                  </span>
                  <span>{stage.stage}</span>
                  <span className={styles.muted}>
                    {t("factory.worker", { name: stage.worker })}
                  </span>
                  <span className={styles.muted}>{formatDuration(duration)}</span>
                  {stage.error ? <span className={styles.runError}>{stage.error}</span> : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {gates.length > 0 ? (
        <div className={styles.runBlock}>
          <h4>{t("factory.pendingGates")}</h4>
          <ul className={styles.stageRunList}>
            {gates.map((gate) => (
              <li key={gate.id} className={styles.stageRunItem}>
                <span className={styles.muted}>{gate.stage}</span>
                <strong>{gate.gate}</strong>
                <span>{gate.status === "answered" ? gate.answer : gate.prompt}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {events.length > 0 ? (
        <details className={styles.eventsDetails}>
          <summary>{t("factory.runEvents")}</summary>
          <ol className={styles.eventList}>
            {events.map((event) => (
              <li key={event.id}>
                <span className={styles.mono}>{formatDate(event.createdAt)}</span>{" "}
                <strong>{event.kind}</strong>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </article>
  );
}

function MetricsPanel({
  factoryId,
  lineId,
  lines,
}: {
  factoryId: string;
  lineId: string;
  lines: FactoryLineView[];
}) {
  const [metrics, setMetrics] = useState<FactoryMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metricsLine, setMetricsLine] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const args: Record<string, unknown> = { factoryId };
      if (metricsLine) args.lineId = metricsLine;
      if (from) {
        const value = new Date(`${from}T00:00:00`).getTime();
        if (Number.isFinite(value)) args.fromMs = value;
      }
      if (to) {
        const value = new Date(`${to}T23:59:59.999`).getTime();
        if (Number.isFinite(value)) args.toMs = value;
      }
      const result = await invoke<FactoryMetrics>("factory_metrics", args);
      setMetrics(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("factory.metricsError"));
    } finally {
      setLoading(false);
    }
  }, [factoryId, metricsLine, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setMetricsLine(lineId);
  }, [lineId]);

  return (
    <section className={styles.panel} aria-labelledby="factoryMetricsTitle">
      <div className={styles.panelHead}>
        <h3 id="factoryMetricsTitle">{t("factory.metricsTitle")}</h3>
        <button type="button" className="btn secondary sm" onClick={() => void load()}>
          <Icon name="refresh" size={13} />
          {t("factory.metricsRefresh")}
        </button>
      </div>
      <div className={styles.metricsFilters}>
        <label className="field">
          {t("factory.metricsLine")}
          <select
            className={styles.select}
            value={metricsLine}
            onChange={(event) => setMetricsLine(event.target.value)}
          >
            <option value="">{t("factory.metricsAllLines")}</option>
            {lines.map((line) => (
              <option key={line.id} value={line.id}>
                {line.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t("factory.metricsFrom")}
          <input
            className={styles.input}
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className="field">
          {t("factory.metricsTo")}
          <input
            className={styles.input}
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
      </div>
      {loading ? <p className={styles.muted}>{t("factory.metricsLoading")}</p> : null}
      {error ? (
        <p className={styles.runError} role="alert">
          <Icon name="alert" size={14} />
          {error}
        </p>
      ) : null}
      {metrics && !loading ? (
        <>
          <div className={styles.metricGrid}>
            <div className={styles.metricCard}>
              <span>{t("factory.metricRuns")}</span>
              <strong>{metrics.runsTotal}</strong>
            </div>
            <div className={styles.metricCard}>
              <span>{t("factory.metricSuccessRate")}</span>
              <strong>{formatPercent(metrics.successRate)}</strong>
            </div>
            <div className={styles.metricCard}>
              <span>{t("factory.metricFailures")}</span>
              <strong>{metrics.failed}</strong>
            </div>
            <div className={styles.metricCard}>
              <span>{t("factory.metricActive")}</span>
              <strong>{metrics.running + metrics.queued + metrics.waitingGate}</strong>
            </div>
            <div className={styles.metricCard}>
              <span>{t("factory.metricAvgQueue")}</span>
              <strong>{formatDuration(metrics.avgQueueMs)}</strong>
            </div>
            <div className={styles.metricCard}>
              <span>{t("factory.metricAvgDuration")}</span>
              <strong>{formatDuration(metrics.avgDurationMs)}</strong>
            </div>
            <div className={styles.metricCard}>
              <span>{t("factory.metricAvgGateWait")}</span>
              <strong>{formatDuration(metrics.avgGateWaitMs)}</strong>
            </div>
            <div className={styles.metricCard}>
              <span>{t("factory.metricAttempts")}</span>
              <strong>{metrics.attemptsTotal}</strong>
            </div>
            <div className={styles.metricCard}>
              <span>{t("factory.metricRetries")}</span>
              <strong>{metrics.retriesTotal}</strong>
            </div>
            <div className={styles.metricCard}>
              <span>{t("factory.metricPendingGates")}</span>
              <strong>{metrics.pendingGates}</strong>
            </div>
            <div className={`${styles.metricCard} ${styles.metricWide}`}>
              <span>{t("factory.metricTokens")}</span>
              <strong>
                {metrics.usageAvailable
                  ? `${metrics.tokensInput ?? 0} / ${metrics.tokensOutput ?? 0}`
                  : t("factory.metricUsageUnavailable")}
              </strong>
            </div>
            <div className={`${styles.metricCard} ${styles.metricWide}`}>
              <span>{t("factory.metricCost")}</span>
              <strong>
                {metrics.usageAvailable && metrics.costUsd !== null && metrics.costUsd !== undefined
                  ? `US$ ${metrics.costUsd.toFixed(4)}`
                  : t("factory.metricUsageUnavailable")}
              </strong>
            </div>
          </div>

          <h4>{t("factory.metricThroughput")}</h4>
          {metrics.throughput.length ? (
            <ul className={styles.throughputList}>
              {metrics.throughput.map((day) => (
                <li key={day.date}>
                  <span className={styles.mono}>{day.date}</span>
                  <span>
                    {day.total} · {t("factory.metricSucceededHeader")} {day.succeeded} ·{" "}
                    {t("factory.metricFailedHeader")} {day.failed}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>{t("factory.metricEmpty")}</p>
          )}

          <h4>{t("factory.metricStages")}</h4>
          {metrics.stages.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t("factory.metricStageHeader")}</th>
                    <th>{t("factory.metricRunsHeader")}</th>
                    <th>{t("factory.metricSucceededHeader")}</th>
                    <th>{t("factory.metricFailedHeader")}</th>
                    <th>{t("factory.metricAttemptsHeader")}</th>
                    <th>{t("factory.metricRetriesHeader")}</th>
                    <th>{t("factory.metricAvgDurationHeader")}</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.stages.map((stage) => (
                    <tr key={stage.stage}>
                      <td>{stage.stage}</td>
                      <td>{stage.runs}</td>
                      <td>{stage.succeeded}</td>
                      <td>{stage.failed}</td>
                      <td>{stage.attempts}</td>
                      <td>{stage.retries}</td>
                      <td>{formatDuration(stage.avgDurationMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.muted}>{t("factory.metricEmpty")}</p>
          )}
        </>
      ) : null}
    </section>
  );
}

export function FactoryPage() {
  const view = useWorkspace((s) => s.view);
  const snapshot = useWorkspace((s) => s.snapshot);
  const showToast = useWorkspace((s) => s.showToast);
  const openConfirm = useWorkspace((s) => s.openConfirm);
  const setPreference = useWorkspace((s) => s.setPreference);
  const pollFactory = useWorkspace((s) => s.pollFactory);
  const factoryRuns = useWorkspace((s) => s.factoryRuns);
  const factoryPendingGates = useWorkspace((s) => s.factoryPendingGates);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const [list, setList] = useState<FactoryOverview[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<FactoryDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [lineId, setLineId] = useState("");
  const [dialog, setDialog] = useState<"new" | "open" | null>(null);
  const [prompt, setPrompt] = useState("");
  const [startStage, setStartStage] = useState("");
  const [runBusy, setRunBusy] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [gateAnswers, setGateAnswers] = useState<Record<string, string>>({});
  const [gateBusy, setGateBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"runs" | "metrics">("runs");

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const loadList = useCallback(async (preferId?: string) => {
    try {
      const res = await invoke<FactoryListResponse>("factory_list");
      setList(res.factories);
      setListError(null);
      setSelectedId((current) => {
        const wanted = preferId || current;
        if (wanted && res.factories.some((f) => f.id === wanted)) return wanted;
        return res.factories[0]?.id ?? "";
      });
    } catch (err) {
      setListError(err instanceof Error ? err.message : t("factory.errorLoad"));
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (view.startsWith("factory:")) {
      const id = view.slice("factory:".length);
      if (id) setSelectedId(id);
    }
  }, [view]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res = await invoke<FactoryDetail>("factory_detail", { factoryId: id });
      setDetail(res);
      const lines = res.view?.lines ?? [];
      setLineId((current) => {
        if (lines.some((line) => line.id === current)) return current;
        return lines[0]?.id ?? "";
      });
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : t("factory.errorLoad"));
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  useEffect(() => {
    void pollFactory();
  }, [pollFactory]);

  const lines = useMemo(() => detail?.view?.lines ?? [], [detail]);
  const activeLine = lines.find((line) => line.id === lineId) ?? lines[0] ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset form when line or factory changes
  useEffect(() => {
    setStartStage("");
    setRunError(null);
  }, [lineId, selectedId]);

  const lineRuns = useMemo(() => {
    if (!detail) return [];
    return factoryRuns.filter((item) => item.run.factoryId === detail.registration.id);
  }, [factoryRuns, detail]);

  const pendingGatesForFactory = useMemo(() => {
    const runIds = new Set(lineRuns.map((item) => item.run.id));
    return factoryPendingGates.filter((gate) => runIds.has(gate.runId));
  }, [factoryPendingGates, lineRuns]);

  async function handleDialogSubmit(value: string) {
    const args = dialog === "new" ? { name: value } : { path: value };
    const command = dialog === "new" ? "factory_create" : "factory_register";
    const res = await invoke<{ registration: FactoryRegistration }>(command, args);
    await loadList(res.registration.id);
    setSelectedId(res.registration.id);
    showToast(
      dialog === "new"
        ? t("toast.factoryCreated", { name: res.registration.name })
        : t("toast.factoryLinked", { name: res.registration.name }),
    );
  }

  function requestUnlink() {
    if (!detail) return;
    const id = detail.registration.id;
    const name = detail.registration.name;
    openConfirm({
      title: t("factory.unlinkTitle"),
      desc: t("factory.unlinkDesc"),
      detail: name,
      cancelLabel: t("common.cancel"),
      confirmLabel: t("factory.unlinkConfirm"),
      onConfirm: async () => {
        await invoke("factory_unregister", { factoryId: id });
        showToast(t("factory.unlinked"));
        setDetail(null);
        setSelectedId("");
        await loadList();
      },
    });
  }

  async function pinToBoard() {
    if (!detail || !snapshot) return;
    const boards = Object.values(snapshot.boards).sort((a, b) => a.y - b.y || a.x - b.x);
    const target = boards.find((board) => board.layout !== "roadmap") ?? boards[0];
    if (!target) {
      showToast(t("factory.pinNoBoard"));
      return;
    }
    const existing = snapshot.nodes.filter(
      (node) => node.board === target.id && node.type === "factory",
    ).length;
    const x = 32 + (existing % 3) * 300;
    const y = 120 + Math.floor(existing / 3) * 190;
    try {
      await useWorkspace.getState().createNode({
        kind: "factory",
        board: target.id,
        title: detail.registration.name,
        x,
        y,
        w: 280,
        h: 150,
        factoryId: detail.registration.id,
      });
      showToast(t("factory.pinned", { name: target.name }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("factory.errorGeneric"));
    }
  }

  async function startRun(event: React.FormEvent) {
    event.preventDefault();
    if (!detail || !activeLine || runBusy) return;
    if (!prompt.trim()) {
      setRunError(t("factory.promptRequired"));
      return;
    }
    setRunBusy(true);
    setRunError(null);
    try {
      await invoke("factory_run_start", {
        factoryId: detail.registration.id,
        lineId: activeLine.id,
        prompt: prompt.trim(),
        ...(startStage ? { stage: startStage } : {}),
      });
      setPrompt("");
      setTab("runs");
      await pollFactory();
    } catch (err) {
      setRunError(err instanceof Error ? err.message : t("factory.startError"));
    } finally {
      setRunBusy(false);
    }
  }

  async function answerGate(gate: FactoryGate) {
    const answer = (gateAnswers[gate.id] ?? "").trim();
    if (!answer) return;
    setGateBusy(gate.id);
    try {
      await invoke("factory_gate_answer", { gateId: gate.id, answer });
      setGateAnswers((prev) => ({ ...prev, [gate.id]: "" }));
      await pollFactory();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("factory.gateAnswerError"));
    } finally {
      setGateBusy(null);
    }
  }

  async function cancelRun(runId: string) {
    try {
      await invoke("factory_run_cancel", { runId });
      await pollFactory();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("factory.errorGeneric"));
    }
  }

  async function retryRun(runId: string) {
    try {
      await invoke("factory_run_retry", { runId });
      await pollFactory();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("factory.errorGeneric"));
    }
  }

  const errors = activeLine
    ? activeLine.diagnostics.filter((issue) => issue.severity === "error")
    : [];
  const warnings = activeLine
    ? activeLine.diagnostics.filter((issue) => issue.severity === "warning")
    : [];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>{t("shell.factory")}</p>
          <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
            {t("factory.title")}
          </h1>
          <p className={styles.subtitle}>{t("factory.subtitle")}</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className="btn primary sm" onClick={() => setDialog("new")}>
            <Icon name="plus" size={14} />
            {t("factory.new")}
          </button>
          <button type="button" className="btn secondary sm" onClick={() => setDialog("open")}>
            <Icon name="folder" size={14} />
            {t("factory.openFolder")}
          </button>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => {
              void loadList();
              if (selectedId) void loadDetail(selectedId);
              void pollFactory();
            }}
          >
            <Icon name="refresh" size={14} />
            {t("factory.refresh")}
          </button>
        </div>
      </header>

      {listError ? (
        <p className={styles.runError} role="alert">
          <Icon name="alert" size={14} />
          {listError}
        </p>
      ) : null}

      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label={t("factory.title")}>
          {listLoading ? <p className={styles.muted}>{t("factory.loading")}</p> : null}
          {!listLoading && !list.length ? (
            <div className={styles.emptySidebar}>
              <h2>{t("factory.emptyTitle")}</h2>
              <p>{t("factory.emptyBody")}</p>
            </div>
          ) : null}
          <ul className={styles.factoryList}>
            {list.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`${styles.factoryItem} ${selectedId === item.id ? styles.factoryItemActive : ""}`}
                  aria-current={selectedId === item.id ? "true" : undefined}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className={styles.factoryItemName}>{item.name}</span>
                  <span className={styles.factoryItemPath}>{item.path}</span>
                  <span className={styles.factoryItemBadges}>
                    <span
                      className={`${styles.badge} ${
                        !item.exists
                          ? styles.toneDanger
                          : item.valid
                            ? styles.toneSuccess
                            : styles.toneDanger
                      }`}
                    >
                      {!item.exists
                        ? t("factory.badgeMissing")
                        : item.valid
                          ? t("factory.badgeValid")
                          : t("factory.badgeInvalid")}
                    </span>
                    {item.lineCount > 0 ? (
                      <span className={styles.muted}>
                        {item.lineCount} {t("factory.line").toLowerCase()}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <label className="field">
            {t("factory.maxConcurrentLabel")}
            <input
              className={styles.input}
              type="number"
              min={1}
              max={8}
              step={1}
              value={snapshot?.preferences.factoryMaxConcurrentRuns ?? "1"}
              onChange={(event) => {
                const raw = Number(event.target.value);
                const value = String(
                  Number.isFinite(raw) ? Math.min(8, Math.max(1, Math.round(raw))) : 1,
                );
                void setPreference("factoryMaxConcurrentRuns", value);
              }}
            />
            <span className={styles.muted}>{t("factory.maxConcurrentHint")}</span>
          </label>
        </aside>

        <section className={styles.content} aria-live="polite">
          {!selectedId ? (
            <p className={styles.muted}>{t("factory.noneSelected")}</p>
          ) : detailLoading && !detail ? (
            <p className={styles.muted}>{t("factory.loading")}</p>
          ) : detailError ? (
            <p className={styles.runError} role="alert">
              <Icon name="alert" size={14} />
              {detailError}
            </p>
          ) : detail ? (
            <>
              <div className={styles.detailHead}>
                <div className={styles.detailTitleWrap}>
                  <h2>{detail.registration.name}</h2>
                  <p className={styles.monoSmall}>{detail.registration.path}</p>
                  <div className={styles.detailBadges}>
                    <span className={`${styles.badge} ${styles.toneNeutral}`}>
                      {detail.view?.kind === "manifest"
                        ? t("factory.kindManifest")
                        : t("factory.kindSingle")}
                    </span>
                    {detail.view?.lines.map((line) => (
                      <span
                        key={line.id}
                        className={`${styles.badge} ${
                          !line.valid
                            ? styles.toneDanger
                            : line.runSupport.supported
                              ? styles.toneSuccess
                              : styles.toneWarning
                        }`}
                      >
                        {line.name}:{" "}
                        {!line.valid
                          ? t("factory.badgeInvalid")
                          : line.runSupport.supported
                            ? t("factory.badgeRunnable")
                            : t("factory.badgeUnsupported")}
                      </span>
                    ))}
                  </div>
                </div>
                <div className={styles.detailActions}>
                  <button
                    type="button"
                    className="btn secondary sm"
                    disabled={!snapshot || Object.keys(snapshot.boards).length === 0}
                    onClick={() => void pinToBoard()}
                  >
                    <Icon name="pin" size={13} />
                    {t("factory.pinBoard")}
                  </button>
                  <button type="button" className="btn ghost sm" onClick={requestUnlink}>
                    <Icon name="trash" size={13} />
                    {t("factory.unlink")}
                  </button>
                </div>
              </div>

              {!detail.exists || !detail.view ? (
                <div className={styles.errorBox} role="alert">
                  <Icon name="alert" size={16} />
                  <p>{t("factory.missingFolder", { path: detail.registration.path })}</p>
                  {detail.error ? <p className={styles.muted}>{detail.error}</p> : null}
                </div>
              ) : (
                <>
                  {lines.length > 1 ? (
                    <div
                      className={styles.lineTabs}
                      role="tablist"
                      aria-label={t("factory.lineLabel")}
                    >
                      {lines.map((line) => (
                        <button
                          key={line.id}
                          type="button"
                          role="tab"
                          aria-selected={lineId === line.id}
                          className={`${styles.lineTab} ${lineId === line.id ? styles.lineTabActive : ""}`}
                          onClick={() => setLineId(line.id)}
                        >
                          {line.name}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {activeLine ? (
                    <>
                      <div className={styles.lineHeader}>
                        <div>
                          <h3>{activeLine.name}</h3>
                          <p className={styles.monoSmall}>
                            {t("factory.lineHeading", {
                              name: activeLine.factory.name,
                              path: activeLine.path,
                            })}
                          </p>
                          <p className={styles.muted}>
                            {activeLine.factory.foreman
                              ? t("factory.foreman", { name: activeLine.factory.foreman })
                              : t("factory.noForeman")}{" "}
                            ·{" "}
                            {t("factory.repositories", { count: activeLine.factory.repositories })}
                          </p>
                        </div>
                        <span
                          className={`${styles.badge} ${
                            activeLine.valid && errors.length === 0
                              ? styles.toneSuccess
                              : styles.toneDanger
                          }`}
                        >
                          {activeLine.valid ? t("factory.valid") : t("factory.invalid")}
                        </span>
                      </div>

                      {(errors.length > 0 || warnings.length > 0) && (
                        <div className={styles.panel}>
                          <h3>{t("factory.diagnostics")}</h3>
                          <IssueList issues={errors} title={t("factory.errorsTitle")} />
                          <IssueList issues={warnings} title={t("factory.warningsTitle")} />
                        </div>
                      )}

                      {activeLine.runSupport.supported ? (
                        <p className={styles.supportedNote} role="status">
                          <Icon name="check" size={14} />
                          {t("factory.runSupported")}
                        </p>
                      ) : (
                        <div className={styles.blockersBox} role="alert">
                          <strong>{t("factory.runBlockers")}</strong>
                          <ul>
                            {activeLine.runSupport.blockers.map((blocker) => (
                              <li key={blocker}>{blocker}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {activeLine.valid && activeLine.runSupport.supported ? (
                        <form className={styles.panel} onSubmit={(event) => void startRun(event)}>
                          <div className={styles.panelHead}>
                            <h3>{t("factory.startRun")}</h3>
                          </div>
                          <label className="field">
                            {t("factory.runPromptLabel")}
                            <textarea
                              className={styles.textarea}
                              rows={3}
                              value={prompt}
                              placeholder={t("factory.runPromptPlaceholder")}
                              onChange={(event) => {
                                setPrompt(event.target.value);
                                if (runError) setRunError(null);
                              }}
                            />
                          </label>
                          {activeLine.graph.stages.length > 0 ? (
                            <label className="field">
                              {t("factory.runStageLabel")}
                              <select
                                className={styles.select}
                                value={startStage}
                                onChange={(event) => setStartStage(event.target.value)}
                              >
                                <option value="">{t("factory.runStageDefault")}</option>
                                {activeLine.graph.stages.map((stage) => (
                                  <option key={stage.name} value={stage.name}>
                                    {stage.displayName || stage.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          {runError ? (
                            <p className={styles.runError} role="alert">
                              <Icon name="alert" size={14} />
                              {runError}
                            </p>
                          ) : null}
                          <div className={styles.formActions}>
                            <button type="submit" className="btn primary sm" disabled={runBusy}>
                              <Icon name="play" size={13} />
                              {runBusy ? t("factory.starting") : t("factory.startRun")}
                            </button>
                          </div>
                        </form>
                      ) : null}

                      <div className={styles.panel}>
                        <h3>{t("factory.graphTitle")}</h3>
                        <FactoryGraph line={activeLine} />
                        <ul className={styles.stageList}>
                          {activeLine.graph.stages.map((stage) => (
                            <li key={stage.name} className={styles.stageListItem}>
                              <strong>{stage.displayName || stage.name}</strong>
                              <span className={styles.muted}>
                                {stage.worker ? t("factory.worker", { name: stage.worker }) : "—"}
                              </span>
                              {stage.description ? <span>{stage.description}</span> : null}
                              {stage.transitions.map((transition) => (
                                <span
                                  key={`${stage.name}-${transition.to}-${transition.when ?? "always"}`}
                                  className={styles.muted}
                                >
                                  → {transition.to}{" "}
                                  {transition.when
                                    ? t("factory.transitionWhen", { when: transition.when })
                                    : t("factory.transitionAlways")}
                                </span>
                              ))}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className={styles.panel}>
                        <h3>{t("factory.workers")}</h3>
                        {activeLine.workers.length === 0 ? (
                          <p className={styles.muted}>{t("factory.noWorkers")}</p>
                        ) : (
                          <ul className={styles.itemList}>
                            {activeLine.workers.map((worker) => (
                              <li key={worker.name} className={styles.cardItem}>
                                <div className={styles.cardItemHead}>
                                  <strong>{worker.name}</strong>
                                  <span className={`${styles.badge} ${styles.toneNeutral}`}>
                                    {worker.role}
                                  </span>
                                  <span className={styles.muted}>
                                    {worker.model ?? t("factory.modelUnset")}
                                  </span>
                                </div>
                                {worker.description ? <p>{worker.description}</p> : null}
                                <p className={styles.muted}>{worker.bodyPreview}</p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {activeLine.automations.length > 0 ? (
                        <div className={styles.panel}>
                          <h3>{t("factory.automations")}</h3>
                          <ul className={styles.itemList}>
                            {activeLine.automations.map((automation) => (
                              <li key={automation.name} className={styles.cardItem}>
                                <div className={styles.cardItemHead}>
                                  <strong>{automation.displayName || automation.name}</strong>
                                  <span
                                    className={`${styles.badge} ${
                                      automation.enabled ? styles.toneInfo : styles.toneNeutral
                                    }`}
                                  >
                                    {automation.enabled
                                      ? t("factory.enabled")
                                      : t("factory.disabled")}
                                  </span>
                                  {automation.stage ? (
                                    <span className={styles.muted}>{automation.stage}</span>
                                  ) : null}
                                </div>
                                <ul className={styles.triggerList}>
                                  {automation.triggers.map((trigger) => (
                                    <li
                                      key={`${automation.name}-${trigger.provider}-${trigger.event}-${trigger.cron ?? ""}-${trigger.scheduleName ?? ""}`}
                                    >
                                      {trigger.provider === "schedule" && trigger.cron
                                        ? t("factory.triggerSchedule", { cron: trigger.cron })
                                        : t("factory.triggerOther", {
                                            provider: trigger.provider,
                                            event: trigger.event,
                                          })}
                                    </li>
                                  ))}
                                </ul>
                                <p className={styles.muted}>{automation.bodyPreview}</p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {[
                        { key: "scorers", title: t("factory.scorers"), items: activeLine.scorers },
                        {
                          key: "benchmarks",
                          title: t("factory.benchmarks"),
                          items: activeLine.benchmarks,
                        },
                        { key: "runners", title: t("factory.runners"), items: activeLine.runners },
                        {
                          key: "webhooks",
                          title: t("factory.webhooks"),
                          items: activeLine.webhooks,
                        },
                      ]
                        .filter((group) => group.items.length > 0)
                        .map((group) => (
                          <div key={group.key} className={styles.panel}>
                            <h3>{group.title}</h3>
                            <ul className={styles.itemList}>
                              {group.items.map((item) => (
                                <li key={item.name} className={styles.cardItem}>
                                  <strong>{item.name}</strong>
                                  {item.description ? <p>{item.description}</p> : null}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}

                      {pendingGatesForFactory.length > 0 ? (
                        <section className={styles.panel} aria-labelledby="factoryPendingGates">
                          <h3 id="factoryPendingGates">{t("factory.pendingGates")}</h3>
                          <ul className={styles.itemList}>
                            {pendingGatesForFactory.map((gate) => (
                              <li key={gate.id} className={styles.gateCard}>
                                <div className={styles.cardItemHead}>
                                  <strong>{gate.gate}</strong>
                                  <span className={styles.muted}>{gate.stage}</span>
                                </div>
                                <p>
                                  <strong>{t("factory.gatePrompt")}:</strong> {gate.prompt}
                                </p>
                                <p className={styles.muted}>
                                  <strong>{t("factory.gateOutputs")}:</strong> {gate.outputs}
                                </p>
                                <label className="field">
                                  {t("factory.gateAnswerLabel")}
                                  <textarea
                                    className={styles.textarea}
                                    rows={2}
                                    value={gateAnswers[gate.id] ?? ""}
                                    placeholder={t("factory.gateAnswerPlaceholder")}
                                    onChange={(event) =>
                                      setGateAnswers((prev) => ({
                                        ...prev,
                                        [gate.id]: event.target.value,
                                      }))
                                    }
                                  />
                                </label>
                                <div className={styles.formActions}>
                                  <button
                                    type="button"
                                    className="btn primary sm"
                                    disabled={
                                      gateBusy === gate.id || !(gateAnswers[gate.id] ?? "").trim()
                                    }
                                    onClick={() => void answerGate(gate)}
                                  >
                                    {t("factory.gateAnswerSubmit")}
                                  </button>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </section>
                      ) : null}

                      <div
                        className={styles.tabs}
                        role="tablist"
                        aria-label={t("factory.runSectionTitle")}
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={tab === "runs"}
                          className={`${styles.lineTab} ${tab === "runs" ? styles.lineTabActive : ""}`}
                          onClick={() => setTab("runs")}
                        >
                          {t("factory.runSectionTitle")}
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={tab === "metrics"}
                          className={`${styles.lineTab} ${tab === "metrics" ? styles.lineTabActive : ""}`}
                          onClick={() => setTab("metrics")}
                        >
                          {t("factory.metricsTitle")}
                        </button>
                      </div>

                      {tab === "runs" ? (
                        <section className={styles.panel} aria-label={t("factory.runSectionTitle")}>
                          {lineRuns.length ? (
                            <div className={styles.runList}>
                              {lineRuns.map((item) => (
                                <RunCard
                                  key={item.run.id}
                                  detail={item}
                                  onCancel={(runId) => void cancelRun(runId)}
                                  onRetry={(runId) => void retryRun(runId)}
                                />
                              ))}
                            </div>
                          ) : (
                            <p className={styles.muted}>{t("factory.noRuns")}</p>
                          )}
                        </section>
                      ) : (
                        <MetricsPanel
                          factoryId={detail.registration.id}
                          lineId={activeLine.id}
                          lines={lines}
                        />
                      )}
                    </>
                  ) : (
                    <p className={styles.muted}>{t("factory.noneSelected")}</p>
                  )}
                </>
              )}
            </>
          ) : (
            <p className={styles.muted}>{t("factory.noneSelected")}</p>
          )}
        </section>
      </div>

      <TextPromptDialog
        open={dialog === "new"}
        onOpenChange={(open) => setDialog(open ? "new" : null)}
        title={t("factory.newDialogTitle")}
        description={t("factory.newDialogDesc")}
        label={t("factory.nameLabel")}
        submitLabel={t("factory.createSubmit")}
        onSubmit={handleDialogSubmit}
      />
      <TextPromptDialog
        open={dialog === "open"}
        onOpenChange={(open) => setDialog(open ? "open" : null)}
        title={t("factory.openDialogTitle")}
        description={t("factory.openDialogDesc")}
        label={t("factory.pathLabel")}
        submitLabel={t("factory.openSubmit")}
        onSubmit={handleDialogSubmit}
      />
    </main>
  );
}
