// biome-ignore-all lint/a11y/noNoninteractiveTabindex: canvas nodes receive focus after creation and open on Enter
import type { Edge, EdgeProps, NodeProps } from "@xyflow/react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
  NodeResizer,
  Position,
} from "@xyflow/react";
import { BoardBadge } from "../../components/BoardBadge";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
import {
  type Board,
  NODE_ICON,
  type NodeType,
  type Phase,
  type PolvNode,
  REL_LABEL,
  REL_ORDER,
  type RelationType,
  TASK_STATE_LABEL,
} from "../../lib/types";
import { KanbanContainer, ListContainer } from "../containers/Containers";
import { FactoryNodeBody, TaskFactoryBacklink } from "../factory/FactoryNode";

export interface NodeLookup {
  [id: string]: PolvNode | undefined;
}

export type BoardNodeData = {
  board: Board;
  boardIndex: number;
  nodeCount: number;
  edgeCount: number;
  impedimentCount: number;
  liveSessionCount: number;
  inBoardView: boolean;
  onOpenBoard: (id: string) => void;
  onEditBoard: (id: string) => void;
  onDeleteBoard: (id: string) => void;
};

export type RoadmapNodeData = {
  board: Board;
  nodes: NodeLookup;
  visibleIds?: Set<string>;
  inBoardView?: boolean;
  onOpenBoard: (id: string) => void;
  onEditBoard: (id: string) => void;
  onDeleteBoard: (id: string) => void;
  onOpenPhase: (phaseId: string) => void;
  onAddDeliverable: (phaseId: string) => void;
  onMoveDeliverable: (nodeId: string, phaseId: string) => void;
};

export type PhaseNodeData = {
  phase: Phase;
  parentBoard: Board;
};

export type PolvNodeData = {
  node: PolvNode;
  lookup: NodeLookup;
  inGlobal?: boolean;
  onOpen: (node: PolvNode, event?: React.MouseEvent) => void;
  onOpenNode: (id: string) => void;
  onResize: (id: string, w: number, h: number) => void;
};

function TypeKicker({ node }: { node: PolvNode }) {
  const label = t(t("ui.nodetype-v0", { v0: node.type }) as Parameters<typeof t>[0]);
  return (
    <span className="polvNodeKicker">
      <Icon name={NODE_ICON[node.type]} size={12} />
      {label}
    </span>
  );
}

function StatusBadge({ node }: { node: PolvNode }) {
  if (node.type === "task") {
    const state = node.state ?? "plan";
    return (
      <span className={t("ui.polvbadge-state-v0", { v0: state })}>
        <Icon
          name={
            state === "done"
              ? "check"
              : state === "run"
                ? "play"
                : state === "review"
                  ? "eye"
                  : "clock"
          }
          size={11}
        />
        {TASK_STATE_LABEL[state]}
      </span>
    );
  }
  if (node.type === "session") {
    const status = node.status ?? "active";
    return (
      <span className="polvBadge session">
        <span className="liveDot" aria-hidden="true" />
        {status === "active"
          ? t("ui.ao-vivo")
          : status === "failed"
            ? t("ui.falha-na-rodada")
            : status === "closed"
              ? t("ui.encerrada")
              : t("ui.aguardando-resposta")}
      </span>
    );
  }
  if (node.type === "approval") {
    const state = typeof node.state === "string" ? node.state : "pending";
    const label =
      state === "approved"
        ? t("ui.aprovada")
        : state === "rejected"
          ? t("ui.recusada")
          : t("ui.aguardando-decisao");
    return (
      <span className={t("ui.polvbadge-approval-v0", { v0: state })}>
        <Icon
          name={state === "approved" ? "check" : state === "rejected" ? "close" : "eye"}
          size={11}
        />
        {label}
      </span>
    );
  }
  return null;
}

function TagsPreview({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <span className="polvNodeTags">
      {tags.slice(0, 3).map((tag) => (
        <span className="tag" key={tag}>
          {tag}
        </span>
      ))}
      {tags.length > 3 ? <span className="tag tagMore">+{tags.length - 3}</span> : null}
    </span>
  );
}

function NoteBody({ node }: { node: PolvNode }) {
  return (
    <>
      <div className="polvNodeTop">
        <TypeKicker node={node} />
      </div>
      <div className="polvNodeTitle serif" title={node.title}>
        {node.title}
      </div>
      {node.text ? <div className="polvNodeBody clamp3">{node.text}</div> : null}
      <div className="polvNodeSource">{node.source || t("canvas.newNote")}</div>
      <TagsPreview tags={node.tags ?? []} />
    </>
  );
}

function DocumentBody({ node }: { node: PolvNode }) {
  return (
    <>
      <div className="polvNodeTop">
        <TypeKicker node={node} />
        <span className="polvDocNum">v{node.version}</span>
      </div>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      {node.excerpt ? <div className="polvNodeBody clamp3">{node.excerpt}</div> : null}
      <div className="polvDocLines" aria-hidden="true">
        <span />
        <span className="short" />
        <span />
      </div>
      <TagsPreview tags={node.tags ?? []} />
    </>
  );
}

function ContextBody({ node, lookup }: { node: PolvNode; lookup: NodeLookup }) {
  const refs = (node.refs ?? []).map((id) => lookup[id]).filter(Boolean) as PolvNode[];
  const tokens = refs.reduce((sum, ref) => sum + (ref.tokens || 0), 0);
  return (
    <>
      <div className="polvNodeTop">
        <TypeKicker node={node} />
      </div>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      <ul className="polvMiniList">
        {refs.slice(0, 2).map((ref) => (
          <li key={ref.id}>
            <span className="bullet" aria-hidden="true" />
            <span>{ref.title}</span>
          </li>
        ))}
        {refs.length > 2 ? (
          <li>
            <span className="bullet muted" aria-hidden="true" />
            <span>+{refs.length - 2} fontes</span>
          </li>
        ) : null}
      </ul>
      <div className="polvCtxMeta">
        <span>
          {refs.length} {refs.length === 1 ? t("ui.fonte") : t("ui.fontes")}
        </span>
        <span>
          ≈ {tokens} {t("ui.tokens")}
        </span>
      </div>
      <TagsPreview tags={node.tags ?? []} />
    </>
  );
}

function SessionBody({ node }: { node: PolvNode }) {
  const msgs = node.messages ?? [];
  const last = msgs.slice(-2);
  return (
    <>
      <div className="polvNodeTop">
        <TypeKicker node={node} />
        <StatusBadge node={node} />
      </div>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      <div className="polvSessionMsgs">
        {last.map((m) => (
          <div className={t("ui.polvmsg-v0", { v0: m.role })} key={`${m.role}-${m.text}`}>
            {m.text}
          </div>
        ))}
        {node.typing ? (
          <div className="polvMsg assistant streaming">{node.streamText || "…"}</div>
        ) : null}
      </div>
      <div className="polvComposer">
        <span>{t("ui.pergunte-ou-peca-uma-mudanca")}</span>
        <span className="composerSend" aria-hidden="true">
          <Icon name="send" size={11} />
        </span>
      </div>
      <TagsPreview tags={node.tags ?? []} />
    </>
  );
}

function TaskBody({ node }: { node: PolvNode }) {
  const criteria = node.criteria ?? [];
  const checked = criteria.filter((c) => c.checked).length;
  return (
    <>
      <div className="polvNodeTop">
        <TypeKicker node={node} />
        <StatusBadge node={node} />
      </div>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      {node.impediment ? (
        <div className="polvImpediment">
          <Icon name="alert" size={11} />
          <span>
            {t("ui.impedida")} {node.impediment}
          </span>
        </div>
      ) : null}
      {node.goal ? <div className="polvNodeBody clamp2">{node.goal}</div> : null}
      <TaskFactoryBacklink node={node} />
      <div className="polvTaskFoot">
        <span className="polvMetaMono polvCriteriaMeta">
          <Icon name="checkSquare" size={11} />
          {checked} {t("ui.de.089153")} {criteria.length} {t("ui.criterios")}
        </span>
        <span className="polvLinkLike">{t("ui.abrir-sala")} →</span>
      </div>
      <div className="polvNodeMeta">
        {node.needs ? (
          <span className="needsInline">
            <span className="needsDot" aria-hidden="true" /> {t("task.needs")}
          </span>
        ) : null}
        <TagsPreview tags={node.tags ?? []} />
      </div>
    </>
  );
}

function ApprovalBody({ node }: { node: PolvNode }) {
  return (
    <>
      <div className="polvNodeTop">
        <TypeKicker node={node} />
      </div>
      <div className="polvApprovalSeal" aria-hidden="true">
        <Icon name="shield" size={16} />
      </div>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      {node.desc ? <div className="polvNodeBody clamp3">{node.desc}</div> : null}
      <div className="polvNodeMeta">
        <span>
          {t("ui.solicitado-por")} {node.requester || "—"}
        </span>
      </div>
      <TagsPreview tags={node.tags ?? []} />
    </>
  );
}

function ArtifactBody({ node }: { node: PolvNode }) {
  return (
    <>
      <div className="polvNodeTop">
        <TypeKicker node={node} />
      </div>
      <div className="polvArtifactPreview" aria-hidden="true">
        <div className="artifactMiniBar w60" />
        <div className="artifactMiniBar w40" />
        <div className="artifactMiniCard">{t("ui.resumo-do-pedido")}</div>
        <div className="artifactMiniRow">
          <span>{t("ui.frete")}</span>
          <strong>{t("ui.antes-de-pagar")}</strong>
        </div>
      </div>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      <div className="polvNodeMeta">
        <span className="polvMetaMono">{node.meta || t("nodeType.artifact")}</span>
      </div>
      <TagsPreview tags={node.tags ?? []} />
    </>
  );
}

export function PolvNodeView({ data, selected }: NodeProps) {
  const { node, lookup, inGlobal, onOpen, onOpenNode, onResize } = data as unknown as PolvNodeData;
  const stateClass = [
    selected ? "selected" : "",
    node.state === "done" ? "done" : "",
    node.needs && node.state !== "done" ? "needs" : "",
    inGlobal ? "is-global" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const styleClass = t("ui.polvnode-polvnode-v0-v1", {
    v0: node.type,
    v1: stateClass,
  });
  return (
    // biome-ignore lint/a11y/useSemanticElements: React Flow node wrapper needs a div, not a fieldset
    <div
      className={styleClass}
      data-node-id={node.id}
      style={{ width: "100%", height: "100%" }}
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(node, e);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onOpen(node, e);
      }}
      onKeyDown={(e) => {
        if (e.key === t("ui.enter")) {
          e.preventDefault();
          onOpen(node);
        }
      }}
      role="group"
      aria-label={`${t(`nodeType.${node.type}` as Parameters<typeof t>[0])}: ${node.title}`}
    >
      {!inGlobal && (node.type === "kanban" || node.type === "list" || node.type === "factory") ? (
        <NodeResizer
          minWidth={node.type === "factory" ? 560 : node.type === "kanban" ? 360 : 260}
          minHeight={node.type === "factory" ? 300 : node.type === "kanban" ? 260 : 220}
          isVisible={Boolean(selected)}
          lineClassName="polvResizeLine"
          handleClassName="polvResizeHandle"
          onResizeEnd={(_event, params) => {
            onResize(node.id, Math.round(params.width), Math.round(params.height));
          }}
        />
      ) : null}
      <Handle
        type="target"
        position={Position.Left}
        style={{
          opacity: 0,
          pointerEvents: "none",
          width: 1,
          height: 1,
          minWidth: 1,
          minHeight: 1,
          border: 0,
        }}
        isConnectable={false}
      />
      <Handle
        type="source"
        position={Position.Right}
        style={{
          opacity: 0,
          pointerEvents: "none",
          width: 1,
          height: 1,
          minWidth: 1,
          minHeight: 1,
          border: 0,
        }}
        isConnectable={false}
      />
      <div className="polvNodeInner">
        {inGlobal ? (
          <>
            <div className="polvNodeTop">
              <TypeKicker node={node} />
            </div>
            <div className="polvNodeTitle">{node.title}</div>
            {node.type === "task" || node.type === "session" || node.type === "approval" ? (
              <div className="polvNodeGlobalStatus">
                <StatusBadge node={node} />
              </div>
            ) : null}
          </>
        ) : (
          <>
            {node.type === "note" ? <NoteBody node={node} /> : null}
            {node.type === "document" ? <DocumentBody node={node} /> : null}
            {node.type === "context" ? <ContextBody node={node} lookup={lookup} /> : null}
            {node.type === "session" ? <SessionBody node={node} /> : null}
            {node.type === "task" ? <TaskBody node={node} /> : null}
            {node.type === "approval" ? <ApprovalBody node={node} /> : null}
            {node.type === "artifact" ? <ArtifactBody node={node} /> : null}
            {node.type === "factory" ? <FactoryNodeBody node={node} compact={inGlobal} /> : null}
            {node.type === "kanban" ? (
              <KanbanContainer node={node} lookup={lookup} onOpenNode={onOpenNode} />
            ) : null}
            {node.type === "list" ? (
              <ListContainer node={node} lookup={lookup} onOpenNode={onOpenNode} />
            ) : null}
          </>
        )}
      </div>
      <button
        type="button"
        className="polvExpandBtn nodrag nopan"
        aria-label={
          node.type === "task"
            ? t("node.openRoom", { title: node.title })
            : node.type === "factory"
              ? t("factory.openRoomFull")
              : node.type === "kanban"
                ? t("node.expandKanban", { title: node.title })
                : node.type === "list"
                  ? t("node.expandList", { title: node.title })
                  : t("node.openDetails", { title: node.title })
        }
        onClick={(e) => {
          e.stopPropagation();
          onOpen(node, e);
        }}
      >
        <Icon name="expand" size={12} />
      </button>
    </div>
  );
}

export function BoardNodeView({ data }: NodeProps) {
  const {
    board,
    boardIndex,
    nodeCount,
    inBoardView,
    impedimentCount,
    liveSessionCount,
    onOpenBoard,
    onEditBoard,
    onDeleteBoard,
  } = data as unknown as BoardNodeData;
  const indexLabel = t("board.number", { v0: String(boardIndex).padStart(2, "0") });
  return (
    <div
      className={`polvBoardFrame ${inBoardView ? "polvBoardFrameInView" : "polvBoardFrameGlobal"}`}
      style={{ width: "100%", height: "100%" }}
    >
      <div className="polvBoardHead">
        <BoardBadge board={board} size={inBoardView ? "md" : "lg"} className="polvBoardIcon" />
        <div className="polvBoardTitleWrap">
          <div className="polvBoardKicker">
            <span className="kind">{board.kind || t("ui.board.8fc123")} ·</span>{" "}
            <span>{indexLabel}</span>
          </div>
          <h2
            className="polvBoardTitle polvBoardTitleOpen"
            title={t("board.open")}
            onDoubleClick={(event) => {
              event.stopPropagation();
              onOpenBoard(board.id);
            }}
          >
            {board.name}
          </h2>
          <div className="polvBoardDesc">{board.desc}</div>
          {!inBoardView ? (
            <div className="polvBoardMeta">
              <span>{t("board.nodesCount", { count: nodeCount })}</span>
              {liveSessionCount > 0 ? (
                <span>{t("board.liveSessions", { count: liveSessionCount })}</span>
              ) : null}
              {impedimentCount > 0 ? (
                <span>{t("board.impedimentCount", { count: impedimentCount })}</span>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="polvBoardActions nodrag">
          {!inBoardView ? (
            <button
              type="button"
              className="btn secondary sm nodrag"
              onClick={() => onOpenBoard(board.id)}
            >
              {t("board.open")}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn ghost sm nodrag boardEditBtn"
                aria-label={`${t("board.edit")} ${board.name}`}
                title={t("board.edit")}
                onClick={() => onEditBoard(board.id)}
              >
                <Icon name="pencil" size={16} />
              </button>
              <button
                type="button"
                className="btn ghost sm nodrag boardDelBtn"
                aria-label={`${t("board.delete")} ${board.name}`}
                title={t("board.delete")}
                onClick={() => onDeleteBoard(board.id)}
              >
                <Icon name="trash" size={16} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function RoadmapBoardNodeView({ data }: NodeProps) {
  const {
    board,
    nodes,
    visibleIds,
    inBoardView,
    onOpenBoard,
    onEditBoard,
    onDeleteBoard,
    onOpenPhase,
    onAddDeliverable,
    onMoveDeliverable,
  } = data as unknown as RoadmapNodeData;
  const phases = board.phases ?? [];
  return (
    <div
      className={`polvBoardFrame ${inBoardView ? "polvBoardFrameInView" : "polvBoardFrameGlobal"}`}
      style={{ width: "100%", height: "100%" }}
    >
      <div className="polvBoardHead">
        <BoardBadge board={board} size={inBoardView ? "md" : "lg"} className="polvBoardIcon" />
        <div className="polvBoardTitleWrap">
          <div className="polvBoardKicker">
            <span className="kind">{board.kind || t("ui.template")} ·</span>{" "}
            <span>{t("board.roadmapKicker")}</span>
          </div>
          <h2
            className="polvBoardTitle polvBoardTitleOpen"
            title={t("board.open")}
            onDoubleClick={(event) => {
              event.stopPropagation();
              onOpenBoard(board.id);
            }}
          >
            {board.name}
          </h2>
          <div className="polvBoardDesc">{board.desc}</div>
          {!inBoardView ? (
            <div className="polvBoardMeta">
              <span>
                {phases.length} {t("ui.fases.7db968")}
              </span>
              <span>
                {phases.reduce(
                  (sum, p) =>
                    sum +
                    Object.values(nodes).filter(
                      (n) => n?.board === "phase" && n.phase === p.id && n.type === "task",
                    ).length,
                  0,
                )}{" "}
                {t("ui.entregaveis")}
              </span>
              <span>
                {phases.reduce(
                  (sum, p) =>
                    sum +
                    Object.values(nodes).filter(
                      (n) =>
                        n?.board === "phase" &&
                        n.phase === p.id &&
                        n.type === "task" &&
                        n.impediment,
                    ).length,
                  0,
                )}{" "}
                {t("ui.impedimentos")}
              </span>
            </div>
          ) : null}
        </div>
        <div className="polvBoardActions nodrag">
          {!inBoardView ? (
            <button
              type="button"
              className="btn secondary sm nodrag"
              onClick={() => onOpenBoard(board.id)}
            >
              {t("board.open")}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn ghost sm nodrag boardEditBtn"
                aria-label={`${t("board.edit")} ${board.name}`}
                title={t("board.edit")}
                onClick={() => onEditBoard(board.id)}
              >
                <Icon name="pencil" size={16} />
              </button>
              <button
                type="button"
                className="btn ghost sm nodrag boardDelBtn"
                aria-label={`${t("board.delete")} ${board.name}`}
                title={t("board.delete")}
                onClick={() => onDeleteBoard(board.id)}
              >
                <Icon name="trash" size={16} />
              </button>
            </>
          )}
        </div>
      </div>
      <div className="polvRoadmapPhases">
        {phases.map((phase) => {
          const allPhaseNodes = Object.values(nodes).filter((n): n is PolvNode =>
            Boolean(n && n.board === "phase" && n.phase === phase.id),
          );
          const phaseNodes = allPhaseNodes.filter((n) => !visibleIds || visibleIds.has(n.id));
          const tasks = phaseNodes.filter((n) => n.type === "task");
          const accepted = tasks.filter((n) => n.state === "done").length;
          const blocked = tasks.filter((n) => n.impediment).length;
          const notes = allPhaseNodes.filter((n) => n.type === "note");
          return (
            <section
              className="polvRoadmapPhase"
              key={phase.id}
              aria-label={phase.name}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes("application/x-polv-task")) e.preventDefault();
              }}
              onDrop={(e) => {
                const nodeId = e.dataTransfer.getData("application/x-polv-task");
                if (nodeId) {
                  e.preventDefault();
                  onMoveDeliverable(nodeId, phase.id);
                }
              }}
            >
              <div className="phaseLabel">
                <Icon name="flag" size={16} /> {phase.label}
              </div>
              <h3 className="phaseName">{phase.name}</h3>
              <div className="phaseGoal">{phase.goal}</div>
              <div className="phaseProg">
                <span className="phaseBars" aria-hidden="true">
                  {tasks.map((task) => (
                    <i className={task.state === "done" ? "on" : ""} key={task.id} />
                  ))}
                </span>
                <span className="phaseProgText">
                  {t("ui.v0-de-v1-aceitas", { v0: accepted, v1: tasks.length })}
                </span>
              </div>
              {blocked ? (
                <span className="phaseBlocked">
                  <Icon name="alert" size={16} /> {t("ui.v0-impedido-s", { v0: blocked })}
                </span>
              ) : null}
              <ul className="phaseTasks">
                {tasks.map((task) => (
                  <li
                    className="phaseTask"
                    key={task.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-polv-task", task.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                  >
                    <StatusBadge node={task} />
                    <span className="phaseTaskTitle">{task.title}</span>
                    {task.impediment ? (
                      <span className="phaseTaskImpediment">
                        {t("task.blocked")} · {task.impediment}
                      </span>
                    ) : null}
                    <TagsPreview tags={task.tags ?? []} />
                  </li>
                ))}
              </ul>
              {notes[0] ? (
                <div className="phaseNote">
                  <span className="phaseNoteLabel">
                    <Icon name="note" size={14} /> {t("ui.nota-da-fase")}
                  </span>
                  <strong>{notes[0].title}</strong>
                  <p>{notes[0].text}</p>
                </div>
              ) : null}
              <div className="phaseFoot">
                <button type="button" className="nodrag" onClick={() => onAddDeliverable(phase.id)}>
                  <Icon name="plus" size={16} /> {t("ui.entregavel")}
                </button>
                <button type="button" className="nodrag" onClick={() => onOpenPhase(phase.id)}>
                  {t("ui.abrir-canvas")} <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function PhaseBoardNodeView({ data }: NodeProps) {
  const { phase, parentBoard } = data as unknown as PhaseNodeData;
  return (
    <div
      className="polvBoardFrame polvBoardFrameInView phaseFrame"
      style={{ width: "100%", height: "100%" }}
    >
      <div className="polvBoardHead">
        <BoardBadge board={parentBoard} size="md" className="polvBoardIcon" />
        <div className="polvBoardTitleWrap">
          <div className="polvBoardKicker">
            <span className="kind">{parentBoard.name}</span>
            <span>{phase.label}</span>
          </div>
          <h2 className="polvBoardTitle">{phase.name}</h2>
          <div className="polvBoardDesc">{phase.goal}</div>
        </div>
      </div>
    </div>
  );
}

const REL_STYLE: Record<RelationType, { color: string; dash?: string; arrow: boolean }> = {
  context: { color: "var(--lq-info-text)", dash: "7 6", arrow: true },
  reference: { color: "var(--lq-text-muted)", dash: "2 5", arrow: false },
  depends: { color: "var(--lq-danger-text)", arrow: true },
  produces: { color: "var(--lq-text)", arrow: true },
  evaluates: { color: "var(--lq-warning-text)", dash: "5 5", arrow: true },
  related: { color: "var(--lq-text-muted)", dash: "2 5", arrow: false },
};

export type PolvEdgeData = { relation: RelationType } & Record<string, unknown>;

export function RelationEdgeView({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}: EdgeProps<Edge<PolvEdgeData>>) {
  const relation = (data?.relation ?? "related") as RelationType;
  const style = REL_STYLE[relation] ?? REL_STYLE.related;
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={style.arrow ? markerEnd : undefined}
        style={{ stroke: style.color, strokeWidth: 1.4, strokeDasharray: style.dash }}
      />
      <EdgeLabelRenderer>
        <div
          className="polvEdgeLabel"
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
          }}
        >
          {REL_LABEL[relation]}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const NODE_TYPES_MAP = {
  polvNode: PolvNodeView,
  board: BoardNodeView,
  roadmapBoard: RoadmapBoardNodeView,
  phaseBoard: PhaseBoardNodeView,
};

export const EDGE_TYPES_MAP = {
  polvRelation: RelationEdgeView,
};

export const RELATION_FILTER_ORDER = REL_ORDER;

export type { NodeType };
