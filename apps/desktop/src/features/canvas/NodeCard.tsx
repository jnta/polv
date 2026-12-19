import type { Edge, EdgeProps, NodeProps } from "@xyflow/react";
import { BaseEdge, EdgeLabelRenderer, getBezierPath, Handle, Position } from "@xyflow/react";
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

export interface NodeLookup {
  [id: string]: PolvNode | undefined;
}

export type BoardNodeData = {
  board: Board;
  nodeCount: number;
  edgeCount: number;
  impedimentCount: number;
  inBoardView: boolean;
  onOpenBoard: (id: string) => void;
  onDeleteBoard: (id: string) => void;
};

export type RoadmapNodeData = {
  board: Board;
  nodes: NodeLookup;
  onOpenBoard: (id: string) => void;
  onDeleteBoard: (id: string) => void;
  onOpenPhase: (phaseId: string) => void;
  onAddDeliverable: (phaseId: string) => void;
};

export type PhaseNodeData = {
  phase: Phase;
  parentBoard: Board;
};

export type PolvNodeData = {
  node: PolvNode;
  lookup: NodeLookup;
  onOpen: (node: PolvNode, event?: React.MouseEvent) => void;
};

function TypeKicker({ node }: { node: PolvNode }) {
  const label = t(`nodeType.${node.type}` as Parameters<typeof t>[0]);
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
      <span className={`polvBadge state-${state}`}>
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
          ? "Ao vivo"
          : status === "failed"
            ? "Falha na rodada"
            : status === "closed"
              ? "Encerrada"
              : "Aguardando resposta"}
      </span>
    );
  }
  if (node.type === "approval") {
    const state = typeof node.state === "string" ? node.state : "pending";
    const label =
      state === "approved" ? "Aprovada" : state === "rejected" ? "Recusada" : "Aguardando decisão";
    return (
      <span className={`polvBadge approval-${state}`}>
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
      {tags.length > 3 ? <span className="tag">+{tags.length - 3}</span> : null}
    </span>
  );
}

function NoteBody({ node }: { node: PolvNode }) {
  return (
    <>
      <div className="polvNodeTitle serif" title={node.title}>
        {node.title}
      </div>
      {node.text ? <div className="polvNodeBody clamp3">{node.text}</div> : null}
      <div className="polvNodeMeta">
        <span>{node.source || "Nota"}</span>
        {node.tags?.length ? <TagsPreview tags={node.tags} /> : null}
      </div>
    </>
  );
}

function DocumentBody({ node }: { node: PolvNode }) {
  return (
    <>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      <div className="polvNodeSub">{node.meta || "Documento"}</div>
      {node.excerpt ? <div className="polvNodeBody clamp3">{node.excerpt}</div> : null}
      <TagsPreview tags={node.tags ?? []} />
    </>
  );
}

function ContextBody({ node, lookup }: { node: PolvNode; lookup: NodeLookup }) {
  const refs = (node.refs ?? []).map((id) => lookup[id]).filter(Boolean) as PolvNode[];
  return (
    <>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      <ul className="polvMiniList">
        {refs.slice(0, 3).map((ref) => (
          <li key={ref.id}>
            <span className="bullet" aria-hidden="true" />
            <span>{ref.title}</span>
          </li>
        ))}
      </ul>
      <div className="polvNodeMeta">
        <span>
          {refs.length} {refs.length === 1 ? "fonte" : "fontes"} · ≈ {node.tokens || 0} tokens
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
      <div className="polvNodeTitleRow">
        <div className="polvNodeTitle" title={node.title}>
          {node.title}
        </div>
        <StatusBadge node={node} />
      </div>
      <div className="polvSessionMsgs">
        {last.map((m, i) => (
          <div className={`polvMsg ${m.role}`} key={`${i}-${m.text.slice(0, 12)}`}>
            {m.text}
          </div>
        ))}
        {node.typing ? (
          <div className="polvMsg assistant streaming">{node.streamText || "…"}</div>
        ) : null}
      </div>
      <div className="polvComposer">
        <span>Pergunte ou peça uma mudança…</span>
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
      <div className="polvNodeTitleRow">
        <TypeKicker node={node} />
        <StatusBadge node={node} />
      </div>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      {node.impediment ? (
        <div className="polvImpediment">
          <Icon name="alert" size={11} />
          <span>Impedida · {node.impediment}</span>
        </div>
      ) : null}
      {node.goal ? <div className="polvNodeBody clamp2">{node.goal}</div> : null}
      <div className="polvTaskFoot">
        <span className="polvMetaMono">
          {checked} de {criteria.length} critérios
        </span>
        <span className="polvLinkLike">Abrir sala →</span>
      </div>
      <div className="polvNodeMeta">
        {node.needs ? (
          <span className="needsInline">
            <span className="needsDot" aria-hidden="true" />
            Precisa de você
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
      <div className="polvApprovalSeal" aria-hidden="true">
        <Icon name="shield" size={16} />
      </div>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      {node.desc ? <div className="polvNodeBody clamp3">{node.desc}</div> : null}
      <div className="polvNodeMeta">
        <span>Solicitado por {node.requester || "—"}</span>
      </div>
      <TagsPreview tags={node.tags ?? []} />
    </>
  );
}

function ArtifactBody({ node }: { node: PolvNode }) {
  return (
    <>
      <div className="polvArtifactPreview" aria-hidden="true">
        <div className="artifactMiniBar w60" />
        <div className="artifactMiniBar w40" />
        <div className="artifactMiniCard">Resumo do pedido</div>
        <div className="artifactMiniRow">
          <span>Frete</span>
          <strong>Antes de pagar</strong>
        </div>
      </div>
      <div className="polvNodeTitle" title={node.title}>
        {node.title}
      </div>
      <div className="polvNodeMeta">
        <span>{node.meta || "Artefato"}</span>
      </div>
      <TagsPreview tags={node.tags ?? []} />
    </>
  );
}

function KanbanBody({ node, lookup }: { node: PolvNode; lookup: NodeLookup }) {
  const columns = node.columns ?? [];
  return (
    <>
      <div className="polvContainerHead">
        <div className="polvNodeTitleRow">
          <TypeKicker node={node} />
          <span className="polvNodeSub">
            {columns.length} {columns.length === 1 ? "coluna" : "colunas"}
          </span>
        </div>
        <TagsPreview tags={node.tags ?? []} />
      </div>
      <div className="polvKanbanTitle">{node.title}</div>
      <div className="polvKanbanCols">
        {columns.map((col) => (
          <div className="polvKanbanCol" key={col.id}>
            <div className="polvKanbanColHead">
              <span>{col.title}</span>
              <span className="colCount">{col.refs.length}</span>
            </div>
            <div className="polvKanbanCards">
              {col.refs.map((id) => {
                const ref = lookup[id];
                return (
                  <div className="polvKanbanCard" key={id}>
                    <strong>{ref?.title ?? id}</strong>
                    <small>
                      {ref ? t(`nodeType.${ref.type}` as Parameters<typeof t>[0]) : "Node"}
                    </small>
                  </div>
                );
              })}
            </div>
            <button type="button" className="polvContainerAdd nodrag" tabIndex={-1}>
              + Card
            </button>
          </div>
        ))}
      </div>
      <div className="polvKanbanFoot">
        <button type="button" className="polvContainerAdd nodrag" tabIndex={-1}>
          + Nova coluna
        </button>
        <span className="polvMetaMono">Arraste cards ou use ← → para mover</span>
      </div>
    </>
  );
}

function ListBody({ node, lookup }: { node: PolvNode; lookup: NodeLookup }) {
  const items = node.items ?? [];
  const done = items.filter((i) => i.checked).length;
  return (
    <>
      <div className="polvContainerHead">
        <div className="polvNodeTitleRow">
          <TypeKicker node={node} />
          <span className="polvNodeSub">
            {done}/{items.length} itens
          </span>
        </div>
        <TagsPreview tags={node.tags ?? []} />
      </div>
      <div className="polvKanbanTitle">{node.title}</div>
      <div className="polvListRows">
        {items.slice(0, 6).map((item) => {
          const linked = item.nodeId ? lookup[item.nodeId] : null;
          return (
            <div className="polvListRow" key={item.id}>
              <span className={`polvCheckbox ${item.checked ? "checked" : ""}`} aria-hidden="true">
                {item.checked ? <Icon name="check" size={10} /> : null}
              </span>
              <span className="polvListRowText">{item.text || linked?.title || "Item"}</span>
              {linked ? (
                <span className="polvListType">
                  {t(`nodeType.${linked.type}` as Parameters<typeof t>[0])}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="polvListFoot">
        <span className="polvAddItem">Adicionar item…</span>
        <button type="button" className="polvLinkBtn nodrag" tabIndex={-1}>
          Vincular node
        </button>
      </div>
    </>
  );
}

export function PolvNodeView({ data, selected }: NodeProps) {
  const { node, lookup, onOpen } = data as unknown as PolvNodeData;
  const styleClass = `polvNode polvNode-${node.type} ${selected ? "selected" : ""}`;
  return (
    <div
      className={styleClass}
      data-node-id={node.id}
      style={{ width: "100%", height: "100%" }}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(node, e);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onOpen(node, e);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onOpen(node);
        }
      }}
      role="group"
      aria-label={`${t(`nodeType.${node.type}` as Parameters<typeof t>[0])}: ${node.title}`}
    >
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
        {node.type === "note" ? <NoteBody node={node} /> : null}
        {node.type === "document" ? <DocumentBody node={node} /> : null}
        {node.type === "context" ? <ContextBody node={node} lookup={lookup} /> : null}
        {node.type === "session" ? <SessionBody node={node} /> : null}
        {node.type === "task" ? <TaskBody node={node} /> : null}
        {node.type === "approval" ? <ApprovalBody node={node} /> : null}
        {node.type === "artifact" ? <ArtifactBody node={node} /> : null}
        {node.type === "kanban" ? <KanbanBody node={node} lookup={lookup} /> : null}
        {node.type === "list" ? <ListBody node={node} lookup={lookup} /> : null}
      </div>
      <button
        type="button"
        className="polvExpandBtn nodrag nopan"
        aria-label={
          node.type === "task"
            ? t("node.openRoom", { title: node.title })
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
  const { board, nodeCount, inBoardView, edgeCount, onOpenBoard, onDeleteBoard } =
    data as unknown as BoardNodeData;
  return (
    <div className="polvBoardFrame" style={{ width: "100%", height: "100%" }}>
      <div className="polvBoardHead">
        <div>
          <div className="polvBoardKicker">
            <span className={`boardLetter ${board.color}`}>{board.letter}</span>
            <span>{board.kind || "Board"} · Board</span>
          </div>
          <h2 className="polvBoardTitle">{board.name}</h2>
          <div className="polvBoardDesc">{board.desc}</div>
          <div className="polvBoardMeta">
            {t("board.nodesCount", { count: nodeCount })}
            {board.layout === "roadmap" ? ` · ${(board.phases ?? []).length} fases` : ""} ·{" "}
            {edgeCount} relações
          </div>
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
          ) : null}
          <button
            type="button"
            className="btn ghost sm nodrag"
            onClick={() => onDeleteBoard(board.id)}
          >
            <Icon name="trash" size={13} />
            {t("board.delete")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function RoadmapBoardNodeView({ data }: NodeProps) {
  const { board, nodes, onOpenBoard, onDeleteBoard, onOpenPhase, onAddDeliverable } =
    data as unknown as RoadmapNodeData;
  const phases = board.phases ?? [];
  return (
    <div className="polvBoardFrame" style={{ width: "100%", height: "100%" }}>
      <div className="polvBoardHead">
        <div>
          <div className="polvBoardKicker">
            <span className={`boardLetter ${board.color}`}>{board.letter}</span>
            <span>
              {board.kind || "Template"} · Roadmap de {phases.length} fases
            </span>
          </div>
          <h2 className="polvBoardTitle">{board.name}</h2>
          <div className="polvBoardDesc">{board.desc}</div>
          <div className="polvBoardMeta">
            {phases.length} fases ·{" "}
            {phases.reduce(
              (sum, p) =>
                sum +
                Object.values(nodes).filter(
                  (n) => n?.board === "phase" && n.phase === p.id && n.type === "task",
                ).length,
              0,
            )}{" "}
            entregáveis
          </div>
        </div>
        <div className="polvBoardActions nodrag">
          <button
            type="button"
            className="btn secondary sm nodrag"
            onClick={() => onOpenBoard(board.id)}
          >
            {t("board.open")}
          </button>
          <button
            type="button"
            className="btn ghost sm nodrag"
            onClick={() => onDeleteBoard(board.id)}
          >
            <Icon name="trash" size={13} />
            {t("board.delete")}
          </button>
        </div>
      </div>
      <div className="polvRoadmapPhases">
        {phases.map((phase) => {
          const phaseNodes = Object.values(nodes).filter((n): n is PolvNode =>
            Boolean(n && n.board === "phase" && n.phase === phase.id),
          );
          const tasks = phaseNodes.filter((n) => n.type === "task");
          const accepted = tasks.filter((n) => n.state === "done").length;
          const blocked = tasks.filter((n) => n.impediment).length;
          const notes = phaseNodes.filter((n) => n.type === "note");
          return (
            <section className="polvRoadmapPhase" key={phase.id} aria-label={phase.name}>
              <div className="phaseLabel">{phase.label}</div>
              <div className="phaseName">{phase.name}</div>
              <div className="phaseGoal">{phase.goal}</div>
              <div className="phaseMeta">
                <span>
                  {accepted}/{tasks.length} aceitos
                </span>
                <span className={blocked ? "dangerText" : ""}>{blocked} impedimentos</span>
                <span>{tasks.length + notes.length} nodes</span>
              </div>
              <div className="phaseTasks">
                {tasks.slice(0, 4).map((task) => (
                  <div className="phaseTask" key={task.id}>
                    <span className="phaseTaskTitle">{task.title}</span>
                    <span className={`phaseTaskState state-${task.state ?? "plan"}`}>
                      {TASK_STATE_LABEL[task.state ?? "plan"]}
                    </span>
                  </div>
                ))}
              </div>
              <div className="phaseFoot">
                <button
                  type="button"
                  className="btn ghost sm nodrag"
                  onClick={() => onOpenPhase(phase.id)}
                >
                  Abrir canvas
                </button>
                <button
                  type="button"
                  className="btn ghost sm nodrag"
                  onClick={() => onAddDeliverable(phase.id)}
                >
                  <Icon name="plus" size={12} />
                  Entregável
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
    <div className="polvBoardFrame phaseFrame" style={{ width: "100%", height: "100%" }}>
      <div className="polvBoardHead">
        <div>
          <div className="polvBoardKicker">
            <span className={`boardLetter ${parentBoard.color}`}>{parentBoard.letter}</span>
            <span>
              {parentBoard.name} · {phase.label}
            </span>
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
