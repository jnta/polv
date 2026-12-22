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
  ReactFlowProvider,
  useReactFlow,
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
      <div className={styles.stageNodeTop}>
        <span className={styles.stageNodeName}>{stage.displayName || stage.name}</span>
        {stage.gates.length > 0 ? (
          <span className={styles.gateTag}>
            <Icon name="shield" size={11} />
            {t("factory.gateCount", { count: stage.gates.length })}
          </span>
        ) : null}
      </div>
      <div className={styles.stageNodeMeta}>
        {stage.worker ? t("factory.worker", { name: stage.worker }) : "—"}
      </div>
      <div className={styles.stageNodeTxt}>{stage.promptPreview || "—"}</div>
      <Handle type="source" position={Position.Right} className={styles.hiddenHandle} />
    </div>
  );
}

function TerminalFlowNode({ data }: NodeProps) {
  const { label, kind } = data as unknown as TerminalNodeData;
  return (
    <div
      className={`${styles.flowEnd} ${kind === "start" ? styles.flowEndStart : styles.flowEndEnd}`}
    >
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
  if (ms < 3_600_000) {
    const totalSeconds = Math.round(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = String(totalSeconds % 60).padStart(2, "0");
    return t("factory.durationMinSec", { minutes, seconds });
  }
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

type BadgeMeta = { className: string; icon: string; label: string };

function runStatusMeta(status: string): BadgeMeta {
  switch (status) {
    case "queued":
      return { className: styles.badgePlan, icon: "clock", label: t("factory.statusQueued") };
    case "running":
      return { className: styles.badgeLive, icon: "sparkle", label: t("factory.statusRunning") };
    case "waiting_gate":
      return {
        className: styles.badgeReview,
        icon: "shield",
        label: t("factory.statusWaitingGate"),
      };
    case "succeeded":
      return { className: styles.badgeDone, icon: "check", label: t("factory.statusSucceeded") };
    case "failed":
      return { className: styles.badgeRejected, icon: "alert", label: t("factory.statusFailed") };
    case "cancelled":
      return { className: styles.badgePlan, icon: "close", label: t("factory.statusCancelled") };
    default:
      return { className: styles.badgePlan, icon: "clock", label: status };
  }
}

function StatusBadge({ status }: { status: string }) {
  const meta = runStatusMeta(status);
  return (
    <span className={`${styles.badge} ${meta.className}`}>
      <Icon name={meta.icon} size={14} />
      {meta.label}
    </span>
  );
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

function stageDotClass(status: string): string {
  if (status === "succeeded") return styles.facRunStageDone;
  if (status === "failed" || status === "cancelled") return styles.facRunStageGate;
  if (status === "running") return styles.facRunStageRun;
  return "";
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
      position: { x: 0, y: 24 },
      data: { label: t("factory.start"), kind: "start" },
      draggable: false,
      selectable: false,
      connectable: false,
    },
    {
      id: "__end",
      type: "factoryTerminal",
      position: { x: endLevel * 250, y: 24 },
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
        position: { x: level * 250, y: 12 + index * 150 },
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
    labelStyle: { fontSize: 10, fill: "var(--lq-text-muted)" },
    labelBgStyle: { fill: "var(--lq-surface-subtle)" },
  }));
  return { nodes, edges };
}

function FactoryGraphInner({ line }: { line: FactoryLineView }) {
  const flow = useMemo(() => buildFlow(line), [line]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef(0);
  const { fitView } = useReactFlow();
  const refit = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      void fitView({ padding: 0.18, maxZoom: 1, duration: 0 });
    });
  }, [fitView]);
  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return;
    refit();
    const observer = new ResizeObserver(refit);
    observer.observe(element);
    return () => {
      cancelAnimationFrame(rafRef.current);
      observer.disconnect();
    };
  }, [refit]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refit when the selected line changes
  useEffect(() => {
    refit();
  }, [line.id, refit]);
  return (
    <div ref={wrapRef} className={styles.facGraphWrap}>
      <ReactFlow
        nodes={flow.nodes}
        edges={flow.edges}
        nodeTypes={FLOW_NODE_TYPES}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        fitView
        fitViewOptions={{ padding: 0.18, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={1.2}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
      </ReactFlow>
    </div>
  );
}

function FactoryGraph({ line }: { line: FactoryLineView }) {
  if (!line.graph.stages.length) {
    return <p className={styles.facMuted}>{t("factory.graphEmpty")}</p>;
  }
  return (
    <ReactFlowProvider>
      <FactoryGraphInner line={line} />
    </ReactFlowProvider>
  );
}

function IssueNotices({ issues }: { issues: FactoryIssue[] }) {
  if (!issues.length) return null;
  return (
    <div className={styles.facNoticeList}>
      {issues.map((issue) => (
        <div
          key={`${issue.path}-${issue.code}-${issue.message}`}
          className={`${styles.facNotice} ${
            issue.severity === "error" ? styles.facNoticeDanger : styles.facNoticeWarn
          }`}
        >
          <Icon name="alert" size={15} />
          <span>
            <code>{issue.path}</code> — {issue.message}
          </span>
        </div>
      ))}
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
  const { run, stages, attempts, events } = detail;
  const meta = runStatusMeta(run.status);
  const active = ["queued", "running", "waiting_gate"].includes(run.status);
  const triggerLabel = run.trigger.startsWith("schedule:")
    ? t("factory.runTriggerSchedule", { name: run.trigger.slice("schedule:".length) })
    : t("factory.runTriggerManual");
  return (
    <article className={styles.facRun} aria-label={run.id}>
      <div className={styles.facRunHead}>
        <span className={`${styles.badge} ${meta.className}`}>
          <Icon name={meta.icon} size={14} />
          {meta.label}
        </span>
        <span className={styles.facRunMeta}>
          {triggerLabel} · {t("factory.runCreated", { date: formatDate(run.createdAt) })}
        </span>
        {active || run.status === "failed" ? (
          <div className={styles.facRunActions}>
            {active ? (
              <button type="button" className="btn ghost sm" onClick={() => onCancel(run.id)}>
                <Icon name="close" size={13} />
                {t("factory.runCancel")}
              </button>
            ) : null}
            {run.status === "failed" ? (
              <button type="button" className="btn secondary sm" onClick={() => onRetry(run.id)}>
                <Icon name="refresh" size={13} />
                {t("factory.runRetry")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <p className={styles.facRunPrompt}>{run.prompt}</p>
      {run.error ? (
        <p className={styles.facRunError} role="alert">
          <Icon name="alert" size={14} />
          {run.error}
        </p>
      ) : null}
      {stages.length > 0 ? (
        <div className={styles.facRunStages}>
          {stages.map((stage) => {
            const duration =
              stage.startedAt && stage.finishedAt
                ? Math.max(0, stage.finishedAt - stage.startedAt)
                : null;
            const stageAttempts = attempts.filter((attempt) => attempt.stageRunId === stage.id);
            const retrySuffix =
              stageAttempts.length > 1
                ? ` · ${t("factory.runAttempt", { n: stageAttempts.length })}`
                : "";
            return (
              <span
                key={stage.id}
                className={`${styles.facRunStage} ${stageDotClass(stage.status)}`}
                title={t("factory.worker", { name: stage.worker })}
              >
                <span className={styles.facRunStageDot} aria-hidden="true" />
                <strong>{stage.stage}</strong> {stageStatusLabel(stage.status)}
                {duration !== null ? ` · ${formatDuration(duration)}` : ""}
                {retrySuffix}
              </span>
            );
          })}
        </div>
      ) : null}
      {events.length > 0 ? (
        <details className={styles.facEvents}>
          <summary>{t("factory.eventsCount", { count: events.length })}</summary>
          <ol className={styles.facEventList}>
            {events.map((event) => (
              <li key={event.id}>
                <span className={styles.mono}>{formatDate(event.createdAt)}</span>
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
  lineName,
  lines,
}: {
  factoryId: string;
  lineId: string;
  lineName: string;
  lines: FactoryLineView[];
}) {
  const [metrics, setMetrics] = useState<FactoryMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metricsLine, setMetricsLine] = useState(lineId);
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

  const periodLabel = useMemo(() => {
    if (!from && !to) return t("factory.metricsPeriod");
    return `${t("factory.metricsPeriod")} · ${from || "—"} – ${to || "—"}`;
  }, [from, to]);

  const lineCaption = metricsLine
    ? (lines.find((line) => line.id === metricsLine)?.name ?? lineName)
    : t("factory.metricsAllLines");

  return (
    <section className={styles.facSection} aria-labelledby="factoryMetricsTitle">
      <header className={styles.facSectionHead}>
        <h2 id="factoryMetricsTitle">{t("factory.metricsTitle")}</h2>
        <p>{t("factory.metricsDesc")}</p>
      </header>
      <div className={styles.facMetricsBar}>
        <label className={styles.facField}>
          <span>{t("factory.metricsLine")}</span>
          <select value={metricsLine} onChange={(event) => setMetricsLine(event.target.value)}>
            <option value="">{t("factory.metricsAllLines")}</option>
            {lines.map((line) => (
              <option key={line.id} value={line.id}>
                {line.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.facField}>
          <span>{t("factory.metricsFrom")}</span>
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label className={styles.facField}>
          <span>{t("factory.metricsTo")}</span>
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <button type="button" className="btn secondary" onClick={() => void load()}>
          <Icon name="refresh" size={14} />
          {t("factory.metricsRefresh")}
        </button>
      </div>
      {loading ? <p className={styles.facMuted}>{t("factory.metricsLoading")}</p> : null}
      {error ? (
        <p className={styles.facRunError} role="alert">
          <Icon name="alert" size={14} />
          {error}
        </p>
      ) : null}
      {metrics && !loading ? (
        <>
          <fieldset className={styles.facStatStrip} aria-label={t("factory.metricsTitle")}>
            <div className={styles.facStat}>
              <span>{t("factory.metricRuns")}</span>
              <strong>{metrics.runsTotal}</strong>
            </div>
            <div className={styles.facStat}>
              <span>{t("factory.metricSuccessRate")}</span>
              <strong>{formatPercent(metrics.successRate)}</strong>
            </div>
            <div className={styles.facStat}>
              <span>{t("factory.metricFailures")}</span>
              <strong>{metrics.failed}</strong>
            </div>
            <div className={styles.facStat}>
              <span>{t("factory.activeNow")}</span>
              <strong>{metrics.running + metrics.queued + metrics.waitingGate}</strong>
            </div>
            <div className={styles.facStat}>
              <span>{t("factory.metricAvgQueue")}</span>
              <strong>{formatDuration(metrics.avgQueueMs)}</strong>
            </div>
            <div className={styles.facStat}>
              <span>{t("factory.metricAvgDuration")}</span>
              <strong>{formatDuration(metrics.avgDurationMs)}</strong>
            </div>
            <div className={styles.facStat}>
              <span>{t("factory.metricAvgGateWait")}</span>
              <strong>{formatDuration(metrics.avgGateWaitMs)}</strong>
            </div>
            <div className={styles.facStat}>
              <span>{t("factory.metricRetries")}</span>
              <strong>{metrics.retriesTotal}</strong>
            </div>
          </fieldset>
          <p className={styles.facUsageNote}>
            <Icon name="shield" size={14} />
            <span>
              {metrics.usageAvailable
                ? `${t("factory.metricTokens")}: ${t("factory.tokensValue", {
                    input: metrics.tokensInput ?? 0,
                    output: metrics.tokensOutput ?? 0,
                  })} · ${t("factory.metricCost")}: ${t("factory.costValue", {
                    value: (metrics.costUsd ?? 0).toFixed(4),
                  })}`
                : t("factory.metricUsageUnavailable")}
            </span>
          </p>

          <div className={styles.facSubhead}>
            <h3>{t("factory.metricThroughputTitle")}</h3>
            <span>{periodLabel}</span>
          </div>
          {metrics.throughput.length ? (
            <div className={styles.facTableWrap}>
              <table className={styles.facTable}>
                <thead>
                  <tr>
                    <th>{t("factory.dayHeader")}</th>
                    <th>{t("factory.totalHeader")}</th>
                    <th>{t("factory.metricSucceededHeader")}</th>
                    <th>{t("factory.metricFailedHeader")}</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.throughput.map((day) => (
                    <tr key={day.date}>
                      <td>{day.date}</td>
                      <td>{day.total}</td>
                      <td>{day.succeeded}</td>
                      <td>{day.failed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.facMuted}>{t("factory.metricEmpty")}</p>
          )}

          <div className={styles.facSubhead}>
            <h3>{t("factory.metricStagesTitle")}</h3>
            <span>{lineCaption}</span>
          </div>
          {metrics.stages.length ? (
            <div className={styles.facTableWrap}>
              <table className={styles.facTable}>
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
            <p className={styles.facMuted}>{t("factory.metricEmpty")}</p>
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

  const activeLineRuns = useMemo(() => {
    if (!detail || !activeLine) return [];
    return factoryRuns.filter(
      (item) => item.run.factoryId === detail.registration.id && item.run.lineId === activeLine.id,
    );
  }, [factoryRuns, detail, activeLine]);

  const pendingGatesForLine = useMemo(() => {
    const runIds = new Set(activeLineRuns.map((item) => item.run.id));
    return factoryPendingGates.filter((gate) => runIds.has(gate.runId));
  }, [factoryPendingGates, activeLineRuns]);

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

  const factoryErrors = detail?.view
    ? detail.view.diagnostics.filter((issue) => issue.severity === "error")
    : [];
  const factoryWarnings = detail?.view
    ? detail.view.diagnostics.filter((issue) => issue.severity === "warning")
    : [];
  const activeErrors = activeLine
    ? activeLine.diagnostics.filter((issue) => issue.severity === "error")
    : [];
  const activeWarnings = activeLine
    ? activeLine.diagnostics.filter((issue) => issue.severity === "warning")
    : [];
  const allErrors = [...factoryErrors, ...activeErrors];
  const allWarnings = [...factoryWarnings, ...activeWarnings];
  const overallValid =
    Boolean(detail?.view) &&
    lines.length > 0 &&
    lines.every((line) => line.valid) &&
    factoryErrors.length === 0;

  const newFactoryButton = (
    <button type="button" className="btn primary sm" onClick={() => setDialog("new")}>
      <Icon name="plus" size={14} />
      {t("factory.new")}
    </button>
  );
  const openFolderButton = (
    <button type="button" className="btn secondary sm" onClick={() => setDialog("open")}>
      <Icon name="folder" size={14} />
      {t("factory.openFolder")}
    </button>
  );

  return (
    <main className={styles.factoryPage}>
      <div className={styles.factoryInner}>
        <header className={styles.facHead}>
          <div>
            <h1 ref={headingRef} tabIndex={-1}>
              {t("factory.title")}
            </h1>
            <p>{t("factory.subtitle")}</p>
          </div>
          <div className={styles.facHeadActions}>
            {newFactoryButton}
            {openFolderButton}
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
          <p className={styles.facRunError} role="alert">
            <Icon name="alert" size={14} />
            {listError}
          </p>
        ) : null}

        <div className={styles.facLayout}>
          <aside className={styles.facAside} aria-label={t("factory.factoriesLabel")}>
            <div className={styles.facAsideHead}>
              <span>{t("factory.factoriesLabel")}</span>
              <span>{list.length}</span>
            </div>
            {listLoading ? <p className={styles.facMuted}>{t("factory.loading")}</p> : null}
            {!listLoading && !list.length ? (
              <p className={styles.facAsideEmpty}>{t("factory.emptyBody")}</p>
            ) : null}
            {list.length ? (
              <div className={styles.facList}>
                {list.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`${styles.facItem} ${selectedId === item.id ? styles.facItemActive : ""}`}
                    aria-current={selectedId === item.id ? "true" : undefined}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <span
                      className={`${styles.facItemIcon} ${!item.exists || !item.valid ? styles.facItemIconWarn : ""}`}
                      aria-hidden="true"
                    >
                      <Icon name={!item.exists || !item.valid ? "alert" : "layers"} size={16} />
                    </span>
                    <span className={styles.facItemTxt}>
                      <strong>{item.name}</strong>
                      <span className={styles.facItemPath} title={item.path}>
                        {item.path}
                      </span>
                      <span className={styles.facItemMeta}>
                        {item.lineCount} {t("factory.line").toLowerCase()} ·{" "}
                        {!item.exists
                          ? t("factory.badgeMissing").toLowerCase()
                          : item.valid
                            ? t("factory.valid").toLowerCase()
                            : t("factory.badgeInvalid").toLowerCase()}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            <label className={styles.facLimit}>
              <span>{t("factory.maxConcurrentLabel")}</span>
              <input
                className={styles.facNum}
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
              <small>{t("factory.maxConcurrentHint")}</small>
            </label>
            <p className={styles.facAsideNote}>
              <Icon name="shield" size={14} />
              <span>{t("factory.archiveNote")}</span>
            </p>
          </aside>

          <div className={styles.facMain}>
            {!selectedId ? (
              <div className={styles.facEmptyState}>
                <span className={styles.facEmptyIcon} aria-hidden="true">
                  <Icon name="layers" size={22} />
                </span>
                <h2>{t("factory.emptyTitle")}</h2>
                <p>{t("factory.emptyBody")}</p>
              </div>
            ) : detailLoading && !detail ? (
              <p className={styles.facMuted}>{t("factory.loading")}</p>
            ) : detailError ? (
              <p className={styles.facRunError} role="alert">
                <Icon name="alert" size={14} />
                {detailError}
              </p>
            ) : detail ? (
              <>
                <header className={styles.facFactoryHead}>
                  <div className={styles.facFactoryTitle}>
                    <h2>{detail.registration.name}</h2>
                    <p className={styles.mono}>{detail.registration.path}</p>
                    <div className={styles.facBadges}>
                      <span className={`${styles.badge} ${styles.badgeSoft}`}>
                        {detail.view?.kind === "manifest"
                          ? t("factory.kindManifest")
                          : t("factory.kindSingle")}
                      </span>
                      <span
                        className={`${styles.badge} ${
                          overallValid ? styles.badgeDone : styles.badgeRejected
                        }`}
                      >
                        <Icon name={overallValid ? "check" : "alert"} size={14} />
                        {overallValid ? t("factory.valid") : t("factory.invalid")}
                      </span>
                      {activeLine ? (
                        <span
                          className={`${styles.badge} ${
                            activeLine.runSupport.supported ? styles.badgeLive : styles.badgeReview
                          }`}
                        >
                          {activeLine.runSupport.supported
                            ? t("factory.badgeRunnable")
                            : t("factory.badgeUnsupported")}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className={styles.facFactoryActions}>
                    <button
                      type="button"
                      className="btn secondary sm"
                      disabled={!snapshot || Object.keys(snapshot.boards).length === 0}
                      onClick={() => void pinToBoard()}
                    >
                      <Icon name="pin" size={14} />
                      {t("factory.pinBoard")}
                    </button>
                    <button type="button" className="btn ghost sm" onClick={requestUnlink}>
                      <Icon name="trash" size={14} />
                      {t("factory.unlink")}
                    </button>
                  </div>
                </header>

                {!detail.exists || !detail.view ? (
                  <div className={styles.facErrorBox} role="alert">
                    <p>{t("factory.missingFolder", { path: detail.registration.path })}</p>
                    {detail.error ? <p className={styles.facMuted}>{detail.error}</p> : null}
                  </div>
                ) : lines.length === 0 ? (
                  <p className={styles.facMuted}>{t("factory.noneSelected")}</p>
                ) : (
                  <>
                    {lines.length > 1 ? (
                      <div
                        className={styles.facLineTabs}
                        role="tablist"
                        aria-label={t("factory.lineLabel")}
                      >
                        {lines.map((line) => (
                          <button
                            key={line.id}
                            type="button"
                            role="tab"
                            aria-selected={lineId === line.id}
                            className={`${styles.facLineTab} ${lineId === line.id ? styles.facLineTabActive : ""}`}
                            onClick={() => setLineId(line.id)}
                          >
                            {line.name}
                          </button>
                        ))}
                      </div>
                    ) : null}

                    {activeLine ? (
                      <>
                        <section className={styles.facSheet} aria-labelledby="factoryLineTitle">
                          <section className={styles.facSection}>
                            <header className={styles.facLineHead}>
                              <div>
                                <h2 id="factoryLineTitle">{activeLine.name}</h2>
                                <p className={styles.facLineMeta}>
                                  <span>
                                    {t("factory.lineMeta", {
                                      foreman: activeLine.factory.foreman ?? "—",
                                      repos: activeLine.factory.repositories,
                                      version: activeLine.factory.schemaVersion ?? "—",
                                    })}
                                  </span>
                                </p>
                              </div>
                              <span
                                className={`${styles.badge} ${
                                  activeLine.valid ? styles.badgeDone : styles.badgeRejected
                                }`}
                              >
                                <Icon name={activeLine.valid ? "check" : "alert"} size={14} />
                                {activeLine.valid ? t("factory.valid") : t("factory.invalid")}
                              </span>
                            </header>
                            {activeLine.runSupport.supported ? (
                              <div className={`${styles.facNotice} ${styles.facNoticeOk}`}>
                                <Icon name="shield" size={15} />
                                <span>{t("factory.runSupported")}</span>
                              </div>
                            ) : (
                              <div
                                className={`${styles.facNotice} ${styles.facNoticeDanger}`}
                                role="alert"
                              >
                                <Icon name="alert" size={15} />
                                <div>
                                  <strong>{t("factory.runBlockers")}</strong>
                                  <ul>
                                    {activeLine.runSupport.blockers.map((blocker) => (
                                      <li key={blocker}>{blocker}</li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                            )}
                            <IssueNotices issues={allErrors} />
                            <IssueNotices issues={allWarnings} />
                          </section>

                          {activeLine.valid && activeLine.runSupport.supported ? (
                            <section
                              className={styles.facSection}
                              aria-labelledby="factoryRunFormTitle"
                            >
                              <header className={styles.facSectionHead}>
                                <h2 id="factoryRunFormTitle">{t("factory.startRun")}</h2>
                                <p>{t("factory.runSectionDesc")}</p>
                              </header>
                              <form
                                className={styles.facForm}
                                onSubmit={(event) => void startRun(event)}
                              >
                                <label className={styles.facField}>
                                  <span>{t("factory.runPromptLabel")}</span>
                                  <textarea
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
                                  <label className={styles.facField}>
                                    <span>{t("factory.runStageLabel")}</span>
                                    <select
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
                                  <p className={styles.facRunError} role="alert">
                                    <Icon name="alert" size={14} />
                                    {runError}
                                  </p>
                                ) : null}
                                <div className={styles.facFormActions}>
                                  <button
                                    type="submit"
                                    className="btn primary sm"
                                    disabled={runBusy}
                                  >
                                    <Icon name="play" size={14} />
                                    {runBusy ? t("factory.starting") : t("factory.startRun")}
                                  </button>
                                </div>
                              </form>
                            </section>
                          ) : null}

                          <section
                            className={styles.facSection}
                            aria-labelledby="factoryGraphTitle"
                          >
                            <header className={styles.facSectionHead}>
                              <h2 id="factoryGraphTitle">{t("factory.graphTitle")}</h2>
                              <p>{t("factory.graphSectionDesc")}</p>
                            </header>
                            <FactoryGraph line={activeLine} />
                            {activeLine.graph.stages.length > 0 ? (
                              <div className={styles.facRows}>
                                {activeLine.graph.stages.map((stage) => {
                                  const stageBadge = stage.imported
                                    ? t("factory.stageBadgeImported")
                                    : stage.nested
                                      ? t("factory.stageBadgeNested")
                                      : stage.gates.length > 0
                                        ? t("factory.stageBadgeGate")
                                        : t("factory.stageBadgeLeaf");
                                  return (
                                    <div key={stage.name} className={styles.facRow}>
                                      <div className={styles.facRowTxt}>
                                        <strong>{stage.displayName || stage.name}</strong>
                                        <span className={styles.facMeta}>
                                          {stage.worker
                                            ? t("factory.stagePromptLine", {
                                                worker: stage.worker,
                                                prompt: stage.promptPreview || "—",
                                              })
                                            : t("factory.stagePromptNoWorker", {
                                                prompt: stage.promptPreview || "—",
                                              })}
                                        </span>
                                        {stage.transitions.length > 0 ? (
                                          <span className={styles.facTransition}>
                                            {stage.transitions.map((transition) => (
                                              <span
                                                key={`${stage.name}-${transition.to}-${transition.when ?? "always"}`}
                                              >
                                                → <b>{transition.to}</b>{" "}
                                                {transition.when
                                                  ? t("factory.transitionWhen", {
                                                      when: transition.when,
                                                    })
                                                  : t("factory.transitionAlways")}
                                              </span>
                                            ))}
                                          </span>
                                        ) : null}
                                      </div>
                                      <span className={`${styles.badge} ${styles.badgeSoft}`}>
                                        {stageBadge}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}
                          </section>

                          <section
                            className={styles.facSection}
                            aria-labelledby="factoryWorkersTitle"
                          >
                            <header className={styles.facSectionHead}>
                              <h2 id="factoryWorkersTitle">{t("factory.workers")}</h2>
                              <p>{t("factory.workersDesc")}</p>
                            </header>
                            {activeLine.workers.length === 0 ? (
                              <p className={styles.facMuted}>{t("factory.noWorkers")}</p>
                            ) : (
                              <div className={styles.facRows}>
                                {activeLine.workers.map((worker) => (
                                  <div key={worker.name} className={styles.facRow}>
                                    <div className={styles.facWorker}>
                                      <span
                                        className={`${styles.facIconTile} ${
                                          worker.role === "foreman" ? styles.facIconTileInfo : ""
                                        }`}
                                        aria-hidden="true"
                                      >
                                        <Icon
                                          name={worker.role === "foreman" ? "layers" : "file"}
                                          size={16}
                                        />
                                      </span>
                                      <div className={styles.facRowTxt}>
                                        <strong>{worker.name}</strong>
                                        <span className={styles.facMeta}>
                                          {t("factory.workerLine", {
                                            role: worker.role,
                                            model: worker.model ?? t("factory.modelUnset"),
                                          })}
                                        </span>
                                        {worker.description || worker.bodyPreview ? (
                                          <span className={styles.facPromptPreview}>
                                            {worker.description || worker.bodyPreview}
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>
                                    <span className={`${styles.badge} ${styles.badgeSoft}`}>
                                      {worker.role}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </section>

                          {activeLine.automations.length > 0 ? (
                            <section
                              className={styles.facSection}
                              aria-labelledby="factoryAutomationsTitle"
                            >
                              <header className={styles.facSectionHead}>
                                <h2 id="factoryAutomationsTitle">{t("factory.automations")}</h2>
                                <p>{t("factory.automationsDesc")}</p>
                              </header>
                              <div className={styles.facRows}>
                                {activeLine.automations.map((automation) => {
                                  const triggers = automation.triggers.map((trigger) =>
                                    trigger.provider === "schedule" && trigger.cron
                                      ? t("factory.triggerSchedule", { cron: trigger.cron })
                                      : t("factory.triggerOther", {
                                          provider: trigger.provider,
                                          event: trigger.event,
                                        }),
                                  );
                                  const metaParts = [...triggers];
                                  if (automation.stage) {
                                    metaParts.push(
                                      t("factory.automationStage", { stage: automation.stage }),
                                    );
                                  }
                                  return (
                                    <div key={automation.name} className={styles.facRow}>
                                      <div className={styles.facRowTxt}>
                                        <strong>{automation.displayName || automation.name}</strong>
                                        <span className={styles.facMeta}>
                                          {metaParts.join(" · ")}
                                        </span>
                                        {automation.bodyPreview ? (
                                          <span className={styles.facPromptPreview}>
                                            {automation.bodyPreview}
                                          </span>
                                        ) : null}
                                      </div>
                                      <span
                                        className={`${styles.badge} ${
                                          automation.enabled ? styles.badgePlan : styles.badgeSoft
                                        }`}
                                      >
                                        {automation.enabled
                                          ? t("factory.enabled")
                                          : t("factory.disabled")}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </section>
                          ) : null}

                          {[
                            {
                              key: "scorers",
                              title: t("factory.scorers"),
                              items: activeLine.scorers,
                            },
                            {
                              key: "benchmarks",
                              title: t("factory.benchmarks"),
                              items: activeLine.benchmarks,
                            },
                            {
                              key: "runners",
                              title: t("factory.runners"),
                              items: activeLine.runners,
                            },
                            {
                              key: "webhooks",
                              title: t("factory.webhooks"),
                              items: activeLine.webhooks,
                            },
                          ]
                            .filter((group) => group.items.length > 0)
                            .map((group) => (
                              <section
                                key={group.key}
                                className={styles.facSection}
                                aria-label={group.title}
                              >
                                <header className={styles.facSectionHead}>
                                  <h2>{group.title}</h2>
                                </header>
                                <div className={styles.facRows}>
                                  {group.items.map((item) => (
                                    <div key={item.name} className={styles.facRow}>
                                      <div className={styles.facRowTxt}>
                                        <strong>{item.name}</strong>
                                        {item.description ? (
                                          <span className={styles.facMeta}>{item.description}</span>
                                        ) : null}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </section>
                            ))}
                        </section>

                        <section
                          className={styles.facSheet}
                          aria-label={t("factory.runSectionTitle")}
                        >
                          <div
                            className={styles.facRunTabs}
                            role="tablist"
                            aria-label={t("factory.runSectionTitle")}
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={tab === "runs"}
                              className={`${styles.facRunTab} ${tab === "runs" ? styles.facRunTabActive : ""}`}
                              onClick={() => setTab("runs")}
                            >
                              {t("factory.runSectionTitle")}
                              <span className={styles.facRunTabCount}>{activeLineRuns.length}</span>
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={tab === "metrics"}
                              className={`${styles.facRunTab} ${tab === "metrics" ? styles.facRunTabActive : ""}`}
                              onClick={() => setTab("metrics")}
                            >
                              {t("factory.metricsTitle")}
                            </button>
                          </div>

                          {tab === "runs" ? (
                            <>
                              {pendingGatesForLine.length > 0 ? (
                                <section
                                  className={styles.facSection}
                                  aria-labelledby="factoryGateSectionTitle"
                                >
                                  <header className={styles.facSectionHead}>
                                    <h2 id="factoryGateSectionTitle">
                                      {t("factory.gateSectionTitle")}
                                    </h2>
                                    <p>{t("factory.gateSectionDesc")}</p>
                                  </header>
                                  {pendingGatesForLine.map((gate) => (
                                    <div key={gate.id} className={styles.facGate}>
                                      <div className={styles.facGateHead}>
                                        <StatusBadge status="waiting_gate" />
                                        <strong>{gate.gate}</strong>
                                        <span className={styles.facGateMeta}>
                                          {gate.stage} · {activeLine.name}
                                        </span>
                                      </div>
                                      <p>{gate.prompt}</p>
                                      <p className={styles.facGateExpected}>
                                        <b>{t("factory.gateExpected")}:</b> {gate.outputs}
                                      </p>
                                      <label className={styles.facField}>
                                        <span>{t("factory.gateAnswerLabel")}</span>
                                        <textarea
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
                                      <div className={styles.facFormActions}>
                                        <button
                                          type="button"
                                          className="btn primary sm"
                                          disabled={
                                            gateBusy === gate.id ||
                                            !(gateAnswers[gate.id] ?? "").trim()
                                          }
                                          onClick={() => void answerGate(gate)}
                                        >
                                          {t("factory.gateAnswerSubmit")}
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </section>
                              ) : null}

                              <section
                                className={styles.facSection}
                                aria-labelledby="factoryRunsTitle"
                              >
                                <header className={styles.facSectionHead}>
                                  <h2 id="factoryRunsTitle">{t("factory.runSectionTitle")}</h2>
                                  <p>{t("factory.runsDesc")}</p>
                                </header>
                                {activeLineRuns.length ? (
                                  <div className={styles.facRuns}>
                                    {activeLineRuns.map((item) => (
                                      <RunCard
                                        key={item.run.id}
                                        detail={item}
                                        onCancel={(runId) => void cancelRun(runId)}
                                        onRetry={(runId) => void retryRun(runId)}
                                      />
                                    ))}
                                  </div>
                                ) : (
                                  <p className={styles.facMuted}>{t("factory.noRuns")}</p>
                                )}
                              </section>
                            </>
                          ) : (
                            <MetricsPanel
                              factoryId={detail.registration.id}
                              lineId={activeLine.id}
                              lineName={activeLine.name}
                              lines={lines}
                            />
                          )}
                        </section>
                      </>
                    ) : (
                      <p className={styles.facMuted}>{t("factory.noneSelected")}</p>
                    )}
                  </>
                )}
              </>
            ) : (
              <p className={styles.facMuted}>{t("factory.noneSelected")}</p>
            )}
          </div>
        </div>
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
