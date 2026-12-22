import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
import { invoke } from "../../lib/ipc";
import type { FactoryLineView, FactoryRunDetail, FactoryStageRun, PolvNode } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import styles from "./FactoryRoom.module.css";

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

function statusMeta(detail: FactoryRunDetail) {
  const pos = detail.position;
  if (pos.kind === "gate_open") {
    return {
      tone: styles.badgeReview,
      icon: "shield",
      label: t("factory.statusWaitingGate"),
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
          : t("factory.statusRunning"),
    };
  }
  if (pos.kind === "queued") {
    return { tone: styles.badgePlan, icon: "clock", label: t("factory.statusQueued") };
  }
  if (detail.run.status === "failed") {
    return { tone: styles.badgeRejected, icon: "alert", label: t("factory.statusFailed") };
  }
  if (detail.run.status === "cancelled") {
    return { tone: styles.badgePlan, icon: "close", label: t("factory.statusCancelled") };
  }
  if (detail.run.status === "succeeded") {
    return { tone: styles.badgeDone, icon: "check", label: t("factory.statusSucceeded") };
  }
  return { tone: styles.badgePlan, icon: "clock", label: detail.run.status };
}

function runStageOf(detail: FactoryRunDetail, line: FactoryLineView): string | null {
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
  if (pos.kind === "queued") return pos.startStage ?? line.graph.stages[0]?.name ?? null;
  return null;
}

function orderTitle(detail: FactoryRunDetail, task: PolvNode | undefined): string {
  if (task) return task.title;
  const first = detail.run.prompt.trim().split("\n")[0] ?? "";
  return first.length > 72 ? `${first.slice(0, 70)}…` : first || t("factory.orderUntitled");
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
  const [configPrompt, setConfigPrompt] = useState("");
  const [configContext, setConfigContext] = useState<string[]>([]);
  const [configStage, setConfigStage] = useState("");
  const [configAutomations, setConfigAutomations] = useState<Record<string, boolean>>({});
  const [configBusy, setConfigBusy] = useState(false);

  const node = nodeId ? snapshot?.nodes.find((item) => item.id === nodeId) : undefined;
  const detail = node?.factoryId ? registry[node.factoryId] : undefined;
  const line =
    detail?.view?.lines.find((item) => item.id === node?.lineId) ?? detail?.view?.lines[0] ?? null;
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
    setConfigPrompt(node.defaultPrompt ?? "");
    setConfigContext(node.contextNodeIds ?? []);
    setConfigStage(node.startStage ?? "");
    setConfigAutomations(node.automations ?? {});
    if (!newOrderOpen) setPrompt(node.defaultPrompt ?? "");
  }, [node, newOrderOpen]);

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
  const stages = line?.graph.stages ?? [];
  const queue = instanceRuns.filter((item) => item.position.kind === "queued");
  const terminal = instanceRuns.filter((item) =>
    ["succeeded", "cancelled"].includes(item.run.status),
  );
  const selectedPos = selectedRun?.position;
  const selectedTask = selectedRun?.run.taskNodeId
    ? snapshot?.nodes.find((item) => item.id === selectedRun.run.taskNodeId)
    : undefined;
  const pendingGates = selectedRun
    ? selectedRun.gates.filter((gate) => gate.status === "pending")
    : [];

  async function startOrder(event: React.FormEvent) {
    event.preventDefault();
    if (!node || !detail || !line) return;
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
        defaultPrompt: configPrompt,
        contextNodeIds: configContext,
        startStage: configStage || null,
        automations: configAutomations,
      });
      showToast(t("factory.configSaved"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("factory.errorGeneric"));
    } finally {
      setConfigBusy(false);
    }
  }

  function openDefinition() {
    if (!node?.factoryId) return;
    closeFactoryRoom();
    setView(`factory:${node.factoryId}`);
  }

  function openTask() {
    if (!selectedTask) return;
    const taskIdToOpen = selectedTask.id;
    closeFactoryRoom();
    setRoomTaskId(taskIdToOpen);
  }

  function cardsForStage(stageName: string) {
    return instanceRuns
      .filter((item) => {
        if (["succeeded", "cancelled"].includes(item.run.status)) return false;
        if (item.position.kind === "queued") return false;
        return runStageOf(item, line as FactoryLineView) === stageName;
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
    const meta = statusMeta(detailRun);
    const task = detailRun.run.taskNodeId
      ? snapshot?.nodes.find((item) => item.id === detailRun.run.taskNodeId)
      : undefined;
    return (
      <button
        key={detailRun.run.id}
        type="button"
        className={`${styles.roomCard} ${detailRun.position.kind === "gate_open" ? styles.roomCardGate : ""} ${selectedRun?.run.id === detailRun.run.id ? styles.roomCardSelected : ""}`}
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
      </button>
    );
  }

  return (
    <Dialog.Root open onOpenChange={(open) => (!open ? closeFactoryRoom() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className={styles.dialog}
          aria-labelledby="factoryRoomTitle"
          aria-describedby={undefined}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className={styles.head}>
            <div className={styles.headMeta}>
              <Icon name="layers" size={14} />
              <span>{t("factory.roomKicker")}</span>
            </div>
            <div className={styles.headActions}>
              <Dialog.Close asChild>
                <button type="button" className="iconBtn" aria-label={t("common.close")}>
                  <Icon name="close" size={16} />
                </button>
              </Dialog.Close>
            </div>
          </div>

          <div className={styles.roomHeader}>
            <div>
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
                · {detail?.registration.name ?? node.factoryId} ·{" "}
                {currentHash ? `config ${currentHash.slice(0, 8)}` : t("factory.configHashMissing")}{" "}
                · {t("factory.roomActiveCount", { count: activeRuns.length })}
              </p>
            </div>
            <button
              type="button"
              className="btn primary sm"
              onClick={() => setNewOrderOpen((open) => !open)}
            >
              <Icon name="plus" size={14} />
              {t("factory.newOrder")}
            </button>
          </div>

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
            {newOrderOpen ? (
              <form className={styles.newOrder} onSubmit={(event) => void startOrder(event)}>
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
                  <label className="field">
                    {t("factory.orderTaskLabel")}
                    <select value={taskId} onChange={(event) => setTaskId(event.target.value)}>
                      <option value="">{t("factory.orderTaskNone")}</option>
                      {tasks.map((task) => (
                        <option key={task.id} value={task.id}>
                          {task.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    {t("factory.runStageLabel")}
                    <select
                      value={startStage}
                      onChange={(event) => setStartStage(event.target.value)}
                    >
                      <option value="">{t("factory.runStageDefault")}</option>
                      {stages.map((stage) => (
                        <option key={stage.name} value={stage.name}>
                          {stage.displayName || stage.name}
                        </option>
                      ))}
                    </select>
                  </label>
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
                <label className="field">
                  {t("factory.instanceNameLabel")}
                  <input
                    value={configTitle}
                    maxLength={80}
                    onChange={(event) => setConfigTitle(event.target.value)}
                  />
                </label>
                <label className="field">
                  {t("factory.instanceLineLabel")}
                  <input value={line?.name ?? ""} disabled readOnly />
                </label>
                <label className="field">
                  {t("factory.instanceDefaultPromptLabel")}
                  <textarea
                    rows={3}
                    value={configPrompt}
                    onChange={(event) => setConfigPrompt(event.target.value)}
                  />
                </label>
                <label className="field">
                  {t("factory.instanceStartStageLabel")}
                  <select
                    value={configStage}
                    onChange={(event) => setConfigStage(event.target.value)}
                  >
                    <option value="">{t("factory.runStageDefault")}</option>
                    {stages.map((stage) => (
                      <option key={stage.name} value={stage.name}>
                        {stage.displayName || stage.name}
                      </option>
                    ))}
                  </select>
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
                {line && line.automations.length > 0 ? (
                  <fieldset className={styles.checkGroup}>
                    <legend>{t("factory.instanceAutomationsLabel")}</legend>
                    {line.automations.map((automation) => {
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
                          <span>{automation.displayName || automation.name}</span>
                        </label>
                      );
                    })}
                  </fieldset>
                ) : null}
                <div className={styles.formActions}>
                  <button type="submit" className="btn primary sm" disabled={configBusy}>
                    {t("factory.saveSettings")}
                  </button>
                </div>
              </form>
            ) : (
              <div className={styles.split}>
                <div className={styles.boardPane}>
                  <div className={styles.columns}>
                    <div className={styles.tray}>
                      <div className={styles.colHead}>
                        <strong>{t("factory.queueTitle")}</strong>
                        <span className={styles.colCount}>{queue.length}</span>
                      </div>
                      <div className={styles.cards}>
                        {queue.map((item) => roomCard(item))}
                        {!queue.length ? (
                          <span className={styles.muted}>{t("factory.queueEmpty")}</span>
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
                          count: terminal.filter((item) => item.run.status === "succeeded").length,
                        })}
                      </span>
                      <span>
                        {t("factory.terminalCancelled", {
                          count: terminal.filter((item) => item.run.status === "cancelled").length,
                        })}
                      </span>
                      <span>{t("factory.terminalHint")}</span>
                    </div>
                  </div>
                </div>

                <aside className={styles.inspector} aria-label={t("factory.inspectorLabel")}>
                  {selectedRun ? (
                    <>
                      <div className={styles.inspectorHead}>
                        {(() => {
                          const meta = statusMeta(selectedRun);
                          return (
                            <span className={`${styles.badge} ${meta.tone}`}>
                              <Icon name={meta.icon} size={13} />
                              {meta.label}
                            </span>
                          );
                        })()}
                      </div>
                      <h3>{orderTitle(selectedRun, selectedTask)}</h3>
                      {selectedRun.run.status !== "failed" &&
                      selectedRun.run.status !== "cancelled" ? (
                        <p className={styles.promptText}>{selectedRun.run.prompt}</p>
                      ) : null}
                      {selectedRun.run.error ? (
                        <p className={styles.errorLine} role="alert">
                          <Icon name="alert" size={14} />
                          {selectedRun.run.error}
                        </p>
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
                      {selectedPos?.kind === "gate_open" ? (
                        <div className={styles.gateCard}>
                          <div className={styles.gateHead}>
                            <span className={`${styles.badge} ${styles.badgeReview}`}>
                              <Icon name="shield" size={13} />
                              {t("factory.statusWaitingGate")}
                            </span>
                            <strong>{pendingGates[0]?.gate}</strong>
                          </div>
                          {pendingGates.map((gate) => (
                            <div key={gate.id} className={styles.gateItem}>
                              <p>{gate.prompt}</p>
                              <p className={styles.muted}>
                                <strong>{t("factory.gateOutputs")}:</strong> {gate.outputs}
                              </p>
                              <label className="field">
                                {t("factory.gateAnswerLabel")}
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
                      {selectedPos?.kind === "decision_pending" ? (
                        <div className={styles.decisionCard}>
                          <div className={styles.gateHead}>
                            <span className={`${styles.badge} ${styles.badgeLive}`}>
                              <Icon name="refresh" size={13} />
                              {t("factory.orderDeciding")}
                            </span>
                            <span className={styles.muted}>
                              {t("factory.decisionRetryInfo", { retry: selectedPos.retry })}
                            </span>
                          </div>
                          <p className={styles.muted}>
                            {t("factory.decisionTargets", {
                              targets: selectedPos.allowedTargets.join(", "),
                            })}
                          </p>
                        </div>
                      ) : null}
                      {selectedRun.decisions.some((decision) => decision.status === "rejected") ? (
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
                      <div className={styles.formActions}>
                        {["queued", "running", "waiting_gate"].includes(selectedRun.run.status) ? (
                          <button
                            type="button"
                            className="btn ghost sm"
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
                    </>
                  ) : (
                    <div className={styles.emptyInspector}>
                      <p className={styles.muted}>{t("factory.inspectorEmpty")}</p>
                      <button
                        type="button"
                        className="btn primary sm"
                        onClick={() => setNewOrderOpen(true)}
                      >
                        <Icon name="plus" size={13} />
                        {t("factory.newOrder")}
                      </button>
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
