import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { Select } from "../../components/Select";
import { t } from "../../i18n/ptBR";
import { invoke } from "../../lib/ipc";
import type { FactoryLineView, FactoryRunDetail, FactoryStageRun, PolvNode } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import styles from "./FactoryRoom.module.css";
import { orderedStages } from "./lineGraph";

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 60_000) {
    const seconds = Math.round(ms / 1000);
    return t("factory.durationSecs", { value: seconds });
  }
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return t("factory.durationMinSec", { minutes, seconds });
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

function stageDisplayName(line: FactoryLineView | null, stageName: string): string {
  const stage = line?.graph.stages.find((item) => item.name === stageName);
  return stage?.displayName || stage?.name || stageName;
}

function statusFor(detail: FactoryRunDetail, line: FactoryLineView | null) {
  const pos = detail.position;
  if (pos.kind === "gate_open") {
    const gateName = pos.gates[0]?.gate ?? "gate";
    return {
      tone: styles.badgeReview,
      icon: "shield",
      label: t("factory.orderGateway", { gate: gateName }),
    };
  }
  if (pos.kind === "decision_pending") {
    return { tone: styles.badgeLive, icon: "refresh", label: t("factory.orderDeciding") };
  }
  if (pos.kind === "stage_running") {
    return {
      tone: styles.badgeLive,
      icon: "play",
      label:
        pos.visit > 1
          ? t("factory.orderRunningVisit", { visit: pos.visit })
          : t("factory.orderRunning"),
    };
  }
  if (pos.kind === "queued") {
    const startStage = pos.startStage ?? line?.graph.stages[0]?.name ?? null;
    return {
      tone: styles.badgePlan,
      icon: "clock",
      label: startStage
        ? t("factory.orderQueuedStart", { stage: stageDisplayName(line, startStage) })
        : t("factory.orderQueued"),
    };
  }
  if (detail.run.status === "failed") {
    return { tone: styles.badgeRejected, icon: "alert", label: t("factory.orderFailed") };
  }
  if (detail.run.status === "cancelled") {
    return { tone: styles.badgePlan, icon: "close", label: t("factory.statusCancelled") };
  }
  if (detail.run.status === "succeeded") {
    return { tone: styles.badgeDone, icon: "check", label: t("factory.statusSucceeded") };
  }
  return { tone: styles.badgePlan, icon: "clock", label: detail.run.status };
}

function runStageOf(detail: FactoryRunDetail, line: FactoryLineView | null): string | null {
  const pos = detail.position;
  if (pos.kind === "stage_running") return pos.stage;
  if (pos.kind === "gate_open") return pos.stage ?? null;
  if (pos.kind === "decision_pending") {
    return pos.stage ?? detail.stages[detail.stages.length - 1]?.stage ?? null;
  }
  if (pos.kind === "finished") {
    if (detail.run.status === "failed") {
      return detail.stages[detail.stages.length - 1]?.stage ?? null;
    }
    return null;
  }
  if (pos.kind === "queued") return pos.startStage ?? line?.graph.stages[0]?.name ?? null;
  return null;
}

function orderTitle(detail: FactoryRunDetail, task: PolvNode | undefined): string {
  if (task) return task.title;
  const first = detail.run.prompt.trim().split("\n")[0] ?? "";
  return first.length > 72 ? `${first.slice(0, 70)}…` : first || t("factory.orderUntitled");
}

function visitsFor(detail: FactoryRunDetail): number {
  const pos = detail.position;
  let max = 0;
  if ("visit" in pos && typeof pos.visit === "number") max = pos.visit;
  for (const stage of detail.stages) {
    if (stage.visit && stage.visit > max) max = stage.visit;
  }
  if (!max && detail.stages.length) max = 1;
  return max;
}

function StageChip({ stage, attempts }: { stage: FactoryStageRun; attempts: number }) {
  const dot =
    stage.status === "succeeded"
      ? styles.dotDone
      : stage.status === "running"
        ? styles.dotRun
        : stage.status === "failed"
          ? styles.dotFail
          : "";
  return (
    <span className={styles.stageChip}>
      <span className={`${styles.dot} ${dot}`} aria-hidden="true" />
      <strong>{stage.stage}</strong>
      <span>
        {t(`factory.stageStatus.${stage.status}` as Parameters<typeof t>[0])}
        {stage.visit && stage.visit > 1 ? ` · ${t("factory.visitN", { n: stage.visit })}` : ""}
        {attempts > 1 ? ` · ${t("factory.runAttempt", { n: attempts })}` : ""}
        {stage.startedAt && stage.finishedAt
          ? ` · ${formatDuration(stage.finishedAt - stage.startedAt)}`
          : ""}
      </span>
    </span>
  );
}

export function FactoryRoom() {
  const nodeId = useWorkspace((s) => s.factoryRoomNodeId);
  const initialRunId = useWorkspace((s) => s.factoryRoomRunId);
  const closeFactoryRoom = useWorkspace((s) => s.closeFactoryRoom);
  const snapshot = useWorkspace((s) => s.snapshot);
  const registry = useWorkspace((s) => s.factoryRegistry);
  const allRuns = useWorkspace((s) => s.factoryRuns);
  const pollFactory = useWorkspace((s) => s.pollFactory);
  const updateNode = useWorkspace((s) => s.updateNode);
  const showToast = useWorkspace((s) => s.showToast);
  const setView = useWorkspace((s) => s.setView);
  const setRoomTaskId = useWorkspace((s) => s.setRoomTaskId);
  const setFactoryLineTarget = useWorkspace((s) => s.setFactoryLineTarget);

  const [tab, setTab] = useState<"estacoes" | "ajustes">("estacoes");
  const [selectedRunId, setSelectedRunId] = useState<string | null>(initialRunId);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [taskId, setTaskId] = useState("");
  const [startStage, setStartStage] = useState("");
  const [busy, setBusy] = useState(false);
  const [gateAnswers, setGateAnswers] = useState<Record<string, string>>({});
  const [gateBusy, setGateBusy] = useState<string | null>(null);
  const [configTitle, setConfigTitle] = useState("");
  const [configLineId, setConfigLineId] = useState("");
  const [configPrompt, setConfigPrompt] = useState("");
  const [configContext, setConfigContext] = useState<string[]>([]);
  const [configAutomations, setConfigAutomations] = useState<Record<string, boolean>>({});
  const [configBusy, setConfigBusy] = useState(false);

  const openerRef = useRef<HTMLElement | null>(null);
  const openNodeRef = useRef<string | null>(null);
  if (nodeId && openNodeRef.current !== nodeId) {
    openNodeRef.current = nodeId;
    openerRef.current =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
  } else if (!nodeId) {
    openNodeRef.current = null;
  }

  const node = nodeId ? snapshot?.nodes.find((item) => item.id === nodeId) : undefined;
  const detail = node?.factoryId ? registry[node.factoryId] : undefined;
  const line =
    detail?.view?.lines.find((item) => item.id === node?.lineId) ?? detail?.view?.lines[0] ?? null;
  const configLine = detail?.view?.lines.find((item) => item.id === configLineId) ?? line ?? null;
  const instanceRuns = useMemo(
    () =>
      nodeId
        ? allRuns
            .filter((item) => item.run.instanceNodeId === nodeId)
            .sort((a, b) => b.run.createdAt - a.run.createdAt)
        : [],
    [allRuns, nodeId],
  );
  const selectedRun =
    instanceRuns.find((item) => item.run.id === selectedRunId) ?? instanceRuns[0] ?? null;

  useEffect(() => {
    if (!nodeId) {
      setSelectedRunId(null);
      return;
    }
    setSelectedRunId(initialRunId);
    setTab("estacoes");
    setNewOrderOpen(false);
    setGateAnswers({});
  }, [nodeId, initialRunId]);

  useEffect(() => {
    if (!node) return;
    setConfigTitle(node.title);
    setConfigLineId(node.lineId ?? line?.id ?? "");
    setConfigPrompt(node.defaultPrompt ?? "");
    setConfigContext(node.contextNodeIds ?? []);
    setConfigAutomations(node.automations ?? {});
    if (!newOrderOpen) setPrompt(node.defaultPrompt ?? "");
  }, [node, newOrderOpen, line?.id]);

  if (!nodeId || !node) return null;
  const boardNodes = snapshot?.nodes.filter((item) => item.board === node.board) ?? [];
  const tasks = boardNodes.filter((item) => item.type === "task");
  const contextCandidates = boardNodes.filter(
    (item) => !["factory", "task", "approval"].includes(item.type),
  );
  const activeRuns = instanceRuns.filter((item) =>
    ["queued", "running", "waiting_gate"].includes(item.run.status),
  );
  const currentHash = line?.factory.configHash ?? "";
  const stages = line ? orderedStages(line) : [];
  const queue = instanceRuns.filter((item) => item.position.kind === "queued");
  const terminal = instanceRuns.filter((item) =>
    ["succeeded", "cancelled"].includes(item.run.status),
  );
  const selectedTask = selectedRun?.run.taskNodeId
    ? snapshot?.nodes.find((item) => item.id === selectedRun.run.taskNodeId)
    : undefined;
  const pendingGates = selectedRun
    ? selectedRun.gates.filter((gate) => gate.status === "pending")
    : [];
  const canCreateOrder = Boolean(line && detail && node.factoryId);
  const selectedVisits = selectedRun ? visitsFor(selectedRun) : 0;

  async function startOrder(event: React.FormEvent) {
    event.preventDefault();
    if (!node || !detail || !line) {
      showToast(t("factory.newOrderUnavailable"));
      return;
    }
    if (!prompt.trim()) {
      showToast(t("factory.promptRequired"));
      return;
    }
    setBusy(true);
    try {
      const res = await invoke<FactoryRunDetail>("factory_run_start", {
        factoryId: node.factoryId,
        lineId: line.id,
        prompt: prompt.trim(),
        stage: startStage || undefined,
        instanceNodeId: node.id,
        boardId: node.board,
        taskNodeId: taskId || undefined,
        contextNodeIds: node.contextNodeIds ?? [],
      });
      setPrompt("");
      setTaskId("");
      setStartStage("");
      setNewOrderOpen(false);
      setSelectedRunId(res.run?.id ?? null);
      await pollFactory();
      showToast(t("factory.orderCreated"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("factory.startError"));
    } finally {
      setBusy(false);
    }
  }

  async function answerGate(gateId: string) {
    const answer = (gateAnswers[gateId] ?? "").trim();
    if (!answer) return;
    setGateBusy(gateId);
    try {
      await invoke("factory_gate_answer", { gateId, answer });
      setGateAnswers((prev) => ({ ...prev, [gateId]: "" }));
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

  async function saveConfig(event: React.FormEvent) {
    event.preventDefault();
    if (!node) return;
    setConfigBusy(true);
    try {
      await updateNode(node.id, {
        title: configTitle.trim() || node.title,
        lineId: configLineId || node.lineId,
        defaultPrompt: configPrompt,
        contextNodeIds: configContext,
        automations: configAutomations,
      });
      showToast(t("factory.configSaved"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("factory.errorGeneric"));
    } finally {
      setConfigBusy(false);
    }
  }

  function closeRoom() {
    const opener = openerRef.current;
    openerRef.current = null;
    closeFactoryRoom();
    requestAnimationFrame(() => {
      if (opener && opener.isConnected) {
        opener.focus({ preventScroll: true });
      } else {
        document.getElementById("stage")?.focus({ preventScroll: true });
      }
    });
  }

  function openDefinition() {
    if (!node?.factoryId) return;
    setFactoryLineTarget(node.lineId ?? null);
    closeFactoryRoom();
    setView(`factory:${node.factoryId}`);
  }

  function openTask() {
    if (!selectedTask || !node) return;
    const taskIdToOpen = selectedTask.id;
    closeFactoryRoom();
    setView(node.board);
    setRoomTaskId(taskIdToOpen);
  }

  function toggleNewOrder() {
    if (!canCreateOrder) return;
    if (!newOrderOpen && !prompt.trim()) {
      setPrompt(node?.defaultPrompt ?? "");
      setStartStage(node?.startStage ?? "");
    }
    setNewOrderOpen((open) => !open);
  }

  function cardsForStage(stageName: string) {
    return instanceRuns
      .filter((item) => {
        if (["succeeded", "cancelled"].includes(item.run.status)) return false;
        if (item.position.kind === "queued") return false;
        return runStageOf(item, line) === stageName;
      })
      .sort((a, b) => {
        const rank = (detailRun: FactoryRunDetail) =>
          detailRun.position.kind === "gate_open"
            ? 0
            : detailRun.position.kind === "decision_pending"
              ? 1
              : detailRun.run.status === "running"
                ? 2
                : 3;
        return rank(a) - rank(b);
      });
  }

  function roomCard(detailRun: FactoryRunDetail) {
    const meta = statusFor(detailRun, line);
    const task = detailRun.run.taskNodeId
      ? snapshot?.nodes.find((item) => item.id === detailRun.run.taskNodeId)
      : undefined;
    return (
      <button
        key={detailRun.run.id}
        type="button"
        className={`${styles.roomCard} ${detailRun.position.kind === "gate_open" ? styles.roomCardGate : ""} ${selectedRun?.run.id === detailRun.run.id ? styles.roomCardSelected : ""}`}
        aria-label={`${orderTitle(detailRun, task)}: ${meta.label}${task ? `; task vinculada ${task.title}` : ""}`}
        onClick={() => {
          setSelectedRunId(detailRun.run.id);
          setGateAnswers({});
        }}
      >
        <span className={styles.cardTitle}>{orderTitle(detailRun, task)}</span>
        <span className={`${styles.cardState} ${meta.tone}`}>
          <Icon name={meta.icon} size={12} />
          {meta.label}
        </span>
        <span className={styles.cardFooter}>
          {line?.graph.stages.length ? (
            <span>
              {t("factory.worker", {
                name:
                  line.graph.stages.find((stage) => stage.name === runStageOf(detailRun, line))
                    ?.worker ?? "—",
              })}
            </span>
          ) : null}
          {task ? (
            <span>
              <Icon name="checkSquare" size={11} />
              {task.title}
            </span>
          ) : null}
        </span>
      </button>
    );
  }

  const queueShown = queue.slice(0, 3);
  const automationLabel = (automation: NonNullable<FactoryLineView["automations"]>[number]) => {
    const triggers = automation.triggers.map((trigger) =>
      trigger.provider === "schedule" && trigger.cron
        ? t("factory.triggerSchedule", { cron: trigger.cron })
        : t("factory.triggerOther", {
            provider: trigger.provider,
            event: trigger.event,
          }),
    );
    const name = automation.displayName || automation.name;
    return triggers.length ? `${name} · ${triggers.join(" · ")}` : name;
  };

  return (
    <Dialog.Root open onOpenChange={(open) => (!open ? closeRoom() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className={styles.dialog}
          aria-labelledby="factoryRoomTitle"
          aria-describedby={undefined}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <header className={styles.roomHeader}>
            <div className={styles.roomHeaderTitle}>
              <Dialog.Title asChild>
                <h2 id="factoryRoomTitle">{node.title}</h2>
              </Dialog.Title>
              <p className={styles.meta}>
                {line ? (
                  <button type="button" className={styles.linkBtn} onClick={openDefinition}>
                    {line.name}
                  </button>
                ) : (
                  t("factory.notLinked")
                )}{" "}
                · {detail?.registration.name ?? node.factoryId ?? "—"} ·{" "}
                {currentHash ? `config ${currentHash.slice(0, 8)}` : t("factory.configHashMissing")}{" "}
                ·{" "}
                {t(activeRuns.length === 1 ? "factory.activeOne" : "factory.activeMany", {
                  count: activeRuns.length,
                })}
              </p>
            </div>
            <div className={styles.roomHeaderActions}>
              <button
                type="button"
                className="btn primary sm"
                disabled={!canCreateOrder}
                aria-expanded={newOrderOpen}
                aria-describedby={canCreateOrder ? undefined : "factoryOrderUnavailable"}
                title={canCreateOrder ? undefined : t("factory.newOrderUnavailable")}
                onClick={toggleNewOrder}
              >
                <Icon name="plus" size={14} />
                {t("factory.newOrder")}
              </button>
              <Dialog.Close asChild>
                <button type="button" className="iconBtn" aria-label={t("factory.roomClose")}>
                  <Icon name="close" size={18} />
                </button>
              </Dialog.Close>
            </div>
          </header>
          {!canCreateOrder ? (
            <p id="factoryOrderUnavailable" className={styles.v33Unavailable} role="note">
              <Icon name="alert" size={14} />
              {t("factory.newOrderUnavailable")}
            </p>
          ) : null}

          <div className={styles.tabs} role="tablist" aria-label={t("factory.roomKicker")}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "estacoes"}
              className={`${styles.tab} ${tab === "estacoes" ? styles.tabActive : ""}`}
              onClick={() => setTab("estacoes")}
            >
              {t("factory.roomStations")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ajustes"}
              className={`${styles.tab} ${tab === "ajustes" ? styles.tabActive : ""}`}
              onClick={() => setTab("ajustes")}
            >
              {t("factory.roomSettings")}
            </button>
          </div>

          <div className={styles.body}>
            {newOrderOpen && canCreateOrder ? (
              <form className={styles.v33NewOrder} onSubmit={(event) => void startOrder(event)}>
                <label className="field">
                  {t("factory.runPromptLabel")}
                  <textarea
                    rows={3}
                    value={prompt}
                    placeholder={t("factory.runPromptPlaceholder")}
                    onChange={(event) => setPrompt(event.target.value)}
                  />
                </label>
                <div className={styles.formRow}>
                  <div className="field">
                    <span>{t("factory.orderTaskLabel")}</span>
                    <Select
                      label={t("factory.orderTaskLabel")}
                      value={taskId}
                      onChange={setTaskId}
                      options={[
                        { value: "", label: t("factory.orderTaskNone") },
                        ...tasks.map((task) => ({ value: task.id, label: task.title })),
                      ]}
                    />
                  </div>
                  <div className="field">
                    <span>{t("factory.runStageLabel")}</span>
                    <Select
                      label={t("factory.runStageLabel")}
                      value={startStage}
                      onChange={setStartStage}
                      options={[
                        { value: "", label: t("factory.runStageDefault") },
                        ...stages.map((stage) => ({
                          value: stage.name,
                          label: stage.displayName || stage.name,
                        })),
                      ]}
                    />
                  </div>
                </div>
                <div className={styles.formActions}>
                  <button
                    type="button"
                    className="btn secondary sm"
                    onClick={() => setNewOrderOpen(false)}
                  >
                    {t("common.cancel")}
                  </button>
                  <button type="submit" className="btn primary sm" disabled={busy}>
                    {busy ? t("factory.starting") : t("factory.createOrder")}
                  </button>
                </div>
              </form>
            ) : null}

            {tab === "ajustes" ? (
              <form className={styles.configForm} onSubmit={(event) => void saveConfig(event)}>
                <header className={styles.v33ConfigHead}>
                  <span className={styles.k}>{t("factory.instanceEyebrow")}</span>
                  <p className={styles.muted}>
                    {t("factory.instanceSummary", {
                      title: configTitle || node.title,
                      line: configLine?.name ?? "—",
                      factory: detail?.registration.name ?? node.factoryId ?? "—",
                    })}
                  </p>
                </header>
                <label className="field">
                  {t("factory.instanceNameLabel")}
                  <input
                    value={configTitle}
                    maxLength={80}
                    onChange={(event) => setConfigTitle(event.target.value)}
                  />
                </label>
                <div className="field">
                  <span>{t("factory.instanceLineLabel")}</span>
                  <Select
                    label={t("factory.instanceLineLabel")}
                    value={configLineId}
                    describedBy="factoryLineHint"
                    onChange={setConfigLineId}
                    options={(detail?.view?.lines ?? []).map((item) => ({
                      value: item.id,
                      label: item.name,
                    }))}
                  />
                  <span id="factoryLineHint" className="fieldHint">
                    {t("factory.instanceLineHint")}
                  </span>
                </div>
                <label className="field">
                  {t("factory.instanceDefaultPromptLabel")}
                  <textarea
                    rows={4}
                    value={configPrompt}
                    onChange={(event) => setConfigPrompt(event.target.value)}
                  />
                </label>
                <fieldset className={styles.checkGroup}>
                  <legend>{t("factory.instanceContextLabel")}</legend>
                  {contextCandidates.length === 0 ? (
                    <p className={styles.muted}>{t("factory.instanceNoContextNodes")}</p>
                  ) : (
                    contextCandidates.map((item) => (
                      <label key={item.id} className={styles.checkRow}>
                        <input
                          type="checkbox"
                          checked={configContext.includes(item.id)}
                          onChange={(event) =>
                            setConfigContext((prev) =>
                              event.target.checked
                                ? [...prev, item.id]
                                : prev.filter((id) => id !== item.id),
                            )
                          }
                        />
                        <span>{item.title}</span>
                      </label>
                    ))
                  )}
                </fieldset>
                {configLine && configLine.automations.length > 0 ? (
                  <fieldset className={styles.checkGroup}>
                    <legend>{t("factory.instanceAutomationsLabel")}</legend>
                    {configLine.automations.map((automation) => {
                      const enabled = configAutomations[automation.name] ?? automation.enabled;
                      return (
                        <label key={automation.name} className={styles.checkRow}>
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(event) =>
                              setConfigAutomations((prev) => ({
                                ...prev,
                                [automation.name]: event.target.checked,
                              }))
                            }
                          />
                          <span>{automationLabel(automation)}</span>
                        </label>
                      );
                    })}
                  </fieldset>
                ) : null}
                <div className={styles.v33ConfigActions}>
                  <button
                    type="submit"
                    className="btn primary sm"
                    disabled={configBusy || !configLineId}
                  >
                    {t("factory.saveSettings")}
                  </button>
                </div>
              </form>
            ) : (
              <div className={styles.split}>
                <div className={styles.boardPane}>
                  {!line ? (
                    <div className={styles.v33BoardEmpty} role="note">
                      <Icon name="alert" size={16} />
                      <div>
                        <strong>{t("factory.definitionUnavailable")}</strong>
                        <p>{t("factory.definitionUnavailableBody")}</p>
                      </div>
                    </div>
                  ) : (
                    <div className={styles.columns}>
                      <div className={styles.tray}>
                        <div className={styles.colHead}>
                          <strong>{t("factory.queueTitle")}</strong>
                          <span className={styles.colCount}>{queue.length}</span>
                        </div>
                        <div className={styles.cards}>
                          {queueShown.map((item) => roomCard(item))}
                          {!queue.length ? (
                            <span className={styles.muted}>{t("factory.queueEmpty")}</span>
                          ) : null}
                          {queue.length > queueShown.length ? (
                            <span className={styles.muted}>
                              {t("factory.moreOrders", { count: queue.length - queueShown.length })}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      {stages.map((stage) => {
                        const cards = cardsForStage(stage.name);
                        const shown = cards.slice(0, 3);
                        return (
                          <div
                            key={stage.name}
                            className={`${styles.col} ${stage.gates.length ? styles.colGate : ""}`}
                          >
                            <div className={styles.colHead}>
                              <div className={styles.colTitle}>
                                <strong>{stage.displayName || stage.name}</strong>
                                <small>
                                  {stage.worker ? t("factory.worker", { name: stage.worker }) : "—"}
                                  {stage.gates.length
                                    ? ` · ${t("factory.gateCount", { count: stage.gates.length })}`
                                    : ""}
                                </small>
                              </div>
                              <span className={styles.colCount}>{cards.length}</span>
                            </div>
                            <div className={styles.cards}>
                              {shown.map((item) => roomCard(item))}
                              {!shown.length ? (
                                <span className={styles.muted}>{t("factory.noOrdersColumn")}</span>
                              ) : null}
                              {cards.length > shown.length ? (
                                <span className={styles.muted}>
                                  {t("factory.moreOrders", { count: cards.length - shown.length })}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                      <div className={styles.terminal}>
                        <strong>{t("factory.terminalTitle")}</strong>
                        <span>
                          {t("factory.terminalSucceeded", {
                            count: terminal.filter((item) => item.run.status === "succeeded")
                              .length,
                          })}
                        </span>
                        <span>
                          {t("factory.terminalCancelled", {
                            count: terminal.filter((item) => item.run.status === "cancelled")
                              .length,
                          })}
                        </span>
                        <span>{t("factory.terminalHint")}</span>
                      </div>
                    </div>
                  )}
                </div>

                <aside className={styles.inspector} aria-label={t("factory.inspectorLabel")}>
                  {selectedRun ? (
                    <>
                      <div className={styles.v33InspectorHero}>
                        {(() => {
                          const meta = statusFor(selectedRun, line);
                          return (
                            <span className={`${styles.badge} ${meta.tone}`}>
                              <Icon name={meta.icon} size={13} />
                              {meta.label}
                            </span>
                          );
                        })()}
                        <h3>{orderTitle(selectedRun, selectedTask)}</h3>
                      </div>
                      {selectedRun.run.error ? (
                        <p className={styles.errorLine} role="alert">
                          <Icon name="alert" size={14} />
                          {selectedRun.run.error}
                        </p>
                      ) : null}
                      {selectedRun.position.kind === "gate_open" ? (
                        <div className={styles.gateCard}>
                          {pendingGates.map((gate) => (
                            <div key={gate.id} className={styles.gateItem}>
                              <div className={styles.gateHead}>
                                <span className={`${styles.badge} ${styles.badgeReview}`}>
                                  <Icon name="shield" size={13} />
                                  {t("factory.statusWaitingGate")}
                                </span>
                                <strong>{gate.gate}</strong>
                              </div>
                              <p>{gate.prompt}</p>
                              <p className={styles.muted}>
                                <strong>{t("factory.gateOutputs")}:</strong> {gate.outputs}
                              </p>
                              <label className="field">
                                {t("factory.gateAnswerLabel")}
                                <textarea
                                  rows={3}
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
                                  onClick={() => void answerGate(gate.id)}
                                >
                                  {t("factory.gateAnswerSubmit")}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {selectedRun.position.kind === "decision_pending" ? (
                        <div className={styles.decisionCard}>
                          <div className={styles.gateHead}>
                            <span className={`${styles.badge} ${styles.badgeLive}`}>
                              <Icon name="refresh" size={13} />
                              {t("factory.orderDeciding")}
                            </span>
                            <span className={styles.muted}>
                              {t("factory.decisionRetryInfo", {
                                retry: selectedRun.position.retry,
                              })}
                            </span>
                          </div>
                          <p className={styles.muted}>
                            {t("factory.decisionTargets", {
                              targets: selectedRun.position.allowedTargets.join(", "),
                            })}
                          </p>
                        </div>
                      ) : null}
                      <div className={styles.v33InspectorActions}>
                        {["queued", "running", "waiting_gate"].includes(selectedRun.run.status) ? (
                          <button
                            type="button"
                            className={styles.v33DangerLink}
                            onClick={() => void cancelRun(selectedRun.run.id)}
                          >
                            <Icon name="close" size={13} />
                            {t("factory.runCancel")}
                          </button>
                        ) : null}
                        {selectedRun.run.status === "failed" ? (
                          <button
                            type="button"
                            className="btn secondary sm"
                            onClick={() => void retryRun(selectedRun.run.id)}
                          >
                            <Icon name="refresh" size={13} />
                            {t("factory.runRetry")}
                          </button>
                        ) : null}
                      </div>
                      <details className={styles.v33OrderDetails}>
                        <summary>
                          <span>{t("factory.inspectorDetails")}</span>
                          <span className={styles.v33DetailsMeta}>
                            {selectedVisits > 0
                              ? t(
                                  selectedVisits === 1
                                    ? "factory.inspectorVisitsOne"
                                    : "factory.inspectorVisitsMany",
                                  { count: selectedVisits },
                                )
                              : ""}
                            <span aria-hidden="true">+</span>
                          </span>
                        </summary>
                        <div className={styles.v33DetailsBody}>
                          {selectedRun.run.prompt ? (
                            <p className={styles.promptText}>{selectedRun.run.prompt}</p>
                          ) : null}
                          <div className={styles.inspectorBlock}>
                            <span className={styles.k}>{t("factory.inspectorLink")}</span>
                            {selectedTask ? (
                              <p>
                                {t("factory.inspectorTaskLabel")}{" "}
                                <button type="button" className={styles.linkBtn} onClick={openTask}>
                                  {selectedTask.title}
                                </button>
                              </p>
                            ) : (
                              <p className={styles.muted}>{t("factory.inspectorNoTask")}</p>
                            )}
                          </div>
                          <div className={styles.inspectorBlock}>
                            <span className={styles.k}>{t("factory.inspectorConfig")}</span>
                            <p className={styles.muted}>
                              {selectedRun.run.configHash
                                ? t("factory.inspectorOrderConfig", {
                                    hash: selectedRun.run.configHash.slice(0, 8),
                                  })
                                : t("factory.configHashMissing")}
                              {selectedRun.run.configHash &&
                              currentHash &&
                              selectedRun.run.configHash !== currentHash
                                ? ` · ${t("factory.configDrift")}`
                                : ""}
                            </p>
                          </div>
                          <div className={styles.inspectorBlock}>
                            <span className={styles.k}>{t("factory.inspectorTrail")}</span>
                            {selectedRun.stages.length ? (
                              <div className={styles.stageList}>
                                {selectedRun.stages.map((stage) => (
                                  <StageChip
                                    key={stage.id}
                                    stage={stage}
                                    attempts={
                                      selectedRun.attempts.filter(
                                        (attempt) => attempt.stageRunId === stage.id,
                                      ).length
                                    }
                                  />
                                ))}
                              </div>
                            ) : (
                              <p className={styles.muted}>{t("factory.inspectorNoTrail")}</p>
                            )}
                          </div>
                          {selectedRun.decisions.some(
                            (decision) => decision.status === "rejected",
                          ) ? (
                            <div className={styles.inspectorBlock}>
                              <span className={styles.k}>{t("factory.inspectorDecisions")}</span>
                              {selectedRun.decisions.map((decision) => (
                                <p key={decision.id} className={styles.muted}>
                                  {t("factory.decisionAttempt", { n: decision.attempt })} ·{" "}
                                  {decision.status}
                                  {decision.validationError ? ` · ${decision.validationError}` : ""}
                                </p>
                              ))}
                            </div>
                          ) : null}
                          {selectedRun.transitions.length ? (
                            <details className={styles.events}>
                              <summary>{t("factory.inspectorTransitions")}</summary>
                              <ol className={styles.eventList}>
                                {selectedRun.transitions.map((transition) => (
                                  <li key={transition.id}>
                                    <strong>
                                      {transition.fromStage ?? t("factory.start")} →{" "}
                                      {transition.toStage}
                                    </strong>{" "}
                                    <span className={styles.muted}>
                                      {formatDate(transition.createdAt)}
                                      {transition.whenText ? ` · ${transition.whenText}` : ""}
                                    </span>
                                  </li>
                                ))}
                              </ol>
                            </details>
                          ) : null}
                          <details className={styles.events}>
                            <summary>
                              {t("factory.eventsCount", { count: selectedRun.events.length })}
                            </summary>
                            <ol className={styles.eventList}>
                              {selectedRun.events.slice(-12).map((event) => (
                                <li key={event.id}>
                                  <span className={styles.mono}>{formatDate(event.createdAt)}</span>{" "}
                                  <strong>{event.kind}</strong>
                                </li>
                              ))}
                            </ol>
                          </details>
                        </div>
                      </details>
                    </>
                  ) : (
                    <div className={styles.emptyInspector}>
                      <h3>{line ? t("factory.noOrders") : t("factory.definitionUnavailable")}</h3>
                      <p className={styles.muted}>
                        {line ? t("factory.noOrdersBody") : t("factory.definitionUnavailableBody")}
                      </p>
                      {line ? (
                        <button
                          type="button"
                          className="btn primary sm"
                          onClick={() => {
                            setNewOrderOpen(true);
                            if (!prompt.trim()) {
                              setPrompt(node.defaultPrompt ?? "");
                              setStartStage(node.startStage ?? "");
                            }
                          }}
                        >
                          <Icon name="plus" size={13} />
                          {t("factory.newOrder")}
                        </button>
                      ) : (
                        <p className={styles.v33Reason}>
                          <Icon name="alert" size={13} />
                          {t("factory.newOrderUnavailable")}
                        </p>
                      )}
                    </div>
                  )}
                </aside>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
