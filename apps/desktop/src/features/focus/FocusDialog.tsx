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
  note: "min(36rem, 94vw)",
  document: "min(46rem, 94vw)",
  context: "min(36rem, 94vw)",
  session: "min(60rem, 94vw)",
  approval: "min(34rem, 94vw)",
  artifact: "min(50rem, 94vw)",
  kanban: "min(64rem, 96vw)",
  list: "min(60rem, 96vw)",
};

const DELETE_COPY: Record<string, { art: string; label: string; noun: string; desc: string }> = {
  note: {
    art: "a nota",
    label: "nota",
    noun: "Nota excluída.",
    desc: "A nota sai do board e as relações ligadas a ela são removidas. Os demais nodes permanecem.",
  },
  document: {
    art: "o documento",
    label: "documento",
    noun: "Documento excluído.",
    desc: "O documento sai do board e é desvinculado das tasks. O arquivo original não é apagado do dispositivo.",
  },
  context: {
    art: "o contexto",
    label: "contexto",
    noun: "Contexto excluído.",
    desc: "O contexto sai do board; os nodes referenciados por ele permanecem no board.",
  },
  session: {
    art: "a sessão",
    label: "sessão",
    noun: "Sessão excluída.",
    desc: "A sessão sai do board e é desvinculada das tasks. O contexto referenciado permanece no board.",
  },
  task: {
    art: "a task",
    label: "task",
    noun: "Task excluída.",
    desc: "A task sai do board com critérios e registro de aceite. Documentos, conversas e artefatos vinculados permanecem no board.",
  },
  approval: {
    art: "a aprovação",
    label: "aprovação",
    noun: "Aprovação excluída.",
    desc: "A aprovação sai do board com o registro de decisão. O node avaliado permanece no board.",
  },
  artifact: {
    art: "o artefato",
    label: "artefato",
    noun: "Artefato excluído.",
    desc: "O artefato sai do board e é desvinculado da task. O arquivo original não é apagado do dispositivo.",
  },
  kanban: {
    art: "o quadro Kanban",
    label: "quadro Kanban",
    noun: "Kanban excluído.",
    desc: "O quadro Kanban sai do board. Os nodes referenciados continuam no board.",
  },
  list: {
    art: "a lista",
    label: "lista",
    noun: "Lista excluída.",
    desc: "A lista sai do board. Os nodes referenciados continuam no board.",
  },
};

function useAutosize(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: value triggers height recalculation
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const next = Math.min(el.scrollHeight, 320);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > 320 ? "auto" : "hidden";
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
  else s.setFocusId(id);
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
    showToast(`Nota atualizado · versão ${node.version + 1}.`);
  }

  async function commitText() {
    if (text === (node.text ?? "")) return;
    await updateNode(node.id, { text }, true);
    showToast(`Nota atualizado · versão ${node.version + 1}.`);
  }

  return (
    <div className={styles.noteScreen}>
      <h2 id="focusTitle" className="srOnly">
        {node.title}
      </h2>
      <label className="srOnly" htmlFor="noteTitle">
        Título da nota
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
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
        {titleError ? (
          <span id="noteTitleErr" className={styles.titleErr} role="alert">
            O título não pode ficar vazio.
          </span>
        ) : null}
        <span id="noteTitleCount" className={styles.titleCount}>
          {title.length}/120 caracteres
        </span>
      </div>
      <label className="srOnly" htmlFor="noteText">
        Texto da nota
      </label>
      <textarea
        id="noteText"
        className={styles.noteText}
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commitText()}
      />
      <TagsEditor
        tags={node.tags ?? []}
        onChange={async (next) => {
          await updateNode(node.id, { tags: next }, true);
          showToast(`Nota atualizado · versão ${node.version + 1}.`);
        }}
      />
      <div className={styles.noteMetaRow}>
        <small className={styles.screenStat}>
          ≈ {node.tokens} tokens · versão {node.version} · {node.source || "Nota"}
        </small>
      </div>
      <p className={styles.screenNote}>
        As edições são salvas ao sair do campo. Sessões que usaram uma versão anterior mostram o
        aviso de fonte alterada.
      </p>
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
        <span>{node.meta || "Documento"}</span>
        <span>·</span>
        <span>≈ {node.tokens} tokens</span>
        <span>·</span>
        <span>versão {node.version}</span>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable document region must be keyboard focusable */}
      <section className={styles.docBody} tabIndex={0} aria-label="Conteúdo do documento">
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
      <TagRow tags={node.tags ?? []} />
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
    const title = snapshot?.nodes.find((n) => n.id === id)?.title ?? "Node";
    await updateNode(node.id, { refs: next }, true);
    showToast(`“${title}” removido do contexto. O node permanece no board.`, {
      actionLabel: "Desfazer",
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
        useWorkspace.getState().showToast("Ação desfeita.");
      },
    });
  }

  return (
    <div className={styles.nodeScreen}>
      <div className={styles.screenHead}>
        <h2 id="focusTitle" className={styles.screenTitle}>
          {node.title}
        </h2>
        <span className={styles.screenStat}>
          {items.length} {items.length === 1 ? "fonte" : "fontes"} · ≈ {tokens} tokens
        </span>
      </div>
      <p className={styles.screenNote}>
        Este Context guarda referências, não cópias. Selecione o node no canvas e use “Nova sessão”
        para levá-lo inteiro, ou remova um item abaixo.
      </p>
      <div className={styles.refList}>
        {items.length === 0 ? (
          <div className={styles.refRow}>
            <span className={styles.refRowMeta}>Nenhuma fonte neste contexto.</span>
          </div>
        ) : (
          items.map((item, index) => (
            <div className={styles.refRow} key={item.id}>
              <Icon name={NODE_ICON[item.type]} size={14} />
              <button
                type="button"
                className={styles.refRowTitle}
                style={{ border: 0, background: "transparent", textAlign: "left", padding: 0 }}
                onClick={() => openTarget(item.id)}
              >
                {item.title}
              </button>
              <span className={styles.refRowMeta}>{NODE_LABEL[item.type]}</span>
              <button
                type="button"
                className="iconBtn"
                aria-label={`Remover ${item.title} do contexto`}
                onClick={() => void removeRef(item.id, index)}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          ))
        )}
      </div>
      <TagRow tags={node.tags ?? []} />
      <p className={styles.screenNote} style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Icon name="context" size={14} />
        Estimativa informativa · o tamanho é aproximado e cada sessão fixa as versões no envio.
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
  const messages = node.messages ?? [];
  const pendingAsks = node.pendingAsks ?? [];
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
    showToast("Item removido do contexto da sessão. O node permanece no board.", {
      actionLabel: "Desfazer",
      duration: 7000,
      kind: "undo",
      onAction: async () => {
        await useWorkspace
          .getState()
          .updateNode(node.id, { excludedContext: (next ?? []).filter((x) => x !== id) }, true);
        useWorkspace.getState().showToast("Ação desfeita.");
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
        showToast("Você está offline. A mensagem ficou salva para tentar depois.");
      } else {
        await sessionSend({ sessionId: node.id, text });
        const latest = useWorkspace.getState().snapshot?.nodes.find((n) => n.id === node.id);
        if (latest?.error) {
          setDraft(text);
          showToast("Não foi possível falar com o agente agora.");
        } else {
          setDraft("");
        }
      }
    } catch (err) {
      setDraft(text);
      showToast(err instanceof Error ? err.message : "Não foi possível enviar a mensagem.");
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    try {
      await sessionRetry(node.id, null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível tentar novamente.");
    }
  }

  async function cancel() {
    try {
      await sessionCancel(node.id);
      showToast("Resposta cancelada. As mensagens já enviadas foram preservadas.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível cancelar a resposta.");
    }
  }

  async function sendUpdate() {
    try {
      await sessionSend({ sessionId: node.id, updateContext: true });
      showToast("Contexto atualizado; nova sessão do agente iniciada.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível atualizar o contexto.");
    }
  }

  const statusLabel = pendingAsks.length
    ? "Aguardando sua resposta"
    : node.typing
      ? "OpenCode está respondendo…"
      : node.status === "failed" && node.error
        ? "Falha na rodada"
        : node.status === "waiting"
          ? "Aguardando resposta"
          : "Ao vivo";

  return (
    <div className={styles.sessionFocus}>
      <div className={styles.chatCol}>
        <div className={styles.sessionTop}>
          <div className={styles.sessionTitleRow}>
            <h2 id="focusTitle" className={styles.sessionTitle}>
              {node.title}
            </h2>
            <span className="polvBadge session">
              <span className="liveDot" aria-hidden="true" />
              {statusLabel}
            </span>
          </div>
          <TagRow tags={node.tags ?? []} />
        </div>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: conversation log must be keyboard scrollable */}
        <div className={styles.chatLog} role="log" aria-label="Histórico da conversa" tabIndex={0}>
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
                  {m.role === "user" ? "Você" : node.agent || "Agente"}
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
                <span>OpenCode está respondendo…</span>
                <button type="button" className="btn secondary sm" onClick={() => void cancel()}>
                  <Icon name="close" size={13} />
                  Cancelar
                </button>
              </div>
              {node.streamText ? (
                <div className={styles.msgRow}>
                  <span className={`${styles.avatarMini} ${styles.agent}`} aria-hidden="true">
                    P
                  </span>
                  <div>
                    <div className={styles.msgMeta}>{node.agent || "Agente"}</div>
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
                <strong>Não foi possível concluir a resposta.</strong>
                <span>{node.error}</span>
              </div>
              <button type="button" className="btn secondary sm" onClick={() => void retry()}>
                <Icon name="refresh" size={13} />
                Tentar de novo
              </button>
            </div>
          ) : null}
          {!node.typing && !node.error && node.cancelled ? (
            <div className={styles.agentNotice} role="status">
              <Icon name="close" size={14} />
              <span>Resposta cancelada.</span>
              <button type="button" className="btn ghost sm" onClick={() => void retry()}>
                <Icon name="refresh" size={13} />
                Tentar de novo
              </button>
            </div>
          ) : null}
        </div>
        <div className={styles.chatComposer}>
          <form className={styles.composerForm} onSubmit={(e) => void submitMessage(e)}>
            <textarea
              aria-label="Mensagem para a sessão"
              placeholder={
                node.typing
                  ? "Respondendo… cancele para enviar outra mensagem."
                  : "Pergunte ou peça uma mudança…"
              }
              rows={2}
              value={draft}
              disabled={node.typing}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" aria-label="Enviar mensagem" disabled={busy || node.typing}>
              <Icon name="send" size={15} />
            </button>
          </form>
        </div>
      </div>
      <aside className={styles.contextSide} aria-label="Contexto da sessão">
        <div className={styles.contextSideHead}>
          <h3>
            <Icon name="context" size={14} />
            Contexto da sessão
          </h3>
          <span className={styles.screenStat}>
            {items.length} {items.length === 1 ? "fonte" : "fontes"} · ≈ {tokens} tokens
          </span>
        </div>
        <p className={styles.sideHelp}>
          O agente lê apenas o que está aqui. O snapshot fixa as versões no envio.
        </p>
        <div className={styles.refList}>
          {items.map((item) => (
            <div className={styles.refRow} key={item.id}>
              <Icon name={NODE_ICON[item.type]} size={14} />
              <span className={styles.refRowTitle}>{item.title}</span>
              <button
                type="button"
                className="iconBtn"
                aria-label={`Remover ${item.title} do contexto`}
                onClick={() => void removeContext(item.id)}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
        </div>
        <div className={styles.snapshotBox}>
          <strong>
            <Icon name="shield" size={13} />
            {node.snapshot ? `Snapshot ativo · ≈ ${tokens} tokens` : "Snapshot ainda não enviado"}
          </strong>
          <span>
            {node.snapshot
              ? `Versões fixadas no último envio: ${Object.keys(node.snapshot).length} ${
                  Object.keys(node.snapshot).length === 1 ? "item" : "itens"
                }.`
              : "O próximo envio fixa as versões atuais dos itens."}
          </span>
        </div>
        {dirty.length ? (
          <div className={styles.dirtyBox}>
            <strong>
              {dirty.length === 1 ? "1 fonte mudou" : `${dirty.length} fontes mudaram`} desde o
              último envio
            </strong>
            <span>{dirty.map((d) => d.title).join(", ")}</span>
            <button type="button" className="btn sm" onClick={() => void sendUpdate()}>
              <Icon name="refresh" size={13} />
              Enviar atualização ao agente
            </button>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function ApprovalScreen({ node }: { node: PolvNode }) {
  const updateNode = useWorkspace((s) => s.updateNode);
  const showToast = useWorkspace((s) => s.showToast);
  const state = node.state ?? "pending";
  const kind = state === "approved" ? "approved" : state === "rejected" ? "rejected" : "review";
  const kicker =
    state === "approved" ? "Aprovada" : state === "rejected" ? "Recusada" : "Aguardando decisão";

  async function decide(next: "approved" | "rejected") {
    await updateNode(node.id, { state: next, needs: false }, true);
    showToast(next === "approved" ? "Aprovação registrada." : "Ajustes solicitados à sessão.");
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
        <span>Solicitado por {node.requester || "—"}</span>
        <span>·</span>
        <span>≈ {node.tokens} tokens</span>
      </div>
      <TagRow tags={node.tags ?? []} />
      {state === "pending" ? (
        <div className={styles.approvalActions}>
          <button type="button" className="btn secondary" onClick={() => void decide("rejected")}>
            <Icon name="close" size={15} />
            Pedir ajustes
          </button>
          <button type="button" className="btn primary" onClick={() => void decide("approved")}>
            <Icon name="check" size={15} />
            Aprovar
          </button>
        </div>
      ) : (
        <div className={styles.snapshotBox}>
          <strong>
            {state === "approved"
              ? "Aprovada · decisão registrada"
              : "Ajustes solicitados · decisão registrada"}
          </strong>
          <span>
            {state === "approved"
              ? "A decisão de aprovação foi registrada e está vinculada a este pedido."
              : "O pedido voltou para a sessão solicitante com ajustes."}
          </span>
        </div>
      )}
      <p className={styles.screenNote}>
        A aprovação registra uma decisão humana: o agente pode solicitar e apresentar evidências,
        mas não aprovar em seu nome.
      </p>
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
          <div
            className={styles.artifactBar}
            style={{ width: "40%", background: "var(--lq-brand-orange)" }}
          />
          <div
            style={{
              padding: 10,
              borderRadius: 8,
              border: "1px solid var(--lq-border)",
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            Resumo do pedido
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 11,
              color: "var(--lq-text-muted)",
            }}
          >
            <span>Frete</span>
            <strong>Antes de pagar</strong>
          </div>
        </div>
      </div>
      <div className={styles.artifactSide}>
        <h2 id="focusTitle" className={styles.screenTitle}>
          {node.title}
        </h2>
        <dl className={styles.artifactFacts}>
          <div>
            <dt>Arquivo</dt>
            <dd>{node.meta || "Artefato"}</dd>
          </div>
          <div>
            <dt>Contexto</dt>
            <dd>Produzido na task “Resumo do pedido com frete”.</dd>
          </div>
          <div>
            <dt>Tags</dt>
            <dd>
              <TagRow tags={node.tags ?? []} />
            </dd>
          </div>
        </dl>
        {linked ? (
          <button type="button" className="btn primary" onClick={() => openTarget(linked.id)}>
            <Icon name="shield" size={15} />
            Abrir aprovação vinculada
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
    showToast(`${kind === "kanban" ? "Quadro" : "Lista"} atualizado · versão ${node.version + 1}.`);
  }

  return (
    <div className={styles.containerFocus}>
      <h2 id="focusTitle" className="srOnly">
        {node.title}
      </h2>
      <div className={styles.containerHead}>
        <div className={styles.titleField} style={{ flex: 1 }}>
          <label className="srOnly" htmlFor="containerTitle">
            {kind === "kanban" ? "Título do quadro" : "Título da lista"}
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
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
          />
          {error ? (
            <span className={styles.titleErr} role="alert">
              O título não pode ficar vazio.
            </span>
          ) : (
            <span className={styles.titleCount}>{title.length}/120 caracteres</span>
          )}
        </div>
        <div className={styles.containerTags}>
          <TagsEditor
            tags={node.tags ?? []}
            onChange={async (next) => {
              await updateNode(node.id, { tags: next }, true);
              showToast(
                `${kind === "kanban" ? "Quadro" : "Lista"} atualizado · versão ${node.version + 1}.`,
              );
            }}
          />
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
  const node = focusId ? snapshot?.nodes.find((n) => n.id === focusId) : null;

  function restoreFocus(id: string) {
    requestAnimationFrame(() => {
      const target =
        document.querySelector<HTMLElement>(`.polvNode[data-node-id="${id}"] .polvExpandBtn`) ??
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
            `.polvNode[data-node-id="${returnToRoom}"] .polvExpandBtn`,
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
            .find((p) => p.id === node.phase)?.name ?? "Fase")
        : "Fase"
      : (snapshot?.boards?.[node.board]?.name ?? "Board");

  function requestDelete() {
    if (!node) return;
    const copy = DELETE_COPY[node.type] ?? DELETE_COPY.note;
    openConfirm({
      title: `Excluir ${copy.art} “${node.title}”?`,
      desc: copy.desc,
      detail: "Esta ação não pode ser desfeita.",
      cancelLabel: `Manter ${copy.label}`,
      confirmLabel: `Excluir ${copy.label}`,
      onConfirm: async () => {
        await deleteNode(node.id);
        setFocusId(null);
        showToast(copy.noun);
        requestAnimationFrame(() => document.getElementById("stage")?.focus());
      },
    });
  }

  const typeLabel = t(`nodeType.${node.type}` as Parameters<typeof t>[0]);

  return (
    <Dialog.Root open onOpenChange={(open) => (!open ? closeDialog() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className={styles.dialog}
          style={{ width }}
          aria-labelledby="focusTitle"
          aria-describedby={undefined}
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
                  <Icon name="arrowLeft" size={13} />
                  Voltar à Sala
                </button>
              ) : null}
              <button type="button" className="btn ghost sm" onClick={requestDelete}>
                <Icon name="trash" size={13} />
                Excluir
              </button>
              <button type="button" className="iconBtn" aria-label="Fechar" onClick={closeDialog}>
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
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
