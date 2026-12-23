import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Popover from "@radix-ui/react-popover";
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
import { Select } from "../../components/Select";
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
import { FactoryFilesPanel, type PendingFactoryFile } from "./FactoryFilesPanel";
import styles from "./FactoryPage.module.css";
import { factoryInstancePlacement } from "./factoryInstance";
import { orderedStages, stageDisplayName } from "./lineGraph";

type DetailTab = "blueprint" | "files" | "resources" | "metrics";
type StageNodeData = {
  stage: FactoryStageInfo;
  selected: boolean;
  onSelect: () => void;
};
type TerminalNodeData = { label: string; kind: "start" | "end" };

function StageFlowNode({ data }: NodeProps) {
  const { stage, selected, onSelect } = data as unknown as StageNodeData;
  return (
    <button
      type="button"
      className={`${styles.stageNode} ${selected ? styles.stageNodeSelected : ""}`}
      aria-pressed={selected}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <Handle type="target" position={Position.Left} className={styles.hiddenHandle} />
      <span className={styles.stageNodeTop}>
        <span className={styles.stageNodeName}>{stage.displayName || stage.name}</span>
        {stage.gates.length > 0 ? (
          <span className={styles.gateTag}>
            <Icon name="shield" size={11} />
            {stage.gates.length === 1
              ? t("factory.gateCountOne")
              : t("factory.gateCount", { count: stage.gates.length })}
          </span>
        ) : null}
      </span>
      <span className={styles.stageNodeMeta}>
        {stage.worker ? t("factory.worker", { name: stage.worker }) : "—"}
      </span>
      <span className={styles.stageNodeTxt}>{stage.promptPreview || "—"}</span>
      <Handle type="source" position={Position.Right} className={styles.hiddenHandle} />
    </button>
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
  onSelectStage: (stage: string) => void,
): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const stages = orderedStages(line);
  const step = 216;
  const startX = 72;
  const nodes: FlowNode[] = [
    {
      id: "__start",
      type: "factoryTerminal",
      position: { x: 0, y: 36 },
      data: { label: t("factory.start"), kind: "start" },
      draggable: false,
      selectable: false,
      connectable: false,
    },
    {
      id: "__end",
      type: "factoryTerminal",
      position: { x: startX + stages.length * step, y: 36 },
      data: { label: t("factory.end"), kind: "end" },
      draggable: false,
      selectable: false,
      connectable: false,
    },
  ];
  stages.forEach((stage, index) => {
    nodes.push({
      id: stage.name,
      type: "factoryStage",
      position: { x: startX + index * step, y: 12 },
      data: {
        stage,
        selected: selectedStage === stage.name,
        onSelect: () => onSelectStage(stage.name),
      },
      draggable: false,
      selectable: false,
      connectable: false,
    });
  });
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
      labelBgStyle: { fill: "var(--lq-surface)" },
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
  const flow = useMemo(
    () => buildFlow(line, selectedStage, onSelectStage),
    [line, selectedStage, onSelectStage],
  );
  const wrapRef = useRef<HTMLFieldSetElement>(null);
  const rafRef = useRef(0);
  const { setViewport } = useReactFlow();
  const stageCount = line.graph.stages.length;
  const refit = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const element = wrapRef.current;
      if (!element) return;
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      const contentWidth = 72 + stageCount * 216 + 64;
      const zoom = Math.min(1, Math.max(0.65, (width - 16) / contentWidth));
      const contentHeight = 150;
      const y = Math.max(12, (height - contentHeight * zoom) / 2);
      void setViewport({ x: 8, y, zoom }, { duration: 0 });
    });
  }, [setViewport, stageCount]);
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
    <fieldset
      ref={wrapRef}
      className={styles.facGraphWrap}
      aria-label={t("factory.blueprintGroup")}
    >
      <ReactFlow
        nodes={flow.nodes}
        edges={flow.edges}
        nodeTypes={FLOW_NODE_TYPES}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        minZoom={0.5}
        maxZoom={1.2}
        proOptions={{ hideAttribution: true }}
        onNodeClick={(_event, node) => {
          if (node.id !== "__start" && node.id !== "__end") onSelectStage(node.id);
        }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
      </ReactFlow>
    </fieldset>
  );
}

function FactoryGraph(props: {
  line: FactoryLineView;
  selectedStage: string | null;
  onSelectStage: (stage: string) => void;
}) {
  if (!props.line.graph.stages.length) {
    return (
      <div className={styles.v33GraphEmpty}>
        <p className={styles.facMuted}>{t("factory.graphEmpty")}</p>
      </div>
    );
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

function shortHash(hash: string | null | undefined): string {
  const clean = (hash ?? "").trim();
  return clean ? clean.slice(0, 8) : "—";
}

function StageInspector({
  line,
  stageName,
  openFile,
}: {
  line: FactoryLineView;
  stageName: string | null;
  openFile: (pending: NonNullable<PendingFactoryFile>) => void;
}) {
  const orderedLineStages = orderedStages(line);
  const stage =
    orderedLineStages.find((item) => item.name === stageName) ?? orderedLineStages[0] ?? null;
  if (!stage) {
    return (
      <aside className={styles.v33Inspector} aria-label={`${t("factory.stageDetailsLabel")} —`}>
        <p className={styles.facMuted}>{t("factory.graphEmpty")}</p>
      </aside>
    );
  }
  const label = stage.displayName || stage.name;
  const worker = line.workers.find((item) => item.name === stage.worker);
  const workerModel = worker?.model ?? t("factory.modelUnset");
  return (
    <aside
      className={styles.v33Inspector}
      aria-label={`${t("factory.stageDetailsLabel")} ${label}`}
    >
      <span className={styles.v33Eyebrow}>{t("factory.stageLabel")}</span>
      <h2>{label}</h2>
      <div className={styles.v33InspectorRule} />
      {stage.description ? <p className={styles.v33InspectorDesc}>{stage.description}</p> : null}
      {stage.gates.map((gate) => (
        <div key={gate.name} className={styles.inspectorGate}>
          <span className={styles.v33GateTag}>
            <Icon name="shield" size={12} />
            {t("factory.gateLabel")}
          </span>
          <strong>{gate.name}</strong>
          <p>{gate.prompt}</p>
          <p>
            <b>{t("factory.gateExpected")}</b>
            <br />
            {gate.outputs}
          </p>
          {gate.when ? (
            <p>
              <b>{t("factory.inspectorGateWhen")}:</b> {gate.when}
            </p>
          ) : null}
        </div>
      ))}
      <div className={styles.inspectorBlock}>
        <span className={styles.inspectorK}>{t("factory.inspectorPrompt")}</span>
        <p>{stage.promptPreview || "—"}</p>
      </div>
      <div className={styles.inspectorBlock}>
        <span className={styles.inspectorK}>{t("factory.inspectorWorker")}</span>
        <div className={styles.v33WorkerRow}>
          <span className={styles.v33WorkerTile} aria-hidden="true">
            <Icon name="sparkle" size={14} />
          </span>
          <div className={styles.v33WorkerTxt}>
            <strong>{stage.worker ?? "—"}</strong>
            <span>{workerModel}</span>
          </div>
        </div>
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
      <div className={styles.inspectorBlock}>
        <span className={styles.inspectorK}>{t("factory.inspectorTransitions")}</span>
        {stage.transitions.length ? (
          <ul className={styles.inspectorList}>
            {stage.transitions.map((transition) => (
              <li key={`${stage.name}-${transition.to}-${transition.when ?? "always"}`}>
                → <b>{stageDisplayName(line, transition.to, t("factory.end"))}</b>{" "}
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
      <button
        type="button"
        className={styles.v33LinkBtn}
        onClick={() =>
          openFile({
            lineId: line.id,
            linePath: line.path,
            kind: "stage",
            stage: stage.name,
          })
        }
      >
        <Icon name="file" size={14} />
        {t("factory.openStageFile")}
      </button>
    </aside>
  );
}

function ResourcesPanel({ line, warnings }: { line: FactoryLineView; warnings: FactoryIssue[] }) {
  const extraGroups = [
    { key: "scorers", title: t("factory.scorers"), items: line.scorers },
    { key: "benchmarks", title: t("factory.benchmarks"), items: line.benchmarks },
    { key: "runners", title: t("factory.runners"), items: line.runners },
    { key: "webhooks", title: t("factory.webhooks"), items: line.webhooks },
  ].filter((group) => group.items.length > 0);

  return (
    <section className={styles.v33Sheet} aria-labelledby="factoryResourcesTitle">
      <header className={styles.v33PanelHead}>
        <h2 id="factoryResourcesTitle">{t("factory.resourcesTitle")}</h2>
        <p>{t("factory.resourcesDesc")}</p>
      </header>
      <div className={styles.v33Resources}>
        <div className={styles.v33ResourceCol}>
          <div className={styles.v33ResourceSectionHead}>
            <h3>{t("factory.workers")}</h3>
            <span>{line.workers.length}</span>
          </div>
          {line.workers.length === 0 ? (
            <p className={styles.facMuted}>{t("factory.noWorkers")}</p>
          ) : (
            <div className={styles.facRows}>
              {line.workers.map((worker) => (
                <div key={worker.name} className={`${styles.facRow} ${styles.v33ResourceRow}`}>
                  <div className={styles.facWorker}>
                    <span
                      className={`${styles.facIconTile} ${
                        worker.role === "foreman" ? styles.facIconTileInfo : ""
                      }`}
                      aria-hidden="true"
                    >
                      <Icon name={worker.role === "foreman" ? "layers" : "file"} size={16} />
                    </span>
                    <div className={styles.facRowTxt}>
                      <strong>{worker.name}</strong>
                      <span className={styles.facMeta}>
                        {t("factory.workerLine", {
                          role: worker.role,
                          model: worker.model ?? t("factory.modelUnset"),
                        })}
                      </span>
                      {worker.bodyPreview || worker.description ? (
                        <span className={styles.facPromptPreview}>
                          {worker.bodyPreview || worker.description}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className={styles.v33ResourceCol}>
          <div className={styles.v33ResourceSectionHead}>
            <h3>{t("factory.automations")}</h3>
            <span>{line.automations.length}</span>
          </div>
          {line.automations.length === 0 ? (
            <p className={styles.facMuted}>{t("factory.noAutomations")}</p>
          ) : (
            <div className={styles.facRows}>
              {line.automations.map((automation) => {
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
                  metaParts.push(t("factory.automationStage", { stage: automation.stage }));
                }
                return (
                  <div key={automation.name} className={`${styles.facRow} ${styles.v33AutoRow}`}>
                    <div className={styles.facRowTxt}>
                      <div className={styles.v33AutoHead}>
                        <strong>{automation.displayName || automation.name}</strong>
                        <span
                          className={`${styles.v33AutoState} ${
                            automation.enabled ? styles.v33AutoOn : ""
                          }`}
                        >
                          <span className={styles.v33Dot} aria-hidden="true" />
                          {automation.enabled ? t("factory.enabled") : t("factory.disabled")}
                        </span>
                      </div>
                      <span className={styles.facMeta}>{metaParts.join(" · ")}</span>
                      {automation.bodyPreview ? (
                        <span className={styles.facPromptPreview}>{automation.bodyPreview}</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className={styles.v33WarningsSection}>
            <div className={styles.v33ResourceSectionHead}>
              <h3>{t("factory.warningsTitle")}</h3>
              <span>{warnings.length}</span>
            </div>
            {warnings.length ? (
              <IssueNotices issues={warnings} />
            ) : (
              <p className={styles.facMuted}>{t("factory.noWarnings")}</p>
            )}
          </div>
        </div>
      </div>
      {extraGroups.length ? (
        <div className={styles.v33ResourcesExtra}>
          {extraGroups.map((group) => (
            <section key={group.key} aria-label={group.title} className={styles.v33ExtraGroup}>
              <div className={styles.v33ResourceSectionHead}>
                <h3>{group.title}</h3>
                <span>{group.items.length}</span>
              </div>
              <div className={styles.facRows}>
                {group.items.map((item) => (
                  <div key={item.name} className={`${styles.facRow} ${styles.v33ResourceRow}`}>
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
        </div>
      ) : null}
    </section>
  );
}

function formatMetricsRange(throughput: FactoryMetrics["throughput"]): string | null {
  if (!throughput.length) return null;
  const dates = throughput
    .map((row) => row.date)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  if (!dates.length) return null;
  const first = dates[0];
  const last = dates[dates.length - 1];
  const format = (value: string, withMonth: boolean) => {
    const parts = value.split("-").map((part) => Number(part));
    if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return value;
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    try {
      return new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: withMonth ? "short" : undefined,
      })
        .format(date)
        .replace(".", "");
    } catch {
      return value;
    }
  };
  if (first === last) return `${format(first, true)}`;
  const start = format(first, false);
  const end = format(last, true);
  return `${start}–${end}`;
}

function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function defaultMetricsRange(): { from: string; to: string } {
  const now = new Date();
  return { from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoDate(now) };
}

function formatMetricDay(raw: string): string {
  const parts = raw.split("-").map((part) => Number(part));
  if (parts.length === 3 && parts.every((part) => Number.isFinite(part))) {
    return `${String(parts[2]).padStart(2, "0")}/${String(parts[1]).padStart(2, "0")}`;
  }
  return raw;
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
  const initialRange = useMemo(() => defaultMetricsRange(), []);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);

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
  const range = metrics ? formatMetricsRange(metrics.throughput) : null;

  return (
    <section className={styles.v33Sheet} aria-labelledby="factoryMetricsTitle" aria-busy={loading}>
      <header className={styles.v33PanelHead}>
        <h2 id="factoryMetricsTitle">{t("factory.metricsTitle")}</h2>
        <p>{t("factory.metricsDesc")}</p>
      </header>
      <div className={styles.v33PanelBody}>
        <div className={styles.facMetricsBar}>
          <div className={styles.facField}>
            <span>{t("factory.metricsLine")}</span>
            <Select
              label={t("factory.metricsLine")}
              value={metricsLine}
              onChange={setMetricsLine}
              options={[
                { value: "", label: t("factory.metricsAllLines") },
                ...lines.map((line) => ({ value: line.id, label: line.name })),
              ]}
            />
          </div>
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
        {loading ? (
          <p className={styles.facMuted} role="status">
            {t("factory.metricsLoading")}
          </p>
        ) : null}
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
              <span>
                {range ? t("factory.metricsPeriodRange", { range }) : t("factory.metricsPeriod")}
              </span>
            </div>
            {metrics.throughput.length ? (
              <section
                className={styles.facTableWrap}
                aria-label={t("factory.metricThroughputTitle")}
              >
                <table className={`${styles.facTable} ${styles.facTableDaily}`}>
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
                        <td>{formatMetricDay(day.date)}</td>
                        <td>{day.total}</td>
                        <td>{day.succeeded}</td>
                        <td>{day.failed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ) : (
              <p className={styles.facMuted}>{t("factory.metricEmpty")}</p>
            )}
            <div className={styles.facSubhead}>
              <h3>{t("factory.metricStagesTitle")}</h3>
              <span>{lineCaption}</span>
            </div>
            {metrics.stages.length ? (
              <section className={styles.facTableWrap} aria-label={t("factory.metricStagesTitle")}>
                <table className={`${styles.facTable} ${styles.facTableStages}`}>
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
                        <td>
                          {stageDisplayName(
                            metricsLine
                              ? (lines.find((line) => line.id === metricsLine) ?? lines[0] ?? null)
                              : (lines[0] ?? null),
                            stage.stage,
                          )}
                        </td>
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
              </section>
            ) : (
              <p className={styles.facMuted}>{t("factory.metricEmpty")}</p>
            )}
          </>
        ) : null}
      </div>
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
  const factoryLineTarget = useWorkspace((s) => s.factoryLineTarget);
  const setFactoryLineTarget = useWorkspace((s) => s.setFactoryLineTarget);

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
  const [detailTab, setDetailTab] = useState<DetailTab>("blueprint");
  const [selectedStage, setSelectedStage] = useState<string | null>(null);
  const [pendingFile, setPendingFactoryFile] = useState<PendingFactoryFile>(null);
  const [fileSelectedPath, setFileSelectedPath] = useState("");
  const [instanceOpen, setInstanceOpen] = useState(false);
  const [instanceBoard, setInstanceBoard] = useState("");
  const [instanceTitle, setInstanceTitle] = useState("");
  const [instanceBusy, setInstanceBusy] = useState(false);
  const [instanceError, setInstanceError] = useState<string | null>(null);
  const prefConcurrency = snapshot?.preferences.factoryMaxConcurrentRuns ?? "1";
  const [maxConcurrent, setMaxConcurrent] = useState(prefConcurrency);
  const [maxError, setMaxError] = useState<string | null>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    setMaxConcurrent(prefConcurrency);
    setMaxError(null);
  }, [prefConcurrency]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the active tab when another factory is selected
  useEffect(() => {
    setDetailTab("blueprint");
    setPendingFactoryFile(null);
    setFileSelectedPath("");
  }, [selectedId]);

  const loadList = useCallback(
    async (preferId?: string) => {
      try {
        const res = await invoke<FactoryListResponse>("factory_list");
        setList(res.factories);
        setListError(null);
        setSelectedId((current) => {
          const wanted = preferId || current;
          if (wanted && res.factories.some((factory) => factory.id === wanted)) return wanted;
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
      setDetailError(null);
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

  useEffect(() => {
    if (!factoryLineTarget) return;
    if (!detail) return;
    if (lines.some((line) => line.id === factoryLineTarget)) {
      setLineId(factoryLineTarget);
    }
    setFactoryLineTarget(null);
  }, [factoryLineTarget, detail, lines, setFactoryLineTarget]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset selected stage when line changes
  useEffect(() => {
    if (!activeLine) {
      setSelectedStage(null);
      return;
    }
    const ordered = orderedStages(activeLine);
    const gated = ordered.find((stage) => stage.gates.length > 0);
    setSelectedStage(gated?.name ?? ordered[0]?.name ?? null);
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

  const instanceCountByFactory = useMemo(() => {
    const counts = new Map<string, number>();
    if (!snapshot) return counts;
    for (const node of snapshot.nodes) {
      if (node.type === "factory" && node.factoryId) {
        counts.set(node.factoryId, (counts.get(node.factoryId) ?? 0) + 1);
      }
    }
    return counts;
  }, [snapshot]);

  async function commitMaxConcurrent() {
    const raw = maxConcurrent.trim();
    if (!/^\d+$/.test(raw)) {
      setMaxError(t("factory.maxConcurrentError"));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 8) {
      setMaxError(t("factory.maxConcurrentError"));
      return;
    }
    if (String(parsed) === prefConcurrency) {
      setMaxError(null);
      return;
    }
    try {
      await setPreference("factoryMaxConcurrentRuns", String(parsed));
      setMaxConcurrent(String(parsed));
      setMaxError(null);
      showToast(t("factory.maxConcurrentSaved", { value: parsed }));
    } catch (err) {
      setMaxError(err instanceof Error ? err.message : t("factory.errorGeneric"));
    }
  }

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
      const { x, y } = factoryInstancePlacement(board, existing);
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

  function openFileTarget(pending: NonNullable<PendingFactoryFile>) {
    setPendingFactoryFile(pending);
    setDetailTab("files");
  }

  function handlePendingHandled() {
    setPendingFactoryFile(null);
  }

  function handleDetailUpdated(next: FactoryDetail) {
    setDetail(next);
    setList((prev) =>
      prev.map((item) => (item.id === next.registration.id ? next.overview : item)),
    );
    const nextLines = next.view?.lines ?? [];
    setLineId((current) =>
      nextLines.some((line) => line.id === current) ? current : (nextLines[0]?.id ?? ""),
    );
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

  const selectedName =
    detail?.registration.name ??
    list.find((item) => item.id === selectedId)?.name ??
    t("factory.selectFactory");

  function factorySummary(item: FactoryOverview): string {
    const parts: string[] = [
      t(item.lineCount === 1 ? "factory.lineCountOne" : "factory.lineCountMany", {
        count: item.lineCount,
      }),
      !item.exists
        ? t("factory.badgeMissing").toLowerCase()
        : item.valid
          ? t("factory.valid").toLowerCase()
          : t("factory.badgeInvalid").toLowerCase(),
    ];
    if (item.warningCount > 0) {
      parts.push(
        item.warningCount === 1
          ? t("factory.warningOne")
          : t("factory.warningMany", { count: item.warningCount }),
      );
    }
    const count = instanceCountByFactory.get(item.id) ?? 0;
    parts.push(
      count === 0
        ? t("factory.instanceNone")
        : t(count === 1 ? "factory.instanceCountOne" : "factory.instanceCountMany", { count }),
    );
    return parts.join(" · ");
  }

  return (
    <main className={styles.factoryPage} aria-label={t("factory.title")}>
      <div className={styles.factoryInner}>
        <header className={styles.v33Head}>
          <div className={styles.v33HeadLeft}>
            <h1 ref={headingRef} tabIndex={-1}>
              {t("factory.title")}
            </h1>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  className={styles.v33SwitchTrigger}
                  disabled={!list.length}
                  aria-label={selectedName}
                >
                  <span className={styles.v33SwitchIcon} aria-hidden="true">
                    <Icon name="layers" size={14} />
                  </span>
                  <span className={styles.v33SwitchName}>{selectedName}</span>
                  <Icon name="chevronDown" size={14} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className={styles.v33Menu}
                  align="start"
                  sideOffset={8}
                  aria-labelledby="factorySwitchMenuLabel"
                >
                  <div id="factorySwitchMenuLabel" className={styles.v33MenuLabel}>
                    {t("factory.factoriesMenu")}
                  </div>
                  {list.length ? (
                    <DropdownMenu.RadioGroup value={selectedId} onValueChange={setSelectedId}>
                      {list.map((item) => (
                        <DropdownMenu.RadioItem
                          key={item.id}
                          value={item.id}
                          className={styles.v33SwitchItem}
                        >
                          <span
                            className={`${styles.v33SwitchItemIcon} ${
                              !item.exists || !item.valid ? styles.v33SwitchItemWarn : ""
                            }`}
                            aria-hidden="true"
                          >
                            <Icon
                              name={!item.exists || !item.valid ? "alert" : "layers"}
                              size={16}
                            />
                          </span>
                          <span className={styles.v33SwitchTxt}>
                            <strong>{item.name}</strong>
                            <span className={styles.v33SwitchPath}>{item.path}</span>
                            <span className={styles.v33SwitchMeta}>{factorySummary(item)}</span>
                          </span>
                          <DropdownMenu.ItemIndicator className={styles.v33SwitchCheck}>
                            <Icon name="check" size={14} />
                          </DropdownMenu.ItemIndicator>
                        </DropdownMenu.RadioItem>
                      ))}
                    </DropdownMenu.RadioGroup>
                  ) : (
                    <p className={styles.v33MenuEmpty}>{t("factory.noFactoriesMenu")}</p>
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>

          {list.length > 0 ? (
            <div className={styles.v33HeadActions}>
              <button type="button" className="btn primary" onClick={() => setDialog("new")}>
                <Icon name="plus" size={14} />
                {t("factory.new")}
              </button>
              <button type="button" className="btn secondary" onClick={() => setDialog("open")}>
                <Icon name="folder" size={14} />
                {t("factory.openFolder")}
              </button>
              {detail ? (
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <button
                      type="button"
                      className={styles.v33ActionsTrigger}
                      aria-label={t("factory.actionsLabel")}
                    >
                      <Icon name="dots" size={16} />
                      <span>{t("factory.moreActions")}</span>
                      <Icon name="chevronDown" size={13} />
                    </button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content
                      className={`${styles.v33Menu} ${styles.v33ActionsMenu}`}
                      align="end"
                      sideOffset={8}
                      aria-label={t("factory.actionsLabel")}
                    >
                      <DropdownMenu.Item
                        className={styles.v33MenuItem}
                        disabled={!activeLine || boards.length === 0}
                        title={
                          boards.length === 0
                            ? t("factory.pinNoBoard")
                            : activeLine
                              ? undefined
                              : t("factory.definitionUnavailable")
                        }
                        onSelect={() => openInstanceDialog()}
                      >
                        <Icon name="layers" size={14} />
                        {t("factory.addInstanceToBoard")}
                      </DropdownMenu.Item>
                      <DropdownMenu.Separator className={styles.v33MenuSep} />
                      <div className={styles.v33Concurrency}>
                        <label htmlFor="factoryMaxConcurrent">
                          {t("factory.maxConcurrentLabel")}
                        </label>
                        <input
                          id="factoryMaxConcurrent"
                          className={styles.v33Num}
                          type="number"
                          min={1}
                          max={8}
                          step={1}
                          value={maxConcurrent}
                          aria-invalid={Boolean(maxError)}
                          onKeyDown={(event) => {
                            if (event.key !== "Escape") event.stopPropagation();
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void commitMaxConcurrent();
                            }
                          }}
                          onChange={(event) => {
                            setMaxConcurrent(event.target.value);
                            if (maxError) setMaxError(null);
                          }}
                          onBlur={() => void commitMaxConcurrent()}
                        />
                        <span className={styles.v33Hint}>{t("factory.maxConcurrentHint")}</span>
                        {maxError ? (
                          <span className={styles.v33InlineError} role="alert">
                            <Icon name="alert" size={12} />
                            {maxError}
                          </span>
                        ) : null}
                      </div>
                      <DropdownMenu.Separator className={styles.v33MenuSep} />
                      <DropdownMenu.Item
                        className={`${styles.v33MenuItem} ${styles.v33MenuItemDanger}`}
                        onSelect={() => requestUnlink()}
                      >
                        <Icon name="trash" size={14} />
                        {t("factory.unlink")}
                      </DropdownMenu.Item>
                      <p className={styles.v33MenuNote}>{t("factory.unlinkDesc")}</p>
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              ) : null}
            </div>
          ) : null}
        </header>

        {listError ? (
          <p className={styles.facRunError} role="alert">
            <Icon name="alert" size={14} />
            {listError}
          </p>
        ) : null}

        {listLoading && !list.length ? (
          <p className={styles.facMuted}>{t("factory.loading")}</p>
        ) : !list.length ? (
          <div className={styles.facEmptyState}>
            <span className={styles.facEmptyIcon} aria-hidden="true">
              <Icon name="layers" size={22} />
            </span>
            <h2>{t("factory.emptyTitle")}</h2>
            <p>{t("factory.emptyBody")}</p>
            <div className={styles.v33EmptyActions}>
              <button type="button" className="btn primary" onClick={() => setDialog("new")}>
                <Icon name="plus" size={14} />
                {t("factory.new")}
              </button>
              <button type="button" className="btn secondary" onClick={() => setDialog("open")}>
                <Icon name="folder" size={14} />
                {t("factory.openFolder")}
              </button>
            </div>
          </div>
        ) : detailLoading && !detail ? (
          <p className={styles.facMuted}>{t("factory.loading")}</p>
        ) : detailError ? (
          <p className={styles.facRunError} role="alert">
            <Icon name="alert" size={14} />
            {detailError}
          </p>
        ) : detail ? (
          !detail.exists || !detail.view ? (
            <div className={styles.facErrorBox} role="alert">
              <p>{t("factory.missingFolder", { path: detail.registration.path })}</p>
              {detail.error ? <p className={styles.facMuted}>{detail.error}</p> : null}
            </div>
          ) : lines.length === 0 ? (
            <>
              <div className={styles.v33TabsRow}>
                <div
                  className={styles.v33ViewTabs}
                  role="tablist"
                  aria-label={t("factory.definitionTitle")}
                >
                  {(
                    [
                      ["blueprint", t("factory.tabBlueprint")],
                      ["files", t("factory.tabFiles")],
                      ["resources", t("factory.tabResources")],
                      ["metrics", t("factory.metricsTitle")],
                    ] as Array<[DetailTab, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={detailTab === key}
                      className={`${styles.v33ViewTab} ${
                        detailTab === key ? styles.v33ViewTabActive : ""
                      }`}
                      onClick={() => setDetailTab(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {detailTab === "files" ? (
                <FactoryFilesPanel
                  detail={detail}
                  activeLine={null}
                  factoryId={detail.registration.id}
                  selectedPath={fileSelectedPath}
                  onSelectPath={setFileSelectedPath}
                  pendingFile={pendingFile}
                  onPendingHandled={handlePendingHandled}
                  onBack={() => setDetailTab("blueprint")}
                  onDetailUpdated={handleDetailUpdated}
                />
              ) : (
                <p className={styles.facMuted}>{t("factory.noneSelected")}</p>
              )}
            </>
          ) : activeLine ? (
            <>
              <div className={styles.v33TabsRow}>
                <div
                  className={styles.v33LineTabs}
                  role="tablist"
                  aria-label={t("factory.lineLabel")}
                >
                  {lines.map((line) => (
                    <button
                      key={line.id}
                      type="button"
                      role="tab"
                      aria-selected={lineId === line.id}
                      className={`${styles.v33LineTab} ${
                        lineId === line.id ? styles.v33TabActive : ""
                      }`}
                      onClick={() => setLineId(line.id)}
                    >
                      {line.name}
                    </button>
                  ))}
                </div>
                <div
                  className={styles.v33ViewTabs}
                  role="tablist"
                  aria-label={t("factory.definitionTitle")}
                >
                  {(
                    [
                      ["blueprint", t("factory.tabBlueprint")],
                      ["files", t("factory.tabFiles")],
                      ["resources", t("factory.tabResources")],
                      ["metrics", t("factory.metricsTitle")],
                    ] as Array<[DetailTab, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={detailTab === key}
                      className={`${styles.v33ViewTab} ${
                        detailTab === key ? styles.v33ViewTabActive : ""
                      }`}
                      onClick={() => setDetailTab(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.v33MetaRow}>
                <span className={styles.v33MetaText}>
                  {t("factory.lineMeta", {
                    foreman: activeLine.factory.foreman ?? "—",
                    repos: activeLine.factory.repositories,
                    version: activeLine.factory.schemaVersion ?? "—",
                  })}
                </span>
                <div className={styles.v33MetaBadges}>
                  <span
                    className={`${styles.v33Badge} ${
                      overallValid ? styles.v33BadgeOk : styles.v33BadgeDanger
                    }`}
                  >
                    <Icon name={activeLine.valid ? "check" : "alert"} size={13} />
                    {activeLine.valid ? t("factory.valid") : t("factory.invalid")}
                  </span>
                  <span
                    className={`${styles.v33Badge} ${
                      activeLine.runSupport.supported ? styles.v33BadgeOk : styles.v33BadgeDanger
                    }`}
                  >
                    <Icon name={activeLine.runSupport.supported ? "shield" : "alert"} size={13} />
                    {activeLine.runSupport.supported
                      ? t("factory.badgeRunnable")
                      : t("factory.badgeUnsupported")}
                  </span>
                  {allWarnings.length ? (
                    <Popover.Root>
                      <Popover.Trigger asChild>
                        <button type="button" className={styles.v33WarningsBtn}>
                          <Icon name="alert" size={13} />
                          {allWarnings.length === 1
                            ? t("factory.warningOne")
                            : t("factory.warningMany", { count: allWarnings.length })}
                        </button>
                      </Popover.Trigger>
                      <Popover.Portal>
                        <Popover.Content
                          className={styles.v33WarningsPop}
                          align="end"
                          sideOffset={6}
                        >
                          <h3>{t("factory.warningsTitle")}</h3>
                          <IssueNotices issues={allWarnings} />
                        </Popover.Content>
                      </Popover.Portal>
                    </Popover.Root>
                  ) : null}
                  {instances.length ? (
                    <button
                      type="button"
                      className={styles.v33InstancesBtn}
                      title={instances.map((node) => node.title).join(" · ")}
                      onClick={() => {
                        const node = instances[0];
                        if (node) openFactoryRoom(node.id);
                      }}
                    >
                      <Icon name="layers" size={13} />
                      {instances.length === 1
                        ? t("factory.instancesUsedOne")
                        : t("factory.instancesUsedMany", { count: instances.length })}
                      {" · "}
                      {instances[0]?.title}
                      <Icon name="arrowRight" size={13} />
                    </button>
                  ) : (
                    <span className={`${styles.v33Badge} ${styles.v33BadgeMuted}`}>
                      {t("factory.instancesEmpty")}
                    </span>
                  )}
                </div>
              </div>

              {!activeLine.runSupport.supported ? (
                <div
                  className={`${styles.facNotice} ${styles.facNoticeDanger} ${styles.v33BlockerBanner}`}
                  role="alert"
                >
                  <Icon name="alert" size={15} />
                  <div>
                    <strong>{t("factory.badgeUnsupported")}</strong>
                    <ul>
                      {activeLine.runSupport.blockers.map((blocker) => (
                        <li key={blocker}>{blocker}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : null}
              <IssueNotices issues={allErrors} />

              {detailTab === "blueprint" ? (
                <section
                  className={`${styles.v33Sheet} ${styles.v33Blueprint}`}
                  aria-label={t("factory.blueprintRegion", { line: activeLine.name })}
                >
                  <div className={styles.v33CanvasCol}>
                    <FactoryGraph
                      line={activeLine}
                      selectedStage={selectedStage}
                      onSelectStage={setSelectedStage}
                    />
                    <footer className={styles.v33CanvasFooter}>
                      <div className={styles.v33Legend}>
                        <span className={styles.v33LegendDashed} aria-hidden="true" />
                        <span>{t("factory.legendConditional")}</span>
                        <span className={styles.v33LegendLoop} aria-hidden="true" />
                        <span>{t("factory.legendLoop")}</span>
                        <span className={styles.v33LegendGate} aria-hidden="true" />
                        <span>{t("factory.legendGateAfter")}</span>
                      </div>
                      <div className={styles.v33CanvasFooterRight}>
                        <span
                          className={styles.v33ConfigHash}
                          title={t("factory.configHashTitle", {
                            hash: activeLine.factory.configHash ?? "—",
                          })}
                        >
                          {t("factory.configShort", {
                            hash: shortHash(activeLine.factory.configHash),
                          })}
                        </span>
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() =>
                            openFileTarget({
                              lineId: activeLine.id,
                              linePath: activeLine.path,
                              kind: "line",
                            })
                          }
                        >
                          <Icon name="file" size={13} />
                          {t("factory.viewFileOfs")}
                        </button>
                      </div>
                    </footer>
                  </div>
                  <StageInspector
                    line={activeLine}
                    stageName={selectedStage}
                    openFile={openFileTarget}
                  />
                </section>
              ) : detailTab === "files" ? (
                <FactoryFilesPanel
                  detail={detail}
                  activeLine={activeLine}
                  factoryId={detail.registration.id}
                  selectedPath={fileSelectedPath}
                  onSelectPath={setFileSelectedPath}
                  pendingFile={pendingFile}
                  onPendingHandled={handlePendingHandled}
                  onBack={() => setDetailTab("blueprint")}
                  onDetailUpdated={handleDetailUpdated}
                />
              ) : detailTab === "resources" ? (
                <ResourcesPanel line={activeLine} warnings={allWarnings} />
              ) : (
                <MetricsPanel
                  factoryId={detail.registration.id}
                  lineId={activeLine.id}
                  lineName={activeLine.name}
                  lines={lines}
                />
              )}
            </>
          ) : (
            <p className={styles.facMuted}>{t("factory.noneSelected")}</p>
          )
        ) : (
          <p className={styles.facMuted}>{t("factory.noneSelected")}</p>
        )}
      </div>

      <TextPromptDialog
        open={dialog === "new"}
        onOpenChange={(open) => setDialog(open ? "new" : null)}
        title={t("factory.newDialogTitle")}
        description={t("factory.newDialogDesc")}
        label={t("factory.nameLabel")}
        hint={t("factory.newHint")}
        initialValue={t("factory.newDefaultName")}
        requiredMessage={t("factory.nameRequired")}
        submitIcon="plus"
        submitLabel={t("factory.createSubmit")}
        onSubmit={handleDialogSubmit}
      />
      <TextPromptDialog
        open={dialog === "open"}
        onOpenChange={(open) => setDialog(open ? "open" : null)}
        title={t("factory.openDialogTitle")}
        description={t("factory.openDialogDesc")}
        label={t("factory.pathLabel")}
        hint={t("factory.openHint")}
        placeholder={t("factory.pathPlaceholder")}
        requiredMessage={t("factory.pathRequired")}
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
              <div className="field">
                <span id="factoryInstanceBoardLabel">{t("factory.instanceBoardLabel")}</span>
                <Select
                  label={t("factory.instanceBoardLabel")}
                  value={instanceBoard}
                  onChange={setInstanceBoard}
                  options={boards.map((board) => ({ value: board.id, label: board.name }))}
                />
              </div>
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
