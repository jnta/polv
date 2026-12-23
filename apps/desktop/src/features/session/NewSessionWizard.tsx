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
import { groupRuntimeProviders } from "./runtimeProviders";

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
  focusKey,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: DestinationOption[];
  triggerRef?: React.Ref<HTMLButtonElement>;
  focusKey?: string;
}) {
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger
        ref={triggerRef}
        className={styles.selectTrigger}
        aria-label={label}
        data-focus-key={focusKey}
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

  const [scope, setScope] = useState<string | null>(null);
  const [context, setContext] = useState<string[]>([]);
  const [title, setTitle] = useState(t("ui.sessao-nova-exploracao"));
  const [provider, setProvider] = useState("opencode");
  const [runtimeInfo, setRuntimeInfo] = useState<RuntimeInfo | null>(null);
  const [runtimeLoading, setRuntimeLoading] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [addValue, setAddValue] = useState("__add__");
  const titleRef = useRef<HTMLInputElement>(null);
  const scopeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const createRef = useRef<HTMLButtonElement>(null);
  const focusCreateRef = useRef(false);
  const focusedRequestRef = useRef(0);

  const requestId = request?.id ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the dialog only when a new request opens it
  useEffect(() => {
    if (!request) return;
    setScope(request.scope);
    setContext(request.contextIds);
    setTitle(request.suggestedTitle ?? t("ui.sessao-nova-exploracao"));
    setProvider("opencode");
    setTitleError(false);
    setError(null);
    setSubmitting(false);
    setAddValue("__add__");
    setAdvancedOpen(request.step === 3);
  }, [requestId]);

  async function loadRuntimes(focusCreate = false) {
    setRuntimeLoading(true);
    try {
      const info = await invoke<RuntimeInfo>("runtime_check");
      setRuntimeInfo(info);
      const next = groupRuntimeProviders(info.options);
      setProvider((current) => {
        if (next.some((p) => p.id === current && p.available)) return current;
        return next.find((p) => p.available)?.id ?? next[0]?.id ?? current;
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
    if (!request || focusedRequestRef.current === requestId) return;
    const step = request.step;
    if (step === 3 && !advancedOpen) return;
    const timer = requestAnimationFrame(() => {
      focusedRequestRef.current = requestId;
      if (step === 3) {
        titleRef.current?.focus();
        return;
      }
      if (step === 2) {
        const first = bodyRef.current?.querySelector<HTMLElement>("[data-focus-key='context']");
        if (first) {
          first.focus();
          return;
        }
      }
      scopeRef.current?.focus();
    });
    return () => cancelAnimationFrame(timer);
  }, [requestId, request, advancedOpen]);

  const dests = useMemo(() => (snapshot ? destinationOptions(snapshot) : []), [snapshot]);
  const providers = useMemo(() => groupRuntimeProviders(runtimeInfo?.options ?? []), [runtimeInfo]);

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
    const clean = title.replace(/\s+/g, " ").trim();
    if (!clean) {
      setTitleError(true);
      setAdvancedOpen(true);
      window.setTimeout(() => titleRef.current?.focus(), 0);
      return;
    }
    if (!scope) {
      setError(t("ui.crie-um-board-antes-de-abrir-uma-sessao"));
      return;
    }
    const selected = providers.find((p) => p.id === provider);
    if (!selected?.available) {
      const label = selected?.agent ?? "OpenCode";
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
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ui.nao-foi-possivel-iniciar-a-sessao"));
      setSubmitting(false);
    }
  }

  const selectedProvider = providers.find((item) => item.id === provider);
  const runtimeSummary = runtimeLoading
    ? t("session.runtimeChecking")
    : selectedProvider
      ? selectedProvider.available
        ? selectedProvider.agent
        : `${selectedProvider.agent} · ${t("ui.nao-encontrado")}`
      : t("session.runtimeUnavailableSummary");

  const errors: FormErrorItem[] = titleError
    ? [
        {
          fieldId: "nsTitle",
          label: t("ui.nome-da-sessao"),
          message: t("session.nameError"),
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
            if (request.step === 3) {
              setAdvancedOpen(true);
            } else if (request.step === 2) {
              const first = bodyRef.current?.querySelector<HTMLElement>(
                "[data-focus-key='context']",
              );
              (first ?? scopeRef.current)?.focus();
            } else {
              scopeRef.current?.focus();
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
                  {t("session.dialogDesc")}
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

          <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
            <div className={styles.body} ref={bodyRef}>
              <section className={styles.section} aria-labelledby="nsDestination">
                <h3 id="nsDestination" className={styles.sectionTitle}>
                  {t("ui.destino")}
                </h3>
                <WizardSelect
                  label={t("ui.board-ou-fase-de-destino")}
                  triggerRef={scopeRef}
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
              </section>

              <section className={styles.section} aria-labelledby="nsContext">
                <div className={styles.sectionHeadRow}>
                  <h3 id="nsContext" className={styles.sectionTitle}>
                    {t("nodeType.context")}{" "}
                    <span className={styles.sectionMeta}>
                      {items.length} {items.length === 1 ? t("ui.fonte") : t("ui.fontes")} · ≈{" "}
                      {tokens} {t("ui.tokens")}
                    </span>
                  </h3>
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
                          data-focus-key={
                            request.step === 2 && items[0]?.id === node.id ? "context" : undefined
                          }
                          aria-label={t("ui.remover-v0-do-contexto", { v0: node.title })}
                          onClick={() => removeContext(node.id)}
                        >
                          <Icon name="close" size={13} />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className={styles.emptyCtx}>{t("session.contextEmpty")}</p>
                )}
                <div className={styles.inlineField}>
                  <span className={styles.inlineLabel}>{t("ui.adicionar-contexto")}</span>
                  {candidates.length ? (
                    <WizardSelect
                      label={t("ui.adicionar-node-ao-contexto-picker")}
                      focusKey={!items.length ? "context" : undefined}
                      value={addValue}
                      onChange={(value) => {
                        setAddValue(value);
                        addContextNode(value);
                      }}
                      options={addOptions}
                    />
                  ) : (
                    <p className={styles.hint}>
                      {t("ui.nenhum-outro-node-neste-destino-ainda-cr")}
                    </p>
                  )}
                </div>
              </section>

              <div className={styles.advanced} data-open={advancedOpen}>
                <button
                  type="button"
                  className={styles.advancedSummary}
                  aria-expanded={advancedOpen}
                  aria-controls="nsAdvanced"
                  onClick={() => setAdvancedOpen((open) => !open)}
                >
                  <span className={styles.advancedLabel}>{t("session.advancedSummary")}</span>
                  <span className={styles.advancedMeta}>{runtimeSummary}</span>
                  <span className={styles.advancedIcon} aria-hidden="true">
                    +
                  </span>
                </button>
                {advancedOpen ? (
                  <div id="nsAdvanced" className={styles.advancedBody}>
                    <section className={styles.advancedSection} aria-labelledby="nsAgent">
                      <h3 id="nsAgent" className={styles.advancedTitle}>
                        {t("session.agentSection")}
                      </h3>
                      {runtimeLoading ? (
                        <p className={styles.runtimeNote} role="status">
                          <span className={styles.spinner} aria-hidden="true" />{" "}
                          {t("session.runtimeChecking")}
                        </p>
                      ) : runtimeInfo ? (
                        <>
                          <div
                            className={styles.runtimeList}
                            role="radiogroup"
                            aria-label={t("session.agentSection")}
                          >
                            {providers.map((item) => (
                              <label
                                key={item.id}
                                className={styles.runtimeCard}
                                data-disabled={!item.available}
                              >
                                <input
                                  type="radio"
                                  name="provider"
                                  value={item.id}
                                  checked={provider === item.id}
                                  disabled={!item.available}
                                  onChange={() => {
                                    setProvider(item.id);
                                    setError(null);
                                  }}
                                />
                                <span className={styles.runtimeName}>{item.agent}</span>
                                <span
                                  className={
                                    item.available ? styles.runtimeOk : styles.runtimeMissing
                                  }
                                >
                                  {item.available ? t("ui.disponivel") : t("ui.nao-encontrado")}
                                </span>
                              </label>
                            ))}
                          </div>
                          {runtimeInfo.opencodeAvailable ? (
                            <p className={styles.runtimeNoteOk} role="status">
                              <Icon name="check" size={14} />{" "}
                              {t("session.runtimeFound", { v: runtimeInfo.opencodeVersion ?? "" })}
                            </p>
                          ) : (
                            <div className={styles.runtimeNoteWarn} role="status">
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
                        <div className={styles.runtimeNoteWarn} role="status">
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
                    </section>

                    <section className={styles.advancedSection} aria-labelledby="nsName">
                      <h3 id="nsName" className={styles.advancedTitle}>
                        {t("session.nameSection")}
                      </h3>
                      <FormErrorSummary id="newSessionErrorSummary" errors={errors} />
                      <input
                        ref={titleRef}
                        id="nsTitle"
                        className={`input ${styles.input}`}
                        name="title"
                        type="text"
                        maxLength={120}
                        autoComplete="off"
                        required
                        aria-label={t("ui.nome-da-sessao")}
                        aria-invalid={titleError}
                        aria-describedby={titleError ? "nsTitleErr" : undefined}
                        value={title}
                        onChange={(event) => {
                          setTitle(event.target.value);
                          if (titleError && event.target.value.trim()) setTitleError(false);
                        }}
                      />
                      {titleError ? (
                        <span className={styles.titleErr} id="nsTitleErr" role="alert">
                          {t("session.nameError")}
                        </span>
                      ) : null}
                      <p className={styles.snapshot}>
                        <Icon name="shield" size={15} />
                        <span>
                          {t("session.snapshotNote", {
                            count: items.length,
                            sources:
                              items.length === 1 ? t("session.sourceOne") : t("session.sourceMany"),
                            tokens,
                          })}
                        </span>
                      </p>
                    </section>
                  </div>
                ) : null}
              </div>
            </div>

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

            <div className={styles.v33Actions}>
              <button type="button" className="btn ghost" onClick={closeNewSession}>
                {t("common.cancel")}
              </button>
              <button
                ref={createRef}
                type="submit"
                className={`btn primary ${styles.createBtn}`}
                disabled={submitting || runtimeLoading}
              >
                {submitting ? (
                  t("ui.criando")
                ) : (
                  <>
                    <Icon name="sparkle" size={14} />
                    {t("ui.criar-sessao")}
                  </>
                )}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
