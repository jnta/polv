import { useMemo, useState } from "react";
import { BoardBadge } from "../../components/BoardBadge";
import { FirstBoardDialog } from "../../components/FirstBoardDialog";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
import type { PolvNode, WorkspaceSnapshot } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import styles from "./GlobalOverview.module.css";
import { buildGlobalOverview, type OverviewBoardSummary } from "./overview";

function attentionReason(node: PolvNode): string {
  if (node.impediment) return t("overview.attentionBlocked", { reason: node.impediment });
  if (node.type === "approval") return t("overview.attentionApproval");
  return t("task.needs");
}

function boardForNode(node: PolvNode, snapshot: WorkspaceSnapshot) {
  if (node.board === "phase") {
    return Object.values(snapshot.boards).find((board) =>
      (board.phases ?? []).some((phase) => phase.id === node.phase),
    );
  }
  return snapshot.boards[node.board];
}

function SummaryCard({
  summary,
  onEditBoard,
  onDeleteBoard,
}: {
  summary: OverviewBoardSummary;
  onEditBoard: (id: string) => void;
  onDeleteBoard: (id: string) => void;
}) {
  const setView = useWorkspace((state) => state.setView);
  const { board, tasks, done, blocked, needs, live, progressPct, countText } = summary;
  return (
    <article className={styles.card} data-board={board.id}>
      <div className={styles.cardHead}>
        <BoardBadge board={board} size="md" className={styles.cardIcon} />
        <div className={styles.cardTitle}>
          <h3>{board.name}</h3>
          <p>{board.desc || t("overview.needsEmpty")}</p>
        </div>
        <div className={styles.cardActions}>
          <button type="button" className="btn secondary sm" onClick={() => setView(board.id)}>
            {t("overview.boardOpen")}
            <Icon name="arrowUpRight" size={14} />
          </button>
          <button
            type="button"
            className={`iconBtn ${styles.cardEditBtn}`}
            aria-label={`${t("board.edit")} ${board.name}`}
            title={t("board.edit")}
            onClick={() => onEditBoard(board.id)}
          >
            <Icon name="pencil" size={15} />
          </button>
          <button
            type="button"
            className={`iconBtn ${styles.cardDeleteBtn}`}
            aria-label={`${t("board.delete")} ${board.name}`}
            title={t("board.delete")}
            onClick={() => onDeleteBoard(board.id)}
          >
            <Icon name="trash" size={15} />
          </button>
        </div>
      </div>
      <div className={styles.cardStats}>
        {needs > 0 ? (
          <span className={`${styles.chip} ${styles.chipWarn}`}>
            <Icon name="alert" size={12} />
            {needs === 1
              ? t("overview.chipNeedsOne", { count: needs })
              : t("overview.chipNeedsMany", { count: needs })}
          </span>
        ) : null}
        {blocked > 0 ? (
          <span className={`${styles.chip} ${styles.chipDanger}`}>
            <Icon name="alert" size={12} />
            {blocked === 1
              ? t("overview.chipBlockedOne", { count: blocked })
              : t("overview.chipBlockedMany", { count: blocked })}
          </span>
        ) : null}
        {live > 0 ? (
          <span className={`${styles.chip} ${styles.chipLive}`}>
            <Icon name="sparkle" size={12} />
            {t("overview.chipLive", { count: live })}
          </span>
        ) : null}
        <span className={styles.chip}>
          <Icon name="checkSquare" size={12} />
          {tasks.length > 0 ? t("overview.chipTasks", { done, total: tasks.length }) : countText}
        </span>
      </div>
      <div className={styles.progress} aria-hidden="true">
        <i style={{ width: `${progressPct}%` }} />
      </div>
      <div className={styles.cardFoot}>
        <span>{countText}</span>
        {tasks.length > 0 ? (
          <span>
            <strong>{t("overview.donePct", { pct: progressPct })}</strong>
          </span>
        ) : (
          <span>{t("overview.noTasks")}</span>
        )}
      </div>
    </article>
  );
}

export function GlobalOverview() {
  const snapshot = useWorkspace((state) => state.snapshot);
  const openNewSession = useWorkspace((state) => state.openNewSession);
  const selectNodes = useWorkspace((state) => state.selectNodes);
  const setFocusId = useWorkspace((state) => state.setFocusId);
  const setRoomTaskId = useWorkspace((state) => state.setRoomTaskId);
  const openFactoryRoom = useWorkspace((state) => state.openFactoryRoom);
  const deleteBoard = useWorkspace((state) => state.deleteBoard);
  const openConfirm = useWorkspace((state) => state.openConfirm);
  const showToast = useWorkspace((state) => state.showToast);
  const [editBoardId, setEditBoardId] = useState<string | null>(null);

  const model = useMemo(() => (snapshot ? buildGlobalOverview(snapshot) : null), [snapshot]);
  if (!snapshot || !model) return null;

  const boardCount = Object.keys(snapshot.boards).length;
  const summary =
    model.totalAttention === 0
      ? t("overview.summaryNone", { boards: boardCount, nodes: snapshot.nodes.length })
      : model.totalAttention === 1
        ? t("overview.summaryOne", { boards: boardCount, nodes: snapshot.nodes.length })
        : t("overview.summaryMany", {
            boards: boardCount,
            nodes: snapshot.nodes.length,
            needs: model.totalAttention,
          });

  function requestDeleteBoard(boardId: string) {
    const snap = snapshot;
    if (!snap) return;
    const board = snap.boards[boardId];
    if (!board) return;
    const count = snap.nodes.filter((n) => {
      if (n.board === boardId) return true;
      return n.board === "phase" && (board.phases ?? []).some((p) => p.id === n.phase);
    }).length;
    openConfirm({
      title: t("ui.excluir-o-board-v0", { v0: board.name }),
      desc: t("ui.o-board-v0-v1-e-as-relacoes-deste-board-", {
        v0: count,
        v1: count === 1 ? "node" : "nodes",
      }),
      detail: t("settings.reset.irreversible"),
      cancelLabel: t("ui.manter-board"),
      confirmLabel: t("board.delete"),
      onConfirm: async () => {
        await deleteBoard(boardId);
        showToast(t("ui.board-excluido"));
      },
    });
  }

  function openNode(node: PolvNode) {
    selectNodes([node.id]);
    if (node.type === "task") setRoomTaskId(node.id);
    else if (node.type === "factory") openFactoryRoom(node.id);
    else setFocusId(node.id);
  }

  return (
    <div className={styles.overview}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <div>
            <h1 tabIndex={-1}>{t("overview.title")}</h1>
            <p>{summary}</p>
          </div>
          <button type="button" className="btn primary" onClick={() => openNewSession()}>
            <Icon name="sparkle" size={15} />
            {t("shell.newSession")}
          </button>
        </header>

        <section className={styles.attention} aria-labelledby="goAttentionTitle">
          <div className={styles.attentionHead}>
            <h2 id="goAttentionTitle">{t("overview.needsYou")}</h2>
            {model.totalAttention > 0 ? (
              <span className={styles.count}>{model.totalAttention}</span>
            ) : null}
            <span className={styles.attentionSub}>{t("overview.needsSub")}</span>
          </div>
          <div className={styles.needList}>
            {model.attention.length === 0 ? (
              <div className={styles.attentionEmpty}>{t("overview.needsEmpty")}</div>
            ) : (
              model.attention.map((node) => {
                const urgent = Boolean(node.impediment);
                const icon = urgent ? "alert" : node.type === "approval" ? "shield" : "checkSquare";
                const owner = boardForNode(node, snapshot);
                const boardName = owner?.name ?? t("overview.attentionFallbackBoard");
                return (
                  <button
                    key={node.id}
                    type="button"
                    className={styles.needRow}
                    data-node-id={node.id}
                    onClick={() => openNode(node)}
                  >
                    <span
                      className={`${styles.needIcon} ${urgent ? styles.needIconDanger : ""}`}
                      aria-hidden="true"
                    >
                      <Icon name={icon} size={15} />
                    </span>
                    <span className={styles.needTxt}>
                      <strong>{node.title}</strong>
                      <span>{attentionReason(node)}</span>
                    </span>
                    <span className={styles.needBoard}>
                      {owner ? <BoardBadge board={owner} size="xs" /> : null}
                      {boardName}
                    </span>
                    <Icon name="arrowRight" size={14} />
                  </button>
                );
              })
            )}
          </div>
        </section>

        <div className={styles.boardsHead}>
          <h2>{t("overview.yourBoards")}</h2>
          <span>{t("overview.yourBoardsSub")}</span>
        </div>
        <div className={styles.grid}>
          {model.boards.map((summary) => (
            <SummaryCard
              key={summary.board.id}
              summary={summary}
              onEditBoard={setEditBoardId}
              onDeleteBoard={requestDeleteBoard}
            />
          ))}
        </div>
      </div>
      {editBoardId && snapshot.boards[editBoardId] ? (
        <FirstBoardDialog
          open
          board={snapshot.boards[editBoardId]}
          onOpenChange={(open) => {
            if (!open) setEditBoardId(null);
          }}
        />
      ) : null}
    </div>
  );
}
