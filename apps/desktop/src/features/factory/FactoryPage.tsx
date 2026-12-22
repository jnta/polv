import * as Dialog from "@radix-ui/react-dialog";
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
  FactoryIssue,
  FactoryLineView,
  FactoryListResponse,
  FactoryMetrics,
  FactoryOverview,
  FactoryRegistration,
  FactoryStageInfo,
} from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import styles from "./FactoryPage.module.css";

type StageNodeData = { stage: FactoryStageInfo; selected: boolean };
type TerminalNodeData = { label: string; kind: "start" | "end" };

function StageFlowNode({ data }: NodeProps) {
  const { stage, selected } = data as unknown as StageNodeData;
  return (
    <div className={`${styles.stageNode} ${selected ? styles.stageNodeSelected : ""}`}>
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

function buildFlow(
  line: FactoryLineView,
  selectedStage: string | null,
): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const stages = line.graph.stages;
  const levels = new Map<string, number>();
  for (const stage of stages) levels.set(stage.name, 1);
  for (let i = 0; i < stages.length + 1; i += 1) {
    for (const edge of line.graph.edges) {
      if (edge.from === "start" || edge.to === "end" || edge.to === "start") continue;
      if (!levels.has(edge.from) || !levels.has(edge.to)) continue;
      const fromLevel = levels.get(edge.from) ?? 1;
      const toLevel = levels.get(edge.to) ?? 1;
      if (toLevel <= fromLevel) {
        if (edge.from === edge.to) continue;
        levels.set(edge.to, fromLevel + 1);
      }
    }
  }
  let maxLevel = 1;
  for (const level of levels.values()) maxLevel = Math.max(maxLevel, level);
  const endLevel = maxLevel + 1;
  const byLevel = new Map<number, FactoryStageInfo[]>();
  for (const stage of stages) {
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
    const stageList = byLevel.get(level) ?? [];
    stageList.forEach((stage, index) => {
      nodes.push({
        id: stage.name,
        type: "factoryStage",
        position: { x: level * 250, y: 12 + index * 150 },
        data: { stage, selected: selectedStage === stage.name },
        draggable: false,
        selectable: false,
        connectable: false,
      });
    });
  }
  const edges: FlowEdge[] = line.graph.edges.map((edge, index) => {
    const source = edge.from === "start" ? "__start" : edge.from;
    const target = edge.to === "end" ? "__end" : edge.to;
    const conditional = Boolean(edge.when);
    return {
      id: edge.id || `${edge.from}-${edge.to}-${index}`,
      source,
      target,
      label: edge.when ? t("factory.transitionWhen", { when: edge.when }) : undefined,
      markerEnd: { type: MarkerType.ArrowClosed },
      className: conditional ? styles.flowEdgeDashed : styles.flowEdge,
      labelStyle: { fontSize: 11, fill: "var(--lq-text-muted)" },
      labelBgStyle: { fill: "var(--lq-surface-subtle)" },
    };
  });
  return { nodes, edges };
}

function FactoryGraphInner({
  line,
  selectedStage,
  onSelectStage,
}: {
  line: FactoryLineView;
  selectedStage: string | null;
  onSelectStage: (stage: string) => void;
}) {
  const flow = useMemo(() => buildFlow(line, selectedStage), [line, selectedStage]);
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
        onNodeClick={(_event, node) => {
          if (node.id !== "__start" && node.id !== "__end") onSelectStage(node.id);
        }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
      </ReactFlow>
    </div>
  );
}

function FactoryGraph(props: {
  line: FactoryLineView;
  selectedStage: string | null;
  onSelectStage: (stage: string) => void;
}) {
  if (!props.line.graph.stages.length) {
    return <p className={styles.facMuted}>{t("factory.graphEmpty")}</p>;
  }
  return (
    <ReactFlowProvider>
      <FactoryGraphInner {...props} />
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

function StageInspector({ line, stageName }: { line: FactoryLineView; stageName: string | null }) {
  const stage =
    line.graph.stages.find((item) => item.name === stageName) ?? line.graph.stages[0] ?? null;
  if (!stage) return null;
  return (
    <aside className={styles.stageInspector} aria-label={t("factory.stageInspectorLabel")}>
      <h3>{stage.displayName || stage.name}</h3>
      <div className={styles.inspectorBlock}>
        <span className={styles.inspectorK}>{t("factory.inspectorWorker")}</span>
        <p>{stage.worker ? t("factory.worker", { name: stage.worker }) : "—"}</p>
      </div>
      {stage.description ? (
        <div className={styles.inspectorBlock}>
          <span className={styles.inspectorK}>{t("factory.inspectorDescription")}</span>
          <p>{stage.description}</p>
        </div>
      ) : null}
      <div className={styles.inspectorBlock}>
        <span className={styles.inspectorK}>{t("factory.inspectorPrompt")}</span>
        <p>{stage.promptPreview || "—"}</p>
      </div>
      {stage.inputs ? (
        <div className={styles.inspectorBlock}>
          <span className={styles.inspectorK}>{t("factory.inspectorInputs")}</span>
          <p>{stage.inputs}</p>
        </div>
      ) : null}
      {stage.outputs ? (
        <div className={styles.inspectorBlock}>
          <span className={styles.inspectorK}>{t("factory.inspectorOutputs")}</span>
          <p>{stage.outputs}</p>
        </div>
      ) : null}
      {stage.gates.length > 0 ? (
        <div className={styles.inspectorBlock}>
          <span className={styles.inspectorK}>{t("factory.inspectorGates")}</span>
          {stage.gates.map((gate) => (
            <div key={gate.name} className={styles.inspectorGate}>
              <strong>{gate.name}</strong>
              <p>{gate.prompt}</p>
              <p>
                <b>{t("factory.gateExpected")}:</b> {gate.outputs}
              </p>
              {gate.when ? (
                <p>
                  <b>{t("factory.inspectorGateWhen")}:</b> {gate.when}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className={styles.inspectorBlock}>
        <span className={styles.inspectorK}>{t("factory.inspectorTransitions")}</span>
        {stage.transitions.length ? (
          <ul className={styles.inspectorList}>
            {stage.transitions.map((transition) => (
              <li key={`${stage.name}-${transition.to}-${transition.when ?? "always"}`}>
                → <b>{transition.to}</b>{" "}
                {transition.when
                  ? t("factory.transitionWhen", { when: transition.when })
                  : t("factory.transitionAlways")}
              </li>
            ))}
          </ul>
        ) : (
          <p>—</p>
        )}
      </div>
      {stage.nested || stage.imported ? (
        <div className={`${styles.facNotice} ${styles.facNoticeWarn}`}>
          <Icon name="alert" size={15} />
          <span>
            {stage.imported ? t("factory.stageBadgeImported") : t("factory.stageBadgeNested")}
          </span>
        </div>
      ) : null}
    </aside>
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
              <span>{t("factory.metricOrders")}</span>
              <strong>{metrics.runsTotal}</strong>
            </div>
            <div className={styles.facStat}>
              <span>{t("factory.metricSuccessRate")}</span>
              <strong>
                {metrics.successRate === null || metrics.successRate === undefined
                  ? "—"
                  : t("factory.percent", { value: Math.round(metrics.successRate * 100) })}
              </strong>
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
            <span>{t("factory.metricsPeriod")}</span>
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

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return t("factory.durationMs", { value: Math.round(ms) });
  if (ms < 60_000) return t("factory.durationS", { value: (ms / 1000).toFixed(1) });
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return t("factory.durationMinSec", { minutes, seconds });
}

export function FactoryPage() {
  const view = useWorkspace((s) => s.view);
  const snapshot = useWorkspace((s) => s.snapshot);
  const showToast = useWorkspace((s) => s.showToast);
  const openConfirm = useWorkspace((s) => s.openConfirm);
  const setPreference = useWorkspace((s) => s.setPreference);
  const loadFactoryRegistry = useWorkspace((s) => s.loadFactoryRegistry);
  const openFactoryRoom = useWorkspace((s) => s.openFactoryRoom);
  const setView = useWorkspace((s) => s.setView);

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
  const [detailTab, setDetailTab] = useState<"blueprint" | "metrics">("blueprint");
  const [selectedStage, setSelectedStage] = useState<string | null>(null);
  const [instanceOpen, setInstanceOpen] = useState(false);
  const [instanceBoard, setInstanceBoard] = useState("");
  const [instanceTitle, setInstanceTitle] = useState("");
  const [instanceBusy, setInstanceBusy] = useState(false);
  const [instanceError, setInstanceError] = useState<string | null>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const loadList = useCallback(
    async (preferId?: string) => {
      try {
        const res = await invoke<FactoryListResponse>("factory_list");
        setList(res.factories);
        setListError(null);
        setSelectedId((current) => {
          const wanted = preferId || current;
          if (wanted && res.factories.some((f) => f.id === wanted)) return wanted;
          return res.factories[0]?.id ?? "";
        });
        await loadFactoryRegistry();
      } catch (err) {
        setListError(err instanceof Error ? err.message : t("factory.errorLoad"));
      } finally {
        setListLoading(false);
      }
    },
    [loadFactoryRegistry],
  );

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

  const lines = useMemo(() => detail?.view?.lines ?? [], [detail]);
  const activeLine = lines.find((line) => line.id === lineId) ?? lines[0] ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset selected stage when line changes
  useEffect(() => {
    if (!activeLine) {
      setSelectedStage(null);
      return;
    }
    const gated = activeLine.graph.stages.find((stage) => stage.gates.length > 0);
    setSelectedStage(gated?.name ?? activeLine.graph.stages[0]?.name ?? null);
  }, [lineId, selectedId]);

  const boards = useMemo(
    () => (snapshot ? Object.values(snapshot.boards).sort((a, b) => a.y - b.y || a.x - b.x) : []),
    [snapshot],
  );

  const instances = useMemo(() => {
    if (!snapshot || !detail || !activeLine) return [];
    return snapshot.nodes.filter(
      (node) =>
        node.type === "factory" &&
        node.factoryId === detail.registration.id &&
        (node.lineId ?? activeLine.id) === activeLine.id,
    );
  }, [snapshot, detail, activeLine]);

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

  function openInstanceDialog() {
    if (!detail || !activeLine) return;
    const firstBoard = boards.find((board) => board.layout !== "roadmap") ?? boards[0];
    setInstanceBoard(firstBoard?.id ?? "");
    setInstanceTitle(`${detail.registration.name} · ${activeLine.name}`);
    setInstanceError(null);
    setInstanceOpen(true);
  }

  async function createInstance(event: React.FormEvent) {
    event.preventDefault();
    if (!detail || !activeLine || !instanceBoard) return;
    const title = instanceTitle.trim();
    if (!title) {
      setInstanceError(t("factory.instanceTitleRequired"));
      return;
    }
    setInstanceBusy(true);
    setInstanceError(null);
    try {
      const board = snapshot?.boards[instanceBoard];
      const existing =
        snapshot?.nodes.filter((node) => node.board === instanceBoard && node.type === "factory")
          .length ?? 0;
      const x = Math.max(
        16,
        Math.min(60 + (existing % 2) * 40, Math.max(16, (board?.w ?? 1160) - 1080)),
      );
      const y = 112 + existing * 40;
      await useWorkspace.getState().createNode({
        kind: "factory",
        board: instanceBoard,
        title,
        x,
        y,
        w: 1040,
        h: 440,
        factoryId: detail.registration.id,
        lineId: activeLine.id,
        defaultPrompt: "",
        contextNodeIds: [],
        startStage: "",
        automations: {},
      });
      await loadFactoryRegistry();
      setInstanceOpen(false);
      showToast(t("factory.instanceCreated", { name: title }));
      setView(instanceBoard);
    } catch (err) {
      setInstanceError(err instanceof Error ? err.message : t("factory.errorGeneric"));
    } finally {
      setInstanceBusy(false);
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
                      disabled={!activeLine || boards.length === 0}
                      onClick={openInstanceDialog}
                    >
                      <Icon name="layers" size={14} />
                      {t("factory.addInstanceToBoard")}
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
                      <section
                        className={styles.facSheet}
                        aria-label={t("factory.definitionTitle")}
                      >
                        <div
                          className={styles.facRunTabs}
                          role="tablist"
                          aria-label={t("factory.definitionTitle")}
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={detailTab === "blueprint"}
                            className={`${styles.facRunTab} ${detailTab === "blueprint" ? styles.facRunTabActive : ""}`}
                            onClick={() => setDetailTab("blueprint")}
                          >
                            {t("factory.tabBlueprint")}
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={detailTab === "metrics"}
                            className={`${styles.facRunTab} ${detailTab === "metrics" ? styles.facRunTabActive : ""}`}
                            onClick={() => setDetailTab("metrics")}
                          >
                            {t("factory.metricsTitle")}
                          </button>
                        </div>

                        {detailTab === "metrics" ? (
                          <MetricsPanel
                            factoryId={detail.registration.id}
                            lineId={activeLine.id}
                            lineName={activeLine.name}
                            lines={lines}
                          />
                        ) : (
                          <>
                            <section className={styles.facSection}>
                              <header className={styles.facLineHead}>
                                <div>
                                  <h2 id="factoryLineTitle">{activeLine.name}</h2>
                                  <p className={styles.facLineMeta}>
                                    {t("factory.lineMeta", {
                                      foreman: activeLine.factory.foreman ?? "—",
                                      repos: activeLine.factory.repositories,
                                      version: activeLine.factory.schemaVersion ?? "—",
                                    })}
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
                              <div className={styles.instancesRow}>
                                <div className={styles.instancesCopy}>
                                  <strong>
                                    {t("factory.instancesCount", { count: instances.length })}
                                  </strong>
                                  <span className={styles.facMuted}>
                                    {instances.length
                                      ? instances.map((instance) => instance.title).join(" · ")
                                      : t("factory.instancesEmpty")}
                                  </span>
                                </div>
                                {instances.length ? (
                                  <button
                                    type="button"
                                    className="btn secondary sm"
                                    onClick={(event) => {
                                      const node = instances[0];
                                      if (!node) return;
                                      if (event.shiftKey && instances.length > 1) {
                                        openFactoryRoom(instances[1].id);
                                      } else {
                                        openFactoryRoom(node.id);
                                      }
                                    }}
                                  >
                                    {t("factory.openRoom")}
                                  </button>
                                ) : null}
                              </div>
                            </section>

                            <section
                              className={styles.facSection}
                              aria-labelledby="factoryGraphTitle"
                            >
                              <header className={styles.facSectionHead}>
                                <h2 id="factoryGraphTitle">{t("factory.blueprintTitle")}</h2>
                                <p>{t("factory.graphSectionDesc")}</p>
                              </header>
                              <div className={styles.blueprintWrap}>
                                <FactoryGraph
                                  line={activeLine}
                                  selectedStage={selectedStage}
                                  onSelectStage={setSelectedStage}
                                />
                                <StageInspector line={activeLine} stageName={selectedStage} />
                              </div>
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
                                          <strong>
                                            {automation.displayName || automation.name}
                                          </strong>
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
                                            <span className={styles.facMeta}>
                                              {item.description}
                                            </span>
                                          ) : null}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </section>
                              ))}
                          </>
                        )}
                      </section>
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

      <Dialog.Root open={instanceOpen} onOpenChange={setInstanceOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialogOverlay" />
          <Dialog.Content
            className="dialogContent"
            style={{ width: "min(30rem, 94vw)" }}
            aria-labelledby="factoryInstanceTitle"
          >
            <div className="dialogHead">
              <div>
                <Dialog.Title id="factoryInstanceTitle" asChild>
                  <h2>{t("factory.instanceDialogTitle")}</h2>
                </Dialog.Title>
                <Dialog.Description>{t("factory.instanceDialogDesc")}</Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button type="button" className="iconBtn" aria-label={t("common.close")}>
                  <Icon name="close" size={18} />
                </button>
              </Dialog.Close>
            </div>
            <form onSubmit={(event) => void createInstance(event)}>
              <label className="field">
                {t("factory.instanceBoardLabel")}
                <select
                  value={instanceBoard}
                  onChange={(event) => setInstanceBoard(event.target.value)}
                >
                  {boards.map((board) => (
                    <option key={board.id} value={board.id}>
                      {board.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field" style={{ marginTop: 12 }}>
                {t("factory.instanceNameLabel")}
                <input
                  value={instanceTitle}
                  maxLength={80}
                  onChange={(event) => {
                    setInstanceTitle(event.target.value);
                    if (instanceError) setInstanceError(null);
                  }}
                />
              </label>
              {instanceError ? (
                <p className="fieldError" role="alert" style={{ marginTop: 8 }}>
                  <Icon name="alert" size={14} />
                  {instanceError}
                </p>
              ) : null}
              <div className="formActions">
                <Dialog.Close asChild>
                  <button type="button" className="btn secondary">
                    {t("common.cancel")}
                  </button>
                </Dialog.Close>
                <button
                  type="submit"
                  className="btn primary"
                  disabled={instanceBusy || boards.length === 0}
                >
                  {instanceBusy ? t("factory.starting") : t("factory.instanceCreate")}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </main>
  );
}
