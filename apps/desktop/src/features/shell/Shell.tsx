import { useEffect, useMemo, useState } from "react";
import logoCream from "../../assets/logos/liquen-logo-cream.svg";
import { FirstBoardDialog } from "../../components/FirstBoardDialog";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
import { NODE_ICON, NODE_LABEL, type NodeType, type PolvNode } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import styles from "./Shell.module.css";

function BoardLetter({ color, letter }: { color: string; letter: string }) {
  return <span className={`${styles.boardLetter} ${styles[color] ?? ""}`}>{letter || "B"}</span>;
}

function NodePreview({
  node,
  selected,
  style,
  onOpen,
}: {
  node: PolvNode;
  selected: boolean;
  style: React.CSSProperties;
  onOpen?: () => void;
}) {
  const body =
    node.type === "note"
      ? (node.text ?? "")
      : node.type === "document"
        ? (node.excerpt ?? node.meta ?? "")
        : node.type === "task"
          ? (node.goal ?? "")
          : node.type === "context"
            ? `${node.refs?.length ?? 0} fontes · ≈ ${node.tokens || 0} tokens`
            : node.type === "session"
              ? (node.messages?.at(-1)?.text ?? "")
              : node.type === "approval"
                ? (node.desc ?? "")
                : node.type === "kanban"
                  ? `${node.columns?.length ?? 0} colunas · ${node.columns?.reduce((n, c) => n + (c.refs?.length ?? 0), 0)} cards`
                  : node.type === "list"
                    ? `${node.items?.filter((i) => i.checked).length ?? 0} de ${node.items?.length ?? 0} itens`
                    : (node.meta ?? "");
  return (
    <button
      type="button"
      className={`${styles.nodeCard} ${selected ? styles.selected : ""}`}
      data-type={node.type}
      data-node-id={node.id}
      style={style}
      aria-label={t("node.openDetails", { title: node.title })}
      onClick={(e) => {
        e.stopPropagation();
        if (onOpen) onOpen();
      }}
    >
      <span className={styles.nodeKicker}>
        <Icon name={NODE_ICON[node.type as NodeType] ?? "note"} size={12} />
        {NODE_LABEL[node.type as NodeType] ?? node.type}
      </span>
      <span className={styles.nodeTitle} title={node.title}>
        {node.title}
      </span>
      {body ? <span className={styles.nodeBody}>{body}</span> : null}
      {node.tags?.length ? (
        <span className={styles.nodeTags}>
          {node.tags.slice(0, 3).map((tag) => (
            <span className="tag" key={tag}>
              {tag}
            </span>
          ))}
          {node.tags.length > 3 ? <span className="tag">+{node.tags.length - 3}</span> : null}
        </span>
      ) : null}
    </button>
  );
}

export function Shell() {
  const snapshot = useWorkspace((s) => s.snapshot)!;
  const view = useWorkspace((s) => s.view);
  const setView = useWorkspace((s) => s.setView);
  const selected = useWorkspace((s) => s.selected);
  const selectNodes = useWorkspace((s) => s.selectNodes);
  const loadExample = useWorkspace((s) => s.loadExample);
  const firstNote = useWorkspace((s) => s.firstNote);
  const showToast = useWorkspace((s) => s.showToast);
  const pendingFocusNode = useWorkspace((s) => s.pendingFocusNode);
  const setPendingFocusNode = useWorkspace((s) => s.setPendingFocusNode);
  const [boardDialogOpen, setBoardDialogOpen] = useState(false);

  const boards = useMemo(
    () => Object.values(snapshot.boards).sort((a, b) => a.y - b.y || a.x - b.x),
    [snapshot.boards],
  );
  const activeBoard =
    view !== "global" && !view.startsWith("phase:") ? snapshot.boards[view] : null;
  const activePhase = view.startsWith("phase:")
    ? (boards.flatMap((b) => b.phases ?? []).find((p) => p.id === view.slice(6)) ?? null)
    : null;
  const currentBoardId = activeBoard?.id ?? (activePhase ? "phase" : null);

  useEffect(() => {
    if (!pendingFocusNode) return;
    const id = pendingFocusNode;
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(id)}"]`);
      if (el) {
        el.focus({ preventScroll: true });
        setPendingFocusNode(null);
      }
    });
  }, [pendingFocusNode, setPendingFocusNode]);

  const boardNodes = currentBoardId
    ? snapshot.nodes.filter((n) =>
        activeBoard
          ? n.board === activeBoard.id
          : n.board === "phase" && n.phase === activePhase?.id,
      )
    : [];

  async function handleFirstNote(boardId: string) {
    try {
      await firstNote(boardId);
      showToast(t("toast.firstNoteCreated"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("error.generic"));
    }
  }

  async function handleExampleFromEmpty() {
    await loadExample();
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('[data-nav="global"]')?.focus(),
    );
  }

  return (
    <div className={styles.shell}>
      <aside className={styles.rail} aria-label="Navegação do workspace">
        <div className={styles.brand}>
          <img className={styles.brandLogo} src={logoCream} alt={t("onboarding.brandAlt")} />
        </div>
        <nav className={styles.railNav} aria-label="Principal">
          <button
            type="button"
            data-nav="global"
            className={`${styles.railBtn} ${view === "global" ? styles.active : ""}`}
            aria-current={view === "global" ? "page" : undefined}
            onClick={() => setView("global")}
          >
            <Icon name="global" size={18} />
            {t("shell.global")}
          </button>
          <button type="button" className={styles.railBtn} disabled title="Disponível na fatia S7">
            <Icon name="search" size={18} />
            {t("shell.search")}
          </button>
          <button type="button" className={styles.railBtn} disabled title="Disponível na fatia S7">
            <Icon name="book" size={18} />
            {t("shell.memory")}
          </button>
        </nav>
        <div className={styles.railLabel}>{t("shell.boards")}</div>
        <nav className={styles.railNav} aria-label="Boards">
          {boards.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`${styles.railBtn} ${styles.boardBtn} ${view === b.id || currentBoardId === b.id ? styles.active : ""}`}
              aria-current={view === b.id ? "page" : undefined}
              aria-label={b.name}
              onClick={() => setView(b.id)}
            >
              <BoardLetter color={b.color} letter={b.letter} />
              <span>{b.name}</span>
            </button>
          ))}
          <button type="button" className={styles.railBtn} onClick={() => setBoardDialogOpen(true)}>
            <Icon name="plus" size={18} />
            {t("shell.newBoard")}
          </button>
        </nav>
        <div className={styles.railSpacer} />
        <button
          type="button"
          className={styles.railPrimary}
          disabled={boards.length === 0}
          title={boards.length === 0 ? t("shell.sessionDisabled") : t("shell.newSession")}
          aria-label={boards.length === 0 ? t("shell.sessionDisabled") : t("shell.newSession")}
        >
          <Icon name="sparkle" size={16} />
          {t("shell.newSession")}
        </button>
        <div className={styles.railFoot}>
          <span className={styles.workspaceAvatar} aria-hidden="true">
            {(snapshot.workspaceName || "P").charAt(0).toUpperCase()}
          </span>
          <span className={styles.workspaceName} title={snapshot.workspaceName}>
            {snapshot.workspaceName}
          </span>
          <button
            type="button"
            className="iconBtn"
            aria-label={t("shell.settings")}
            title={t("shell.settings")}
            disabled
          >
            <Icon name="settings" size={18} />
          </button>
        </div>
      </aside>

      <div className={styles.main}>
        <div className={styles.mobileTopbar}>
          <img className={styles.brandLogo} src={logoCream} alt={t("onboarding.brandAlt")} />
          <span className={styles.mobileTitle}>
            {activeBoard?.name ?? activePhase?.name ?? t("shell.global")}
          </span>
          <button
            type="button"
            className="iconBtn"
            aria-label={t("shell.global")}
            onClick={() => setView("global")}
          >
            <Icon name="global" size={18} />
          </button>
        </div>

        {view === "global" ? (
          boards.length === 0 ? (
            <div className={styles.emptyWrap}>
              <div className={styles.emptyState}>
                <span className={styles.emptyIcon}>
                  <Icon name="global" size={22} />
                </span>
                <h1 className={styles.emptyTitle}>{t("onboarding.emptyWorkspaceTitle")}</h1>
                <p className={styles.emptyBody}>{t("onboarding.emptyWorkspaceBody")}</p>
                <div className="formActions" style={{ justifyContent: "center" }}>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => setBoardDialogOpen(true)}
                  >
                    {t("onboarding.primary")}
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => void handleExampleFromEmpty()}
                  >
                    {t("onboarding.example")}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className={styles.globalGrid}>
              {boards.map((b) => {
                const count = snapshot.nodes.filter((n) =>
                  b.layout === "roadmap"
                    ? n.board === "phase" && (b.phases ?? []).some((p) => p.id === n.phase)
                    : n.board === b.id,
                ).length;
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={styles.boardCard}
                    onClick={() => setView(b.id)}
                  >
                    <span className={styles.boardCardHead}>
                      <BoardLetter color={b.color} letter={b.letter} />
                      <span className="btn secondary sm">{t("board.open")}</span>
                    </span>
                    <span className={styles.boardKicker}>{b.kind || "Board"}</span>
                    <span className={styles.boardCardTitle}>{b.name}</span>
                    <span className={styles.boardCardDesc}>{b.desc}</span>
                    <span className={styles.boardCardMeta}>{t("board.nodesCount", { count })}</span>
                  </button>
                );
              })}
            </div>
          )
        ) : activeBoard || activePhase ? (
          <main className={styles.boardView} aria-label={activeBoard?.name ?? activePhase?.name}>
            <header className={styles.boardHeader}>
              <div className={styles.boardKicker}>
                <Icon name={activePhase ? "flag" : "layers"} size={14} />
                <span>{activePhase ? "Sub-canvas" : activeBoard?.kind || "Board"}</span>
              </div>
              <h1 className={styles.boardTitle}>{activeBoard?.name ?? activePhase?.name}</h1>
              <p className={styles.boardDesc}>{activeBoard?.desc ?? activePhase?.goal}</p>
            </header>
            {boardNodes.length === 0 ? (
              <div className={styles.emptyWrap}>
                <div className={styles.emptyState}>
                  <span className={styles.emptyIcon}>
                    <Icon name="note" size={22} />
                  </span>
                  <h2 className={styles.emptyTitle}>{t("onboarding.emptyBoardTitle")}</h2>
                  <p className={styles.emptyBody}>{t("onboarding.emptyBoardBody")}</p>
                  {activeBoard ? (
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => void handleFirstNote(activeBoard.id)}
                    >
                      {t("onboarding.firstNote")}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className={styles.boardFrame}>
                <div
                  className={styles.boardFrameCanvas}
                  style={activePhase ? { width: 1120, height: 650 } : undefined}
                >
                  {boardNodes.map((n) => {
                    const offsetX = activeBoard ? n.x : Math.max(0, n.x);
                    const offsetY = activeBoard ? n.y : Math.max(0, n.y - 60);
                    return (
                      <NodePreview
                        key={n.id}
                        node={n}
                        selected={selected.includes(n.id)}
                        style={{ left: offsetX, top: offsetY, width: n.w, height: n.h }}
                        onOpen={() => {
                          if (n.type === "kanban" || n.type === "list") {
                            selectNodes([n.id]);
                          } else {
                            selectNodes([n.id]);
                          }
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </main>
        ) : (
          <div className={styles.emptyWrap}>
            <div className={styles.emptyState}>
              <h1 className={styles.emptyTitle}>{t("onboarding.emptyWorkspaceTitle")}</h1>
              <button type="button" className="btn primary" onClick={() => setView("global")}>
                {t("shell.global")}
              </button>
            </div>
          </div>
        )}
      </div>

      <FirstBoardDialog open={boardDialogOpen} onOpenChange={setBoardDialogOpen} />
    </div>
  );
}
