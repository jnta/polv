import { useEffect, useMemo, useState } from "react";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
import type { FactoryLineView, FactoryRunDetail, PolvNode } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import styles from "./FactoryNode.module.css";
import { orderedStages, stageDisplayName } from "./lineGraph";
import "./factoryNodeGlobal.css";

export function useIsNarrow(breakpoint = 640): boolean {
  const [narrow, setNarrow] = useState(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia(`(max-width: ${breakpoint}px)`).matches;
  });
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const onChange = () => setNarrow(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [breakpoint]);
  return narrow;
}

function statusFor(run: FactoryRunDetail, line: FactoryLineView | null) {
  const pos = run.position;
  if (pos.kind === "gate_open") {
    const gateName = pos.gates[0]?.gate ?? "gate";
    return {
      cls: styles.stateGate,
      icon: "shield",
      label: t("factory.orderGateway", { gate: gateName }),
    };
  }
  if (pos.kind === "decision_pending") {
    return { cls: styles.stateRun, icon: "refresh", label: t("factory.orderDeciding") };
  }
  if (pos.kind === "stage_running") {
    return {
      cls: styles.stateRun,
      icon: "play",
      label:
        pos.visit > 1
          ? t("factory.orderRunningVisit", { visit: pos.visit })
          : t("factory.orderRunning"),
    };
  }
  if (pos.kind === "queued") {
    const startStage = pos.startStage ?? line?.graph.stages[0]?.name ?? null;
    const stage = startStage
      ? line?.graph.stages.find((item) => item.name === startStage)
      : undefined;
    return {
      cls: "",
      icon: "clock",
      label: startStage
        ? t("factory.orderQueuedStart", {
            stage: stage?.displayName || stage?.name || startStage,
          })
        : t("factory.orderQueued"),
    };
  }
  if (run.run.status === "failed") {
    return { cls: styles.stateFail, icon: "alert", label: t("factory.orderFailed") };
  }
  if (run.run.status === "cancelled") {
    return { cls: "", icon: "close", label: t("factory.statusCancelled") };
  }
  if (run.run.status === "succeeded") {
    return { cls: styles.stateDone, icon: "check", label: t("factory.statusSucceeded") };
  }
  return { cls: "", icon: "clock", label: run.run.status };
}

function runStage(run: FactoryRunDetail, line: FactoryLineView): string | null {
  const pos = run.position;
  if (pos.kind === "stage_running") return pos.stage;
  if (pos.kind === "gate_open") return pos.stage ?? null;
  if (pos.kind === "decision_pending") {
    return pos.stage ?? run.stages[run.stages.length - 1]?.stage ?? null;
  }
  if (pos.kind === "finished") {
    const last = run.stages[run.stages.length - 1];
    if (run.run.status === "failed") return last?.stage ?? null;
    return null;
  }
  if (pos.kind === "queued") {
    return pos.startStage ?? line.graph.stages[0]?.name ?? null;
  }
  return null;
}

function orderTitle(run: FactoryRunDetail, taskTitle: string | null): string {
  if (taskTitle) return taskTitle;
  const first = run.run.prompt.trim().split("\n")[0] ?? "";
  return first.length > 72 ? `${first.slice(0, 70)}…` : first || t("factory.orderUntitled");
}

function Trail({ run, line }: { run: FactoryRunDetail; line: FactoryLineView }) {
  const stages = line.graph.stages;
  const visited = new Set(run.stages.map((stage) => stage.stage));
  const current = runStage(run, line);
  const pos = run.position;
  return (
    <span className={styles.trail} aria-hidden="true">
      {stages.map((stage) => {
        const isNow = stage.name === current && !["finished"].includes(pos.kind);
        const isPast = visited.has(stage.name) && !isNow;
        return (
          <span
            key={stage.name}
            className={`${styles.trailSeg} ${isPast ? styles.trailPast : ""} ${isNow ? styles.trailNow : ""}`}
          />
        );
      })}
      {pos.kind === "gate_open" ? <span className={styles.trailGate} /> : null}
      {pos.kind === "decision_pending" || run.run.status === "failed" ? (
        <span className={styles.trailFork}>?</span>
      ) : null}
    </span>
  );
}

function OrderCard({
  detail,
  line,
  selected,
  onSelect,
}: {
  detail: FactoryRunDetail;
  line: FactoryLineView;
  selected?: boolean;
  onSelect: () => void;
}) {
  const snapshot = useWorkspace((s) => s.snapshot);
  const taskNode = detail.run.taskNodeId
    ? snapshot?.nodes.find((node) => node.id === detail.run.taskNodeId)
    : null;
  const meta = statusFor(detail, line);
  const title = orderTitle(detail, taskNode?.title ?? null);
  return (
    <button
      type="button"
      className={`${styles.orderCard} ${meta.cls} ${detail.run.status === "failed" ? styles.orderFailed : ""} ${selected ? styles.orderSelected : ""}`}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      aria-label={`${title}: ${meta.label}`}
    >
      <span className={styles.orderTitle}>{title}</span>
      <span className={`${styles.orderState} ${meta.cls}`}>
        <Icon name={meta.icon} size={12} />
        <span>{meta.label}</span>
      </span>
      <Trail run={detail} line={line} />
      {detail.run.taskNodeId && taskNode ? (
        <span className={styles.orderMeta}>
          <Icon name="checkSquare" size={11} />
          <span>{taskNode.title}</span>
        </span>
      ) : (
        <span className={styles.orderMeta}>
          <Icon name="clock" size={11} />
          <span>
            {detail.run.trigger.startsWith("schedule:")
              ? t("factory.triggerScheduleShort")
              : t("factory.runTriggerManual")}
          </span>
        </span>
      )}
    </button>
  );
}

function Track({ line }: { line: FactoryLineView }) {
  const stages = orderedStages(line);
  return (
    <div className={styles.track} aria-hidden="true">
      <span className={styles.trackPillStart}>{t("factory.start")}</span>
      {stages.map((stage, index) => {
        const conditional = stage.transitions.some((transition) => transition.when);
        const hasLoop = stage.transitions.some(
          (transition) =>
            stages.findIndex((item) => item.name === transition.to) <= index &&
            transition.to !== "end",
        );
        return (
          <span key={stage.name} className={styles.trackGroup}>
            <span className={styles.trackArrow}>→</span>
            <span
              className={`${styles.trackStage} ${stage.gates.length ? styles.trackStageGate : ""}`}
            >
              {stage.displayName || stage.name}
              {stage.gates.length ? (
                <span
                  className={styles.trackGateBar}
                  title={t("factory.gateCount", { count: stage.gates.length })}
                />
              ) : null}
              {conditional ? (
                <span className={styles.trackFork} title={t("factory.orderDeciding")}>
                  ?
                </span>
              ) : null}
              {hasLoop ? (
                <span className={styles.trackLoop} title={t("factory.loopHint")}>
                  ↺
                </span>
              ) : null}
            </span>
          </span>
        );
      })}
      <span className={styles.trackArrow}>→</span>
      <span className={styles.trackPillEnd}>{t("factory.end")}</span>
    </div>
  );
}

function StationsBoard({
  line,
  runs,
  selectedRunId,
  onSelect,
}: {
  line: FactoryLineView;
  runs: FactoryRunDetail[];
  selectedRunId?: string | null;
  onSelect: (runId: string) => void;
}) {
  const queued = runs.filter((detail) => detail.position.kind === "queued");
  const terminal = runs.filter(
    (detail) => detail.run.status === "succeeded" || detail.run.status === "cancelled",
  );
  const stages = orderedStages(line);
  const columns = stages.map((stage) => {
    const orders = runs
      .filter((detail) => {
        if (detail.position.kind === "queued") return false;
        if (detail.run.status === "succeeded" || detail.run.status === "cancelled") return false;
        return runStage(detail, line) === stage.name;
      })
      .sort((a, b) => {
        const rank = (detail: FactoryRunDetail) =>
          detail.position.kind === "gate_open"
            ? 0
            : detail.position.kind === "decision_pending"
              ? 1
              : detail.run.status === "running"
                ? 2
                : detail.run.status === "failed"
                  ? 3
                  : 4;
        return rank(a) - rank(b);
      });
    const shown = orders.slice(0, 3);
    return (
      <div
        key={stage.name}
        className={`${styles.boardCol} ${stage.gates.length ? styles.boardColGate : ""}`}
      >
        <div className={styles.boardColHead}>
          <div className={styles.boardColTitle}>
            <strong>{stage.displayName || stage.name}</strong>
            <small>
              {stage.worker ? t("factory.worker", { name: stage.worker }) : "—"}
              {stage.gates.length
                ? ` · ${t("factory.gateCount", { count: stage.gates.length })}`
                : ""}
            </small>
          </div>
          <span className={styles.boardColCount}>{orders.length}</span>
        </div>
        <div className={styles.boardCards}>
          {shown.map((detail) => (
            <OrderCard
              key={detail.run.id}
              detail={detail}
              line={line}
              selected={selectedRunId === detail.run.id}
              onSelect={() => onSelect(detail.run.id)}
            />
          ))}
          {!shown.length ? (
            <span className={styles.emptyCol}>{t("factory.noOrdersColumn")}</span>
          ) : null}
          {orders.length > shown.length ? (
            <span className={styles.emptyCol}>
              {t("factory.moreOrders", { count: orders.length - shown.length })}
            </span>
          ) : null}
        </div>
      </div>
    );
  });
  return (
    <div className={styles.stations}>
      <div className={styles.tray}>
        <div className={styles.trayHead}>
          <strong>{t("factory.queueTitle")}</strong>
          <span>{queued.length}</span>
        </div>
        <div className={styles.boardCards}>
          {queued.slice(0, 3).map((detail) => (
            <OrderCard
              key={detail.run.id}
              detail={detail}
              line={line}
              selected={selectedRunId === detail.run.id}
              onSelect={() => onSelect(detail.run.id)}
            />
          ))}
          {!queued.length ? (
            <span className={styles.emptyCol}>{t("factory.queueEmpty")}</span>
          ) : null}
          {queued.length > 3 ? (
            <span className={styles.emptyCol}>
              {t("factory.moreOrders", { count: queued.length - 3 })}
            </span>
          ) : null}
        </div>
      </div>
      {columns}
      <div className={styles.terminalBox}>
        <strong>{t("factory.terminalTitle")}</strong>
        <span>
          {t("factory.terminalSucceeded", {
            count: terminal.filter((d) => d.run.status === "succeeded").length,
          })}
        </span>
        <span>
          {t("factory.terminalCancelled", {
            count: terminal.filter((d) => d.run.status === "cancelled").length,
          })}
        </span>
        <span>{t("factory.terminalHint")}</span>
      </div>
    </div>
  );
}

export function FactoryNodeBody({ node, compact = false }: { node: PolvNode; compact?: boolean }) {
  const narrow = useIsNarrow();
  const snapshot = useWorkspace((s) => s.snapshot);
  const registry = useWorkspace((s) => s.factoryRegistry);
  const runs = useWorkspace((s) => s.factoryRuns);
  const openFactoryRoom = useWorkspace((s) => s.openFactoryRoom);
  const setView = useWorkspace((s) => s.setView);
  const detail = node.factoryId ? registry[node.factoryId] : undefined;
  const line =
    detail?.view?.lines.find((item) => item.id === node.lineId) ?? detail?.view?.lines[0] ?? null;
  const stagesLine = line;
  const instanceRuns = useMemo(
    () => runs.filter((item) => item.run.instanceNodeId === node.id),
    [runs, node.id],
  );
  const activeCount = instanceRuns.filter((item) =>
    ["queued", "running", "waiting_gate"].includes(item.run.status),
  ).length;
  const prioritized = useMemo(() => {
    const order = (detailRun: FactoryRunDetail) =>
      detailRun.position.kind === "gate_open"
        ? 0
        : detailRun.position.kind === "stage_running"
          ? 1
          : detailRun.position.kind === "decision_pending"
            ? 2
            : 3;
    return [...instanceRuns].sort((a, b) => order(a) - order(b));
  }, [instanceRuns]);
  const focusRun = prioritized[0] ?? null;
  const isCompact = compact || narrow;
  const configHash = line?.factory.configHash ?? "";

  if (!line || !stagesLine) {
    return (
      <div className={styles.factoryNode}>
        <div className={styles.instHead}>
          <div className={styles.instTitle}>
            <strong>{node.title}</strong>
            <span className={styles.instMeta}>{t("factory.definitionUnavailable")}</span>
          </div>
          <div className={styles.instActions}>
            <button
              type="button"
              className="btn primary sm"
              onClick={(event) => {
                event.stopPropagation();
                openFactoryRoom(node.id);
              }}
            >
              {t("factory.openRoom")}
            </button>
          </div>
        </div>
        <div className={styles.missingBody}>
          <Icon name="alert" size={15} />
          <span>{t("factory.definitionUnavailableBody")}</span>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.factoryNode}>
      <header className={styles.instHead}>
        <div className={styles.instTitle}>
          <strong>{node.title}</strong>
          <span className={styles.instMeta}>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setView(`factory:${node.factoryId ?? ""}`);
              }}
            >
              {line.name}
            </button>{" "}
            · {detail?.registration.name}
          </span>
        </div>
        <div className={styles.instActions}>
          <span
            className={styles.hash}
            title={
              configHash
                ? t("factory.configHashTitle", { hash: configHash })
                : t("factory.configHashMissing")
            }
          >
            {configHash ? `config ${configHash.slice(0, 8)}` : "config —"}
          </span>
          <button
            type="button"
            className="btn primary sm"
            onClick={(event) => {
              event.stopPropagation();
              openFactoryRoom(node.id);
            }}
          >
            <Icon name="expand" size={13} />
            {t("factory.openRoom")}
          </button>
        </div>
      </header>
      {isCompact ? (
        <div className={styles.pocket}>
          <div className={styles.pocketSummary}>
            <strong>
              {t(activeCount === 1 ? "factory.activeOne" : "factory.activeMany", {
                count: activeCount,
              })}
            </strong>
            <span>
              {t("factory.queueTitle")}{" "}
              {instanceRuns.filter((item) => item.position.kind === "queued").length}
            </span>
            <span>
              {t("factory.metricSucceededHeader")}{" "}
              {instanceRuns.filter((item) => item.run.status === "succeeded").length}
            </span>
          </div>
          {focusRun && stagesLine ? (
            <div className={styles.pocketOrder}>
              <strong>
                {orderTitle(
                  focusRun,
                  snapshot?.nodes.find((item) => item.id === focusRun.run.taskNodeId)?.title ??
                    null,
                )}
              </strong>
              <span>
                {statusFor(focusRun, stagesLine).label}
                {runStage(focusRun, stagesLine) ? ` · ${runStage(focusRun, stagesLine)}` : ""}
              </span>
            </div>
          ) : (
            <span className={styles.emptyCol}>{t("factory.noOrders")}</span>
          )}
          <button
            type="button"
            className="btn primary"
            onClick={(event) => {
              event.stopPropagation();
              openFactoryRoom(node.id);
            }}
          >
            {t("factory.openRoomFull")}
          </button>
        </div>
      ) : (
        <>
          <Track line={line} />
          <StationsBoard
            line={line}
            runs={instanceRuns}
            onSelect={(runId) => openFactoryRoom(node.id, runId)}
          />
        </>
      )}
    </div>
  );
}

export function TaskFactoryBacklink({ node }: { node: PolvNode }) {
  const snapshot = useWorkspace((s) => s.snapshot);
  const registry = useWorkspace((s) => s.factoryRegistry);
  const runs = useWorkspace((s) => s.factoryRuns);
  const openFactoryRoom = useWorkspace((s) => s.openFactoryRoom);
  const linked = runs.filter((item) => item.run.taskNodeId === node.id);
  if (!linked.length) return null;
  const detail = linked[0];
  const instance = snapshot?.nodes.find((item) => item.id === detail.run.instanceNodeId);
  const factory = instance?.factoryId ? registry[instance.factoryId] : undefined;
  const line = factory?.view?.lines.find(
    (item) => item.id === (instance?.lineId ?? detail.run.lineId),
  );
  const stage =
    detail.position.kind === "gate_open" ||
    detail.position.kind === "stage_running" ||
    detail.position.kind === "decision_pending"
      ? detail.position.stage
      : detail.stages[detail.stages.length - 1]?.stage;
  const gateOpen = detail.position.kind === "gate_open";
  return (
    <div className={styles.backlink}>
      <Icon name="layers" size={12} />
      <span>
        {t("factory.taskBacklink", {
          line: line?.name ?? detail.run.lineId,
          stage: stage ? stageDisplayName(line, stage) : "—",
        })}
        {gateOpen ? ` · ${t("factory.taskBacklinkGate")}` : ""}
        {linked.length > 1 ? ` · ${t("factory.taskBacklinkMore", { count: linked.length })}` : ""}
      </span>
      {instance ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            openFactoryRoom(instance.id, detail.run.id);
          }}
        >
          {t("factory.taskOpenOrder")}
        </button>
      ) : null}
    </div>
  );
}

export type { FactoryLineView };
