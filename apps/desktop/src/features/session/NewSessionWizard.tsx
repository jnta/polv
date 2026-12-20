import * as Dialog from "@radix-ui/react-dialog";
import * as Select from "@radix-ui/react-select";
import { useEffect, useMemo, useRef, useState } from "react";
import { type FormErrorItem, FormErrorSummary } from "../../components/FormErrorSummary";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
import { invoke } from "../../lib/ipc";
import {
  NODE_ICON,
  NODE_LABEL,
  type PolvNode,
  type RuntimeInfo,
  type WorkspaceSnapshot,
} from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import { scopeOfNode } from "../search/search";
import styles from "./NewSessionWizard.module.css";

const STEP_NAMES = [t("ui.destino"), t("nodeType.context"), t("ui.agente-e-nome")];
const STEP_INTROS = [
  t("ui.escolha-onde-a-sessao-nasce-no-workspace"),
  t("ui.decida-o-que-o-agente-pode-ler-nesta-ses"),
  t("ui.escolha-o-runtime-local-e-de-um-nome-a-s"),
];

interface DestinationOption {
  value: string;
  label: string;
}

function destinationOptions(snapshot: WorkspaceSnapshot): DestinationOption[] {
  const boards = Object.values(snapshot.boards).sort((a, b) => a.y - b.y || a.x - b.x);
  const options: DestinationOption[] = [];
  const phases: DestinationOption[] = [];
  for (const board of boards) {
    if (board.layout !== "roadmap") options.push({ value: board.id, label: board.name });
    for (const phase of board.phases ?? []) {
      phases.push({ value: phase.id, label: t("ui.roadmap-v0", { v0: phase.name }) });
    }
  }
  return [...options, ...phases];
}

function WizardSelect({
  label,
  value,
  onChange,
  options,
  triggerRef,
  stepFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: DestinationOption[];
  triggerRef?: React.Ref<HTMLButtonElement>;
  stepFocus?: boolean;
}) {
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger
        ref={triggerRef}
        className={styles.selectTrigger}
        aria-label={label}
        data-step-focus={stepFocus ? "" : undefined}
      >
        <Select.Value />
        <Select.Icon>
          <Icon name="chevronDown" size={14} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className={styles.selectContent} position="popper" sideOffset={6}>
          <Select.Viewport>
            {options.map((opt) => (
              <Select.Item key={opt.value} value={opt.value} className={styles.selectItem}>
                <Select.ItemText>{opt.label}</Select.ItemText>
                <Select.ItemIndicator>
                  <Icon name="check" size={12} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

export function NewSessionWizard() {
  const request = useWorkspace((s) => s.newSessionRequest);
  const snapshot = useWorkspace((s) => s.snapshot);
  const closeNewSession = useWorkspace((s) => s.closeNewSession);
  const createSession = useWorkspace((s) => s.createSession);

  const [step, setStep] = useState(1);
  const [scope, setScope] = useState<string | null>(null);
  const [context, setContext] = useState<string[]>([]);
  const [title, setTitle] = useState(t("ui.sessao-nova-exploracao"));
  const [runtime, setRuntime] = useState("opencode:default");
  const [runtimeInfo, setRuntimeInfo] = useState<RuntimeInfo | null>(null);
  const [runtimeLoading, setRuntimeLoading] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [addValue, setAddValue] = useState("__add__");
  const titleRef = useRef<HTMLInputElement>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  const createRef = useRef<HTMLButtonElement>(null);
  const focusCreateRef = useRef(false);

  const requestId = request?.id ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the wizard only when a new request opens it
  useEffect(() => {
    if (!request) return;
    setStep(request.step);
    setScope(request.scope);
    setContext(request.contextIds);
    setTitle(request.suggestedTitle ?? t("ui.sessao-nova-exploracao"));
    setRuntime("opencode:default");
    setTitleError(false);
    setError(null);
    setSubmitting(false);
    setAddValue("__add__");
  }, [requestId]);

  async function loadRuntimes(focusCreate = false) {
    setRuntimeLoading(true);
    try {
      const info = await invoke<RuntimeInfo>("runtime_check");
      setRuntimeInfo(info);
      setRuntime((current) => {
        if (info.options.some((o) => o.id === current && o.available)) return current;
        return info.options.find((o) => o.available)?.id ?? info.options[0]?.id ?? current;
      });
      if (info.opencodeAvailable) setError(null);
    } catch (err) {
      setRuntimeInfo(null);
      setError(
        err instanceof Error ? err.message : t("ui.nao-foi-possivel-verificar-o-opencode-lo"),
      );
    } finally {
      if (focusCreate) focusCreateRef.current = true;
      setRuntimeLoading(false);
    }
  }

  useEffect(() => {
    if (runtimeLoading || !focusCreateRef.current) return;
    focusCreateRef.current = false;
    createRef.current?.focus();
  }, [runtimeLoading]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: recheck runtimes whenever a new wizard request opens
  useEffect(() => {
    if (!request) return;
    setRuntimeInfo(null);
    void loadRuntimes();
  }, [requestId]);

  useEffect(() => {
    if (!request) return;
    const timer = requestAnimationFrame(() => {
      if (step === 3) {
        titleRef.current?.focus();
        return;
      }
      const first = stepRef.current?.querySelector<HTMLElement>("[data-step-focus]");
      first?.focus();
    });
    return () => cancelAnimationFrame(timer);
  }, [step, request]);

  const dests = useMemo(() => (snapshot ? destinationOptions(snapshot) : []), [snapshot]);

  if (!request || !snapshot) return null;

  const items = context
    .map((id) => snapshot.nodes.find((n) => n.id === id))
    .filter((n): n is PolvNode => Boolean(n));
  const tokens = items.reduce((sum, node) => sum + (node.tokens || 0), 0);
  const candidates = scope
    ? snapshot.nodes.filter((n) => scopeOfNode(n) === scope && !context.includes(n.id))
    : [];

  const addOptions: DestinationOption[] = [
    { value: "__add__", label: t("ui.adicionar-node-ao-contexto") },
    ...candidates.map((n) => ({
      value: n.id,
      label: `${NODE_LABEL[n.type] ?? n.type} · ${n.title}`,
    })),
  ];

  function removeContext(id: string) {
    setContext((prev) => prev.filter((x) => x !== id));
    setError(null);
  }

  function addContextNode(id: string) {
    setAddValue("__add__");
    if (id === "__add__" || !scope) return;
    const chosen = snapshot?.nodes.find((n) => n.id === id);
    if (!chosen) return;
    const added: string[] = [];
    if (chosen.type === "context") {
      for (const refId of chosen.refs ?? []) {
        const ref = snapshot?.nodes.find((n) => n.id === refId);
        if (ref && scopeOfNode(ref) === scope && !context.includes(refId)) added.push(refId);
      }
    } else if (scopeOfNode(chosen) === scope) {
      added.push(chosen.id);
    }
    if (added.length) {
      setContext((prev) => [...new Set([...prev, ...added])]);
      setError(null);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (step < 3) {
      setError(null);
      setStep((s) => s + 1);
      return;
    }
    const clean = title.replace(/\s+/g, " ").trim();
    if (!clean) {
      setTitleError(true);
      return;
    }
    if (!scope) {
      setError(t("ui.crie-um-board-antes-de-abrir-uma-sessao"));
      return;
    }
    const runtimeOption = runtimeInfo?.options.find((o) => o.id === runtime);
    if (!runtimeOption?.available) {
      const label = runtimeOption?.agent ?? "OpenCode";
      setError(t("ui.o-runtime-v0-nao-foi-encontrado-neste-di", { v0: label }));
      return;
    }
    setTitleError(false);
    setSubmitting(true);
    setError(null);
    const isPhase = Object.values(snapshot?.boards ?? {}).some((b) =>
      (b.phases ?? []).some((p) => p.id === scope),
    );
    try {
      await createSession({
        board: isPhase ? "phase" : scope,
        phase: isPhase ? scope : null,
        title: clean,
        context,
        model: runtimeOption.modelId,
        modelProvider: runtimeOption.providerId,
        modelVariant: runtimeOption.variant,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ui.nao-foi-possivel-iniciar-a-sessao"));
      setSubmitting(false);
    }
  }

  const errors: FormErrorItem[] = titleError
    ? [
        {
          fieldId: "nsTitle",
          label: t("ui.nome-da-sessao"),
          message: t("ui.de-um-nome-a-sessao"),
        },
      ]
    : [];

  return (
    <Dialog.Root open onOpenChange={(next) => (!next ? closeNewSession() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className={styles.dialog}
          aria-labelledby="newSessionTitle"
          aria-describedby="newSessionDesc"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (step === 3) titleRef.current?.focus();
            else {
              const first = stepRef.current?.querySelector<HTMLElement>("[data-step-focus]");
              first?.focus();
            }
          }}
        >
          <div className={styles.head}>
            <div className={styles.headRow}>
              <span className={styles.headMark} aria-hidden="true">
                <Icon name="sparkle" size={17} />
              </span>
              <div>
                <Dialog.Title id="newSessionTitle" asChild>
                  <h2>{t("shell.newSession")}</h2>
                </Dialog.Title>
                <Dialog.Description id="newSessionDesc">
                  {t("ui.passo")} {step} {t("ui.de-3")} {STEP_NAMES[step - 1]}.{" "}
                  {STEP_INTROS[step - 1]}
                </Dialog.Description>
              </div>
            </div>
            <button
              type="button"
              className="iconBtn"
              aria-label={t("common.close")}
              onClick={closeNewSession}
            >
              <Icon name="close" size={17} />
            </button>
          </div>
          <div className={styles.body}>
            <div className={styles.steps} aria-hidden="true">
              {STEP_NAMES.map((name, index) => (
                <span
                  key={name}
                  className={`${styles.step} ${
                    index + 1 === step
                      ? styles.stepCurrent
                      : index + 1 < step
                        ? styles.stepDone
                        : ""
                  }`}
                >
                  <b>{index + 1}</b>
                  {name}
                </span>
              ))}
            </div>

            <form onSubmit={(e) => void submit(e)} noValidate>
              <div className={styles.stepPane} ref={stepRef}>
                {step === 1 ? (
                  <>
                    <div className={styles.field}>
                      <span>{t("ui.board-ou-fase-de-destino")}</span>
                      <WizardSelect
                        label={t("ui.board-ou-fase-de-destino")}
                        stepFocus
                        value={scope ?? ""}
                        onChange={(value) => {
                          setScope(value);
                          setContext((prev) =>
                            prev.filter((id) => {
                              const node = snapshot.nodes.find((n) => n.id === id);
                              return node && scopeOfNode(node) === value;
                            }),
                          );
                          setError(null);
                        }}
                        options={dests}
                      />
                    </div>
                    <p className={styles.hint}>
                      {t("ui.a-sessao-nasce-neste-board-no-centro-da-")}
                    </p>
                  </>
                ) : null}

                {step === 2 ? (
                  <>
                    <div className={styles.ctxHead}>
                      <span>
                        <strong>{items.length}</strong>{" "}
                        {items.length === 1 ? t("ui.fonte") : t("ui.fontes")} {t("ui.no-contexto")}{" "}
                        {tokens} {t("ui.tokens")}
                      </span>
                    </div>
                    {items.length ? (
                      <div className={styles.chips}>
                        {items.map((node) => (
                          <span className={styles.chip} key={node.id}>
                            <span className={styles.chipIcon} aria-hidden="true">
                              <Icon name={NODE_ICON[node.type]} size={13} />
                            </span>
                            <span className={styles.chipTxt}>
                              <strong>{node.title}</strong>
                              <small>
                                {NODE_LABEL[node.type]} · ≈ {node.tokens} {t("ui.tokens-v")}
                                {node.version}
                              </small>
                            </span>
                            <button
                              type="button"
                              className={styles.chipRemove}
                              data-step-focus={items[0]?.id === node.id ? "" : undefined}
                              aria-label={t("ui.remover-v0-do-contexto", { v0: node.title })}
                              onClick={() => removeContext(node.id)}
                            >
                              <Icon name="close" size={13} />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className={styles.emptyCtx}>
                        {t("ui.sem-contexto-por-enquanto-voce-pode-adic")}
                      </p>
                    )}
                    {candidates.length ? (
                      <div className={styles.field}>
                        <span>{t("ui.adicionar-contexto")}</span>
                        <WizardSelect
                          label={t("ui.adicionar-node-ao-contexto-picker")}
                          value={addValue}
                          onChange={(value) => {
                            setAddValue(value);
                            addContextNode(value);
                          }}
                          options={addOptions}
                        />
                      </div>
                    ) : (
                      <p className={styles.hint}>
                        {t("ui.nenhum-outro-node-neste-destino-ainda-cr")}
                      </p>
                    )}
                    <p className={styles.hint}>
                      {t("ui.o-agente-le-apenas-o-que-esta-aqui-ao-cr")}
                    </p>
                  </>
                ) : null}

                {step === 3 ? (
                  <>
                    <div className={styles.field}>
                      <span>{t("ui.agente-e-modelo")}</span>
                      {runtimeLoading ? (
                        <p className={styles.runtimeNote} role="status">
                          <span className={styles.spinner} aria-hidden="true" />{" "}
                          {t("ui.consultando-o-opencode-local")}
                        </p>
                      ) : runtimeInfo ? (
                        <>
                          <div
                            className={styles.runtimeList}
                            role="radiogroup"
                            aria-label={t("ui.agente-e-modelo")}
                          >
                            {runtimeInfo.options.map((option) => (
                              <label
                                key={option.id}
                                className={styles.runtimeCard}
                                data-disabled={!option.available}
                              >
                                <input
                                  type="radio"
                                  name="runtime"
                                  value={option.id}
                                  checked={runtime === option.id}
                                  disabled={!option.available}
                                  onChange={() => {
                                    setRuntime(option.id);
                                    setError(null);
                                  }}
                                />
                                <span>
                                  {option.agent} · {option.model}
                                </span>
                                <span className={styles.runtimeMeta}>
                                  {option.available ? t("ui.disponivel") : t("ui.nao-encontrado")}
                                </span>
                              </label>
                            ))}
                          </div>
                          {runtimeInfo.opencodeAvailable ? (
                            <p className={styles.runtimeNote} role="status">
                              <Icon name="check" size={14} /> {t("ui.opencode")}{" "}
                              {runtimeInfo.opencodeVersion ?? ""}{" "}
                              {t("ui.disponivel-neste-dispositivo")}
                            </p>
                          ) : (
                            <div className={styles.runtimeNote} role="status">
                              <Icon name="alert" size={14} />
                              <span>
                                {runtimeInfo.detail ??
                                  t("ui.opencode-nao-encontrado-neste-dispositiv")}
                              </span>
                              <button
                                type="button"
                                className="btn secondary sm"
                                onClick={() => void loadRuntimes(true)}
                              >
                                <Icon name="refresh" size={13} /> {t("ui.verificar-novamente")}
                              </button>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className={styles.runtimeNote} role="status">
                          <Icon name="alert" size={14} />
                          <span>{t("ui.opencode-nao-encontrado-neste-dispositiv")}</span>
                          <button
                            type="button"
                            className="btn secondary sm"
                            onClick={() => void loadRuntimes(true)}
                          >
                            <Icon name="refresh" size={13} /> {t("ui.verificar-novamente")}
                          </button>
                        </div>
                      )}
                    </div>
                    <FormErrorSummary id="newSessionErrorSummary" errors={errors} />
                    <label className={styles.field} htmlFor="nsTitle">
                      <span>{t("ui.nome-da-sessao")}</span>
                      <input
                        ref={titleRef}
                        id="nsTitle"
                        className={styles.input}
                        name="title"
                        type="text"
                        maxLength={120}
                        autoComplete="off"
                        value={title}
                        aria-invalid={titleError}
                        aria-describedby={titleError ? "nsTitleErr" : undefined}
                        onChange={(event) => {
                          setTitle(event.target.value);
                          if (titleError && event.target.value.trim()) setTitleError(false);
                        }}
                      />
                      {titleError ? (
                        <span className={styles.titleErr} id="nsTitleErr">
                          {t("ui.de-um-nome-a-sessao")}
                        </span>
                      ) : null}
                    </label>
                    <p className={styles.snapshot}>
                      <Icon name="shield" size={15} />
                      <span>
                        {t("ui.snapshot-inicial")} {items.length}{" "}
                        {items.length === 1 ? t("ui.fonte") : t("ui.fontes")} · ≈ {tokens}{" "}
                        {t("ui.tokens-fixados-nas-versoes-atuais-o-agen")}
                      </span>
                    </p>
                    {error ? (
                      <div className={styles.error} role="alert">
                        <Icon name="alert" size={15} />
                        <div className={styles.errorText}>
                          <strong>{t("ui.nao-foi-possivel-iniciar-a-sessao")}</strong>
                          <span>{error}</span>
                        </div>
                        <div className={styles.errorActions}>
                          <button
                            type="button"
                            className="btn secondary sm"
                            onClick={() => {
                              setError(null);
                              void loadRuntimes(true);
                            }}
                          >
                            <Icon name="refresh" size={13} /> {t("common.retry")}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>

              <div className={styles.actions}>
                {step > 1 ? (
                  <button
                    type="button"
                    className="btn secondary"
                    disabled={submitting}
                    onClick={() => {
                      setError(null);
                      setStep((s) => Math.max(1, s - 1));
                    }}
                  >
                    <Icon name="arrowLeft" size={14} /> {t("common.back")}
                  </button>
                ) : (
                  <button type="button" className="btn secondary" onClick={closeNewSession}>
                    {t("common.cancel")}
                  </button>
                )}
                <button
                  ref={createRef}
                  type="submit"
                  className="btn primary"
                  disabled={submitting || (step === 3 && runtimeLoading)}
                >
                  {step < 3 ? (
                    t("ui.continuar")
                  ) : (
                    <>
                      <Icon name="sparkle" size={14} />
                      {submitting ? "Criando…" : t("ui.criar-sessao")}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
