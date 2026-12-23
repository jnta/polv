import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AskCard } from "../../components/AskCard";
import { Icon } from "../../components/Icon";
import { TagsEditor } from "../../components/TagsEditor";
import { t } from "../../i18n/ptBR";
import { NODE_ICON, NODE_LABEL, type PolvNode } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import { KanbanContainer, ListContainer } from "../containers/Containers";
import styles from "./FocusDialog.module.css";

const NODE_WIDTH: Record<string, string> = {
  note: "min(38rem, 94vw)",
  document: "min(46rem, 94vw)",
  context: "min(36rem, 94vw)",
  session: "min(60rem, 95vw)",
  approval: "min(35rem, 94vw)",
  artifact: "min(56rem, 94vw)",
  kanban: "min(66rem, 96vw)",
  list: "min(66rem, 96vw)",
  factory: "min(36rem, 94vw)",
};

const DELETE_COPY: Record<string, { art: string; label: string; noun: string; desc: string }> = {
  note: {
    art: "a nota",
    label: "nota",
    noun: t("ui.nota-excluida"),
    desc: t("ui.a-nota-sai-do-board-e-as-relacoes-ligada"),
  },
  document: {
    art: "o documento",
    label: "documento",
    noun: t("ui.documento-excluido"),
    desc: t("ui.o-documento-sai-do-board-e-e-desvinculad"),
  },
  context: {
    art: "o contexto",
    label: "contexto",
    noun: t("ui.contexto-excluido"),
    desc: t("ui.o-contexto-sai-do-board-os-nodes-referen"),
  },
  session: {
    art: t("ui.a-sessao"),
    label: t("ui.sessao"),
    noun: t("ui.sessao-excluida"),
    desc: t("ui.a-sessao-sai-do-board-e-e-desvinculada-d"),
  },
  task: {
    art: "a task",
    label: "task",
    noun: t("ui.task-excluida"),
    desc: t("ui.a-task-sai-do-board-com-criterios-e-regi"),
  },
  approval: {
    art: t("ui.a-aprovacao"),
    label: t("ui.aprovacao.da5e65"),
    noun: t("ui.aprovacao-excluida"),
    desc: t("ui.a-aprovacao-sai-do-board-com-o-registro-"),
  },
  artifact: {
    art: "o artefato",
    label: "artefato",
    noun: t("ui.artefato-excluido"),
    desc: t("ui.o-artefato-sai-do-board-e-e-desvinculado"),
  },
  kanban: {
    art: t("ui.o-quadro-kanban"),
    label: t("ui.quadro-kanban"),
    noun: t("ui.kanban-excluido"),
    desc: t("ui.o-quadro-kanban-sai-do-board-os-nodes-re"),
  },
  list: {
    art: "a lista",
    label: "lista",
    noun: t("ui.lista-excluida"),
    desc: t("ui.a-lista-sai-do-board-os-nodes-referencia"),
  },
  factory: {
    art: t("nodeType.factory"),
    label: t("nodeType.factory"),
    noun: t("factory.nodeRemoved"),
    desc: t("factory.nodeRemovedDesc"),
  },
};

const DELETE_TYPE_LABEL: Record<string, string> = {
  note: "nota",
  document: "documento",
  context: "contexto",
  session: "sessão de agente",
  task: "task",
  approval: "aprovação",
  artifact: "artefato",
  kanban: "kanban",
  list: "lista",
  factory: t("nodeType.factory"),
};

function useAutosize(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: value triggers height recalculation
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const next = Math.min(el.scrollHeight, 180);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > 180 ? "auto" : "hidden";
  }, [value]);
  return ref;
}

function TagRow({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
      {tags.map((tag) => (
        <span className="tag" key={tag}>
          {tag}
        </span>
      ))}
    </div>
  );
}

function openTarget(id: string) {
  const s = useWorkspace.getState();
  const target = s.snapshot?.nodes.find((n) => n.id === id);
  if (!target) return;
  if (target.type === "task") s.setRoomTaskId(id);
  else s.openFocusFromRoom(id);
}

function NoteScreen({ node }: { node: PolvNode }) {
  const updateNode = useWorkspace((s) => s.updateNode);
  const showToast = useWorkspace((s) => s.showToast);
  const [title, setTitle] = useState(node.title);
  const [text, setText] = useState(node.text ?? "");
  const [titleError, setTitleError] = useState(false);
  const titleRef = useAutosize(title);

  useEffect(() => {
    setTitle(node.title);
    setText(node.text ?? "");
  }, [node.title, node.text]);

  async function commitTitle() {
    const clean = title.replace(/\s+/g, " ").trim();
    if (!clean) {
      setTitleError(true);
      titleRef.current?.focus();
      return;
    }
    setTitleError(false);
    if (clean === node.title) return;
    await updateNode(node.id, { title: clean }, true);
    showToast(t("ui.nota-atualizado-versao-v0", { v0: node.version + 1 }));
  }

  async function commitText() {
    if (text === (node.text ?? "")) return;
    await updateNode(node.id, { text }, true);
    showToast(t("ui.nota-atualizado-versao-v0", { v0: node.version + 1 }));
  }

  return (
    <div className={styles.noteScreen}>
      <h2 id="focusTitle" className="srOnly">
        {node.title}
      </h2>
      <label className="srOnly" htmlFor="noteTitle">
        {t("ui.titulo-da-nota")}
      </label>
      <div className={styles.titleField}>
        <textarea
          id="noteTitle"
          ref={titleRef}
          className={styles.titleInput}
          rows={1}
          maxLength={120}
          value={title}
          aria-invalid={titleError}
          aria-describedby="noteTitleCount noteTitleErr"
          onChange={(e) => {
            setTitle(e.target.value);
            setTitleError(false);
          }}
          onBlur={() => void commitTitle()}
          onKeyDown={(e) => {
            if (e.key === t("ui.enter")) {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
        {titleError ? (
          <span id="noteTitleErr" className={styles.titleErr} role="alert">
            {t("ui.o-titulo-nao-pode-ficar-vazio")}
          </span>
        ) : null}
        <span id="noteTitleCount" className={styles.titleCount}>
          {title.length}
          {t("ui.120-caracteres")}
        </span>
      </div>
      <label className="srOnly" htmlFor="noteText">
        {t("ui.texto-da-nota")}
      </label>
      <textarea
        id="noteText"
        className={styles.noteText}
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commitText()}
      />
      <div className={styles.noteMetaRow}>
        <TagsEditor
          tags={node.tags ?? []}
          onChange={async (next) => {
            await updateNode(node.id, { tags: next }, true);
            showToast(t("ui.nota-atualizado-versao-v0", { v0: node.version + 1 }));
          }}
        />
        <small className={styles.screenStat}>
          ≈ {node.tokens} {t("ui.tokens-versao")} {node.version} ·{" "}
          {node.source || t("canvas.newNote")}
        </small>
      </div>
    </div>
  );
}

function DocumentScreen({ node }: { node: PolvNode }) {
  return (
    <div className={styles.docScreen}>
      <h2 id="focusTitle" className={styles.docTitle}>
        {node.title}
      </h2>
      <div className={styles.docMeta}>
        <span>{node.meta || t("nodeType.document")}</span>
        <span>·</span>
        <span>
          ≈ {node.tokens} {t("ui.tokens")}
        </span>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable document region must be keyboard focusable */}
      <section className={styles.docBody} tabIndex={0} aria-label={t("ui.conteudo-do-documento")}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            h1: ({ children }) => <h4>{children}</h4>,
            h2: ({ children }) => <h4>{children}</h4>,
            h3: ({ children }) => <h4>{children}</h4>,
            p: ({ children }) => <p>{children}</p>,
          }}
        >
          {node.body || node.excerpt || ""}
        </ReactMarkdown>
      </section>
      <div className={styles.docScreenTags}>
        <TagRow tags={node.tags ?? []} />
      </div>
    </div>
  );
}

function ContextScreen({ node }: { node: PolvNode }) {
  const snapshot = useWorkspace((s) => s.snapshot);
  const updateNode = useWorkspace((s) => s.updateNode);
  const showToast = useWorkspace((s) => s.showToast);
  const refs = node.refs ?? [];
  const items = refs
    .map((id) => snapshot?.nodes.find((n) => n.id === id))
    .filter((n): n is PolvNode => Boolean(n));
  const tokens = items.reduce((sum, n) => sum + (n.tokens || 0), 0);

  async function removeRef(id: string, index: number) {
    const next = refs.filter((r) => r !== id);
    const title = snapshot?.nodes.find((n) => n.id === id)?.title ?? t("ui.node");
    await updateNode(node.id, { refs: next }, true);
    showToast(t("ui.v0-removido-do-contexto-o-node-permanece", { v0: title }), {
      actionLabel: t("ui.desfazer"),
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        const cur = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === node.id);
        if (!cur) return;
        const restored = [...(cur.refs ?? [])];
        if (!restored.includes(id)) {
          restored.splice(Math.min(index, restored.length), 0, id);
          await useWorkspace.getState().updateNode(node.id, { refs: restored }, true);
        }
        useWorkspace.getState().showToast(t("ui.acao-desfeita"));
      },
    });
  }

  return (
    <div className={styles.contextScreen}>
      <div className={styles.ctxHero}>
        <h2 id="focusTitle" className={styles.contextTitle}>
          {node.title}
        </h2>
        <div className={styles.ctxMetrics}>
          <span className={styles.ctxMetric}>
            <strong>{items.length}</strong> {items.length === 1 ? t("ui.fonte") : t("ui.fontes")}
          </span>
          <span className={styles.ctxMetric}>
            ≈ <strong>{tokens}</strong> {t("ui.tokens")}
          </span>
        </div>
      </div>
      <p className={styles.ctxHelp}>{t("context.help")}</p>
      <ul className={styles.ctxSourceStack} aria-label={t("ui.fontes")}>
        {items.length === 0 ? (
          <li className={styles.emptyList}>{t("ui.nenhuma-fonte-neste-contexto")}</li>
        ) : (
          items.map((item, index) => (
            <li className={styles.ctxSourceItem} key={item.id}>
              <span className={styles.ctxSourceIcon} aria-hidden="true">
                <Icon name={NODE_ICON[item.type]} size={16} />
              </span>
              <div className={styles.ctxSourceTxt}>
                <strong>{item.title}</strong>
                <small>
                  {NODE_LABEL[item.type]} · {item.tokens || 0} {t("ui.tokens")} · v{item.version}
                </small>
              </div>
              <button
                type="button"
                className={styles.ctxRemove}
                aria-label={t("ui.remover-v0-do-contexto", { v0: item.title })}
                title={t("ui.remover-do-contexto")}
                onClick={() => void removeRef(item.id, index)}
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))
        )}
      </ul>
      <TagRow tags={node.tags ?? []} />
      <p className={styles.ctxFoot}>
        <Icon name="context" size={13} />
        <span>{t("context.foot")}</span>
      </p>
    </div>
  );
}

function SessionScreen({ node }: { node: PolvNode }) {
  const snapshot = useWorkspace((s) => s.snapshot);
  const offline = useWorkspace((s) => s.offline);
  const showToast = useWorkspace((s) => s.showToast);
  const updateNode = useWorkspace((s) => s.updateNode);
  const sessionSend = useWorkspace((s) => s.sessionSend);
  const sessionQueueMessage = useWorkspace((s) => s.sessionQueueMessage);
  const sessionRetry = useWorkspace((s) => s.sessionRetry);
  const sessionCancel = useWorkspace((s) => s.sessionCancel);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [ctxOpen, setCtxOpen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the context panel when another session is focused
  useEffect(() => {
    setCtxOpen(false);
  }, [node.id]);
  const messages = node.messages ?? [];
  const pendingAsks = node.pendingAsks ?? [];
  const chatLogLabel = t("ui.historico-da-conversa");
  const contextIds = (node.context ?? []).filter(
    (id) => !(node.excludedContext ?? []).includes(id),
  );
  const items = contextIds
    .map((id) => snapshot?.nodes.find((n) => n.id === id))
    .filter((n): n is PolvNode => Boolean(n));
  const tokens = items.reduce((sum, n) => sum + (n.tokens || 0), 0);
  const dirty = node.snapshot ? items.filter((n) => node.snapshot?.[n.id] !== n.version) : [];

  async function removeContext(id: string) {
    const next = [...(node.excludedContext ?? []), id];
    await updateNode(node.id, { excludedContext: next }, true);
    showToast(t("ui.item-removido-do-contexto-da-sessao-o-no"), {
      actionLabel: t("ui.desfazer"),
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        await useWorkspace
          .getState()
          .updateNode(node.id, { excludedContext: (next ?? []).filter((x) => x !== id) }, true);
        useWorkspace.getState().showToast(t("ui.acao-desfeita"));
      },
    });
  }

  async function submitMessage(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy || node.typing) return;
    setBusy(true);
    try {
      if (offline || (typeof navigator !== "undefined" && navigator.onLine === false)) {
        await sessionQueueMessage(node.id, null, text);
        setDraft("");
        showToast(t("ui.voce-esta-offline-a-mensagem-ficou-salva"));
      } else {
        await sessionSend({ sessionId: node.id, text });
        const latest = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === node.id);
        if (latest?.error) {
          setDraft(text);
          showToast(t("ui.nao-foi-possivel-falar-com-o-agente-agor"));
        } else {
          setDraft("");
        }
      }
    } catch (err) {
      setDraft(text);
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-enviar-a-mensagem"));
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    try {
      await sessionRetry(node.id, null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-tentar-novamente"));
    }
  }

  async function cancel() {
    try {
      await sessionCancel(node.id);
      showToast(t("ui.resposta-cancelada-as-mensagens-ja-envia"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-cancelar-a-resposta"));
    }
  }

  async function sendUpdate() {
    try {
      await sessionSend({ sessionId: node.id, updateContext: true });
      const latest = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === node.id);
      if (latest?.error) {
        showToast(latest.error);
        return;
      }
      showToast(t("ui.contexto-atualizado-nova-sessao-do-agent"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("ui.nao-foi-possivel-atualizar-o-contexto"));
    }
  }

  const statusLabel = pendingAsks.length
    ? t("ui.aguardando-sua-resposta")
    : node.typing
      ? t("ui.opencode-esta-respondendo")
      : node.status === "failed" && node.error
        ? t("ui.falha-na-rodada")
        : node.status === "waiting"
          ? t("ui.aguardando-resposta")
          : t("ui.ao-vivo");

  return (
    <div className={`${styles.sessionFocus} ${ctxOpen ? styles.hasContext : ""}`}>
      <div className={styles.chatCol}>
        <div className={styles.sessionTop}>
          <div className={styles.sessionTopRow}>
            <div className={styles.sessionTitleRow}>
              <h2 id="focusTitle" className={styles.sessionTitle}>
                {node.title}
              </h2>
              <span className="polvBadge session">
                <span className="liveDot" aria-hidden="true" />
                {statusLabel}
              </span>
            </div>
            <button
              type="button"
              className={`${styles.sessionCtxToggle} ${ctxOpen ? styles.isOpen : ""}`}
              aria-expanded={ctxOpen}
              aria-controls="sessionContextPanel"
              onClick={() => setCtxOpen((open) => !open)}
            >
              <Icon name="context" size={13} />
              <span>
                {t("session.contextToggle", {
                  count: items.length,
                  sources: items.length === 1 ? t("ui.fonte") : t("ui.fontes"),
                })}
              </span>
              <small>{t("session.contextTokens", { tokens })}</small>
              <Icon name={ctxOpen ? "chevronDown" : "chevronUp"} size={13} />
            </button>
          </div>
        </div>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: conversation log must be keyboard scrollable */}
        <div className={styles.chatLog} role="log" aria-label={chatLogLabel} tabIndex={0}>
          {messages.map((m) => (
            <div
              className={`${styles.msgRow} ${m.role === "user" ? styles.user : ""}`}
              key={`${m.role}-${m.text}`}
            >
              <span
                className={`${styles.avatarMini} ${m.role === "user" ? "" : styles.agent}`}
                aria-hidden="true"
              >
                {m.role === "user" ? "V" : "P"}
              </span>
              <div>
                <div className={styles.msgMeta}>
                  {m.role === "user" ? t("ui.voce") : node.agent || t("ui.agente")}
                </div>
                <div className={styles.msgBubble}>{m.text}</div>
              </div>
            </div>
          ))}
          {node.contextNotice ? (
            <div className={styles.agentNotice} role="status">
              <Icon name="context" size={14} />
              <span>{node.contextNotice}</span>
            </div>
          ) : null}
          {pendingAsks.map((ask) => (
            <AskCard key={ask.id} sessionId={node.id} ask={ask} />
          ))}
          {node.typing ? (
            <>
              <div className={styles.agentRun} role="status">
                <span className={styles.runDots} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span>{t("ui.opencode-esta-respondendo")}</span>
                <button type="button" className="btn secondary sm" onClick={() => void cancel()}>
                  <Icon name="close" size={13} /> {t("common.cancel")}
                </button>
              </div>
              {node.streamText ? (
                <div className={styles.msgRow}>
                  <span className={`${styles.avatarMini} ${styles.agent}`} aria-hidden="true">
                    P
                  </span>
                  <div>
                    <div className={styles.msgMeta}>{node.agent || t("ui.agente")}</div>
                    <div className={styles.msgBubble} aria-hidden="true">
                      {node.streamText}
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
          {node.error ? (
            <div className={styles.agentError} role="alert">
              <Icon name="alert" size={15} />
              <div className={styles.agentErrorText}>
                <strong>{t("ui.nao-foi-possivel-concluir-a-resposta")}</strong>
                <span>{node.error}</span>
              </div>
              <button type="button" className="btn secondary sm" onClick={() => void retry()}>
                <Icon name="refresh" size={13} /> {t("common.retry")}
              </button>
            </div>
          ) : null}
          {!node.typing && !node.error && node.cancelled ? (
            <div className={styles.agentNotice} role="status">
              <Icon name="close" size={14} />
              <span>{t("ui.resposta-cancelada")}</span>
              <button type="button" className="btn ghost sm" onClick={() => void retry()}>
                <Icon name="refresh" size={13} /> {t("common.retry")}
              </button>
            </div>
          ) : null}
        </div>
        <div className={styles.chatComposer}>
          <form className={styles.composerForm} onSubmit={(e) => void submitMessage(e)}>
            <textarea
              aria-label={t("ui.mensagem-para-a-sessao")}
              placeholder={
                node.typing
                  ? t("ui.respondendo-cancele-para-enviar-outra-me")
                  : t("ui.pergunte-ou-peca-uma-mudanca")
              }
              rows={2}
              value={draft}
              disabled={node.typing}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="submit"
              aria-label={t("ui.enviar-mensagem")}
              disabled={busy || node.typing}
            >
              <Icon name="send" size={15} />
            </button>
          </form>
        </div>
      </div>
      {ctxOpen ? (
        <aside
          className={styles.contextSide}
          id="sessionContextPanel"
          aria-label={t("ui.contexto-da-sessao")}
        >
          <div className={styles.contextSideHead}>
            <h3>
              <Icon name="context" size={14} /> {t("ui.contexto-da-sessao")}
            </h3>
            <span className={styles.screenStat}>
              <strong>
                {items.length} {items.length === 1 ? t("ui.fonte") : t("ui.fontes")}
              </strong>{" "}
              · ≈ {tokens} {t("ui.tokens")}
            </span>
          </div>
          <p className={styles.sideHelp}>{t("ui.o-agente-le-apenas-o-que-esta-aqui-o-sna")}</p>
          <div className={styles.refList}>
            {items.length === 0 ? (
              <div className={styles.emptyList}>{t("ui.nenhuma-fonte-neste-contexto")}</div>
            ) : (
              items.map((item) => (
                <div className={styles.ctxTrayItem} key={item.id}>
                  <span className={styles.ctxDot} aria-hidden="true" />
                  <div className={styles.ctxTxt}>
                    <strong>{item.title}</strong>
                    <small>
                      {NODE_LABEL[item.type].toLowerCase()} · ≈ {item.tokens || 0} {t("ui.tokens")}
                    </small>
                  </div>
                  <button
                    type="button"
                    className={styles.ctxRemoveBtn}
                    aria-label={t("ui.remover-v0-do-contexto", { v0: item.title })}
                    title={t("ui.remover-do-contexto")}
                    onClick={() => void removeContext(item.id)}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
          <div className={styles.snapshotBox}>
            <strong>
              <Icon name="shield" size={13} />
              {node.snapshot
                ? t("ui.snapshot-ativo-v0-tokens", { v0: tokens })
                : t("ui.snapshot-ainda-nao-enviado")}
            </strong>
            <span>
              {node.snapshot
                ? t("ui.versoes-fixadas-no-ultimo-envio-v0-v1", {
                    v0: Object.keys(node.snapshot).length,
                    v1: Object.keys(node.snapshot).length === 1 ? "item" : "itens",
                  })
                : t("ui.o-proximo-envio-fixa-as-versoes-atuais-d")}
            </span>
          </div>
          {dirty.length ? (
            <div className={styles.dirtyBox}>
              <strong>
                {dirty.length === 1
                  ? t("ui.1-fonte-mudou")
                  : t("ui.v0-fontes-mudaram", { v0: dirty.length })}{" "}
                {t("ui.desde-o-ultimo-envio")}
              </strong>
              <span>{dirty.map((d) => d.title).join(", ")}</span>
              <button type="button" className="btn sm" onClick={() => void sendUpdate()}>
                <Icon name="refresh" size={13} /> {t("ui.enviar-atualizacao-ao-agente")}
              </button>
            </div>
          ) : null}
        </aside>
      ) : null}
    </div>
  );
}

function ApprovalScreen({ node }: { node: PolvNode }) {
  const updateNode = useWorkspace((s) => s.updateNode);
  const showToast = useWorkspace((s) => s.showToast);
  const state = node.state ?? "pending";
  const kind = state === "approved" ? "approved" : state === "rejected" ? "rejected" : "review";
  const kicker =
    state === "approved"
      ? t("ui.aprovada")
      : state === "rejected"
        ? t("ui.recusada")
        : t("ui.aguardando-decisao");

  async function decide(next: "approved" | "rejected") {
    await updateNode(node.id, { state: next, needs: false }, true);
    showToast(
      next === "approved" ? t("ui.aprovacao-registrada") : t("ui.ajustes-solicitados-a-sessao"),
    );
  }

  return (
    <div className={styles.approvalScreen}>
      <div className={`${styles.screenKicker} ${styles[kind]}`}>
        <Icon
          name={state === "approved" ? "check" : state === "rejected" ? "close" : "eye"}
          size={14}
        />
        {kicker}
      </div>
      <h2 id="focusTitle" className={`${styles.screenTitle} ${styles.approvalTitle}`}>
        {node.title}
      </h2>
      <p className={styles.approvalDesc}>{node.desc}</p>
      <div className={styles.screenMetaLine}>
        <span>
          {t("ui.solicitado-por")} {node.requester || "—"}
        </span>
        <span>·</span>
        <span>
          ≈ {node.tokens} {t("ui.tokens")}
        </span>
      </div>
      {state === "pending" ? (
        <div className={styles.approvalActions}>
          <button type="button" className="btn secondary" onClick={() => void decide("rejected")}>
            <Icon name="close" size={15} /> {t("ui.pedir-ajustes")}
          </button>
          <button type="button" className="btn primary" onClick={() => void decide("approved")}>
            <Icon name="check" size={15} /> {t("ui.aprovar")}
          </button>
        </div>
      ) : (
        <div className={styles.snapshotBox}>
          <strong>
            {state === "approved"
              ? t("ui.aprovada-decisao-registrada")
              : t("ui.ajustes-solicitados-decisao-registrada")}
          </strong>
          <span>
            {state === "approved"
              ? t("ui.a-decisao-de-aprovacao-foi-registrada-e-")
              : t("ui.o-pedido-voltou-para-a-sessao-solicitant")}
          </span>
        </div>
      )}
      <p className={styles.screenNote}>{t("ui.a-aprovacao-registra-uma-decisao-humana-")}</p>
    </div>
  );
}

function ArtifactScreen({ node }: { node: PolvNode }) {
  const snapshot = useWorkspace((s) => s.snapshot);
  const linkedId = snapshot?.edges.find((e) => e.type === "evaluates" && e.to === node.id)?.from;
  const linked = linkedId
    ? snapshot?.nodes.find((n) => n.id === linkedId && n.type === "approval")
    : null;
  return (
    <div className={styles.artifactFocus}>
      <div className={styles.artifactBig}>
        <div className={styles.artifactMock} aria-hidden="true">
          <div className={styles.artifactBar} style={{ width: "60%" }} />
          <div className={styles.artifactBar} style={{ width: "46%" }} />
          <div className={styles.artifactMockTitle}>
            <span className={styles.artifactMockDot} />
            {t("ui.resumo-do-pedido")}
          </div>
          <div className={styles.artifactMockRow}>
            <span>{t("ui.frete")}</span>
            <strong>{t("ui.calculado-pelo-cep")}</strong>
          </div>
          <div className={styles.artifactMockRow}>
            <span>{t("ui.total")}</span>
            <strong>{t("ui.visivel-antes-de-pagar")}</strong>
          </div>
        </div>
      </div>
      <div className={styles.artifactSide}>
        <h2 id="focusTitle" className={styles.screenTitle}>
          {node.title}
        </h2>
        <dl className={styles.artifactFacts}>
          <div>
            <dt>{t("ui.arquivo")}</dt>
            <dd>{node.meta || t("nodeType.artifact")}</dd>
          </div>
          <div>
            <dt>{t("nodeType.context")}</dt>
            <dd>{t("ui.produzido-na-task-resumo-do-pedido-com-f")}</dd>
          </div>
          <div className={styles.artifactTagsRow}>
            <dt>{t("tags.label")}</dt>
            <dd>
              <TagRow tags={node.tags ?? []} />
            </dd>
          </div>
        </dl>
        {linked ? (
          <button
            type="button"
            className={`btn primary ${styles.artifactLinkBtn}`}
            onClick={() => openTarget(linked.id)}
          >
            <Icon name="shield" size={15} /> {t("ui.abrir-aprovacao-vinculada")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ContainerScreen({ node, kind }: { node: PolvNode; kind: "kanban" | "list" }) {
  const snapshot = useWorkspace((s) => s.snapshot);
  const updateNode = useWorkspace((s) => s.updateNode);
  const showToast = useWorkspace((s) => s.showToast);
  const [title, setTitle] = useState(node.title);
  const [error, setError] = useState(false);
  const ref = useAutosize(title);
  const lookup = useMemo(() => {
    const map: Record<string, PolvNode> = {};
    for (const n of snapshot?.nodes ?? []) map[n.id] = n;
    return map;
  }, [snapshot?.nodes]);

  useEffect(() => {
    setTitle(node.title);
  }, [node.title]);

  async function commitTitle() {
    const clean = title.trim();
    if (!clean) {
      setError(true);
      ref.current?.focus();
      return;
    }
    setError(false);
    if (clean === node.title) return;
    await updateNode(node.id, { title: clean }, true);
    showToast(
      t("ui.v0-atualizado-versao-v1", {
        v0: kind === "kanban" ? "Quadro" : "Lista",
        v1: node.version + 1,
      }),
    );
  }

  return (
    <div className={styles.containerFocus}>
      <h2 id="focusTitle" className="srOnly">
        {node.title}
      </h2>
      <div className={styles.containerHead}>
        <div className={styles.titleField} style={{ flex: 1 }}>
          <label className="srOnly" htmlFor="containerTitle">
            {kind === "kanban" ? t("ui.titulo-do-quadro") : t("ui.titulo-da-lista")}
          </label>
          <textarea
            id="containerTitle"
            ref={ref}
            className={styles.inlineTitleInput}
            rows={1}
            maxLength={120}
            value={title}
            aria-invalid={error}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(false);
            }}
            onBlur={() => void commitTitle()}
            onKeyDown={(e) => {
              if (e.key === t("ui.enter")) {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
          />
          {error ? (
            <span className={styles.titleErr} role="alert">
              {t("ui.o-titulo-nao-pode-ficar-vazio")}
            </span>
          ) : (
            <span className={styles.titleCount}>
              {title.length}
              {t("ui.120-caracteres")}
            </span>
          )}
        </div>
      </div>
      {kind === "kanban" ? (
        <KanbanContainer node={node} lookup={lookup} onOpenNode={openTarget} />
      ) : (
        <ListContainer node={node} lookup={lookup} onOpenNode={openTarget} />
      )}
    </div>
  );
}

export function FocusDialog() {
  const snapshot = useWorkspace((s) => s.snapshot);
  const focusId = useWorkspace((s) => s.focusId);
  const setFocusId = useWorkspace((s) => s.setFocusId);
  const deleteNode = useWorkspace((s) => s.deleteNode);
  const roomReturnTaskId = useWorkspace((s) => s.roomReturnTaskId);
  const backToRoom = useWorkspace((s) => s.backToRoom);
  const setRoomReturnTaskId = useWorkspace((s) => s.setRoomReturnTaskId);
  const openConfirm = useWorkspace((s) => s.openConfirm);
  const showToast = useWorkspace((s) => s.showToast);
  const contentRef = useRef<HTMLDivElement>(null);
  const node = focusId ? snapshot?.nodes.find((n) => n.id === focusId) : null;

  function restoreFocus(id: string) {
    requestAnimationFrame(() => {
      const target =
        document.querySelector<HTMLElement>(
          t("ui.polvnode-data-node-id-v0-polvexpandbtn", { v0: id }),
        ) ??
        document.getElementById("stage") ??
        document.querySelector<HTMLElement>("[data-memory-heading]");
      target?.focus();
    });
  }

  function closeDialog() {
    const id = node?.id;
    const returnToRoom = roomReturnTaskId;
    setFocusId(null);
    setRoomReturnTaskId(null);
    if (returnToRoom) {
      requestAnimationFrame(() => {
        const target =
          document.querySelector<HTMLElement>(
            t("ui.polvnode-data-node-id-v0-polvexpandbtn", { v0: returnToRoom }),
          ) ?? document.getElementById("stage");
        target?.focus();
      });
    } else if (id) {
      restoreFocus(id);
    }
  }

  if (!node || node.type === "task") return null;
  const width = NODE_WIDTH[node.type] ?? "min(36rem, 94vw)";
  const boardLabel = snapshot?.nodes ? "" : "";
  void boardLabel;
  const boardName =
    node.board === "phase"
      ? snapshot?.boards
        ? (Object.values(snapshot.boards)
            .flatMap((b) => b.phases ?? [])
            .find((p) => p.id === node.phase)?.name ?? t("ui.fase"))
        : t("ui.fase")
      : (snapshot?.boards?.[node.board]?.name ?? t("ui.board.8fc123"));

  function requestDelete() {
    if (!node) return;
    const copy = DELETE_COPY[node.type] ?? DELETE_COPY.note;
    openConfirm({
      title: t("ui.excluir-v0-v1", { v0: copy.art, v1: node.title }),
      desc: copy.desc,
      detail: t("settings.reset.irreversible"),
      cancelLabel: t("ui.manter-v0", { v0: copy.label }),
      confirmLabel: t("ui.excluir-v0", { v0: copy.label }),
      onConfirm: async () => {
        await deleteNode(node.id);
        setFocusId(null);
        showToast(copy.noun);
        requestAnimationFrame(() => document.getElementById("stage")?.focus());
      },
    });
  }

  const typeLabel = t(t("ui.nodetype-v0", { v0: node.type }) as Parameters<typeof t>[0]);

  return (
    <Dialog.Root open onOpenChange={(open) => (!open ? closeDialog() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          ref={contentRef}
          className={`${styles.dialog} ${node.type === "note" ? styles.dialog_note : ""}`}
          style={{ width }}
          data-focus-type={node.type}
          tabIndex={-1}
          aria-labelledby="focusTitle"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            contentRef.current?.focus({ preventScroll: true });
          }}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className={styles.header}>
            <div className={styles.headerMeta}>
              <Icon name={NODE_ICON[node.type]} size={14} />
              <span>{typeLabel}</span>
              <span>·</span>
              <span>{boardName}</span>
            </div>
            <div className={styles.headerActions}>
              {roomReturnTaskId ? (
                <button type="button" className="btn ghost sm" onClick={backToRoom}>
                  <Icon name="arrowLeft" size={13} /> {t("ui.voltar-a-sala")}
                </button>
              ) : null}
              <button
                type="button"
                className={`iconBtn ${styles.focusDeleteBtn}`}
                aria-label={t("focus.delete", {
                  v0: DELETE_TYPE_LABEL[node.type] ?? node.type,
                  v1: node.title,
                })}
                title={t("focus.delete", {
                  v0: DELETE_TYPE_LABEL[node.type] ?? node.type,
                  v1: node.title,
                })}
                onClick={requestDelete}
              >
                <Icon name="trash" size={15} />
              </button>
              <button
                type="button"
                className={`iconBtn ${styles.closeBtn}`}
                aria-label={t("common.close")}
                title={t("common.close")}
                onClick={closeDialog}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          </div>
          <div className={styles.body}>
            {node.type === "note" ? <NoteScreen node={node} /> : null}
            {node.type === "document" ? <DocumentScreen node={node} /> : null}
            {node.type === "context" ? <ContextScreen node={node} /> : null}
            {node.type === "session" ? <SessionScreen node={node} /> : null}
            {node.type === "approval" ? <ApprovalScreen node={node} /> : null}
            {node.type === "artifact" ? <ArtifactScreen node={node} /> : null}
            {node.type === "kanban" ? <ContainerScreen node={node} kind="kanban" /> : null}
            {node.type === "list" ? <ContainerScreen node={node} kind="list" /> : null}
            {node.type === "factory" ? (
              <div className={styles.noteField}>
                <p>{node.factoryId ? t("factory.nodeOpen") : t("factory.notLinked")}</p>
              </div>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
