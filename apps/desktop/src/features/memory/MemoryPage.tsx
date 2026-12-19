import * as Select from "@radix-ui/react-select";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { NODE_ICON, type PolvNode, type WorkspaceSnapshot } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import { boardFilterOptions, boardLabel, normalizeSearch, scopeOfNode } from "../search/search";
import styles from "./MemoryPage.module.css";

function BoardSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger className={styles.selectTrigger} aria-label={label}>
        <Select.Value />
        <Select.Icon>
          <Icon name="chevronDown" size={13} />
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

function activeContextItems(node: PolvNode, snapshot: WorkspaceSnapshot): PolvNode[] {
  if (node.type === "context") {
    return (node.refs ?? [])
      .map((id) => snapshot.nodes.find((n) => n.id === id))
      .filter((n): n is PolvNode => Boolean(n));
  }
  const excluded = new Set(node.excludedContext ?? []);
  return (node.context ?? [])
    .filter((id) => !excluded.has(id))
    .map((id) => snapshot.nodes.find((n) => n.id === id))
    .filter((n): n is PolvNode => Boolean(n));
}

function memoryMatch(
  node: PolvNode,
  snapshot: WorkspaceSnapshot,
  query: string,
  board: string,
): boolean {
  if (board !== "all" && scopeOfNode(node) !== board) return false;
  const q = normalizeSearch(query).trim();
  if (!q) return true;
  const refTitles =
    node.type === "context"
      ? (node.refs ?? [])
          .map((id) => snapshot.nodes.find((n) => n.id === id)?.title ?? "")
          .join(" ")
      : "";
  const messageTexts =
    node.type === "session"
      ? (node.messages ?? [])
          .slice(-3)
          .map((m) => m.text)
          .join(" ")
      : "";
  const blob = [
    node.title,
    (node.tags ?? []).join(" "),
    node.agent ?? "",
    refTitles,
    messageTexts,
  ].join(" ");
  return normalizeSearch(blob).includes(q);
}

export function MemoryPage() {
  const snapshot = useWorkspace((s) => s.snapshot);
  const setView = useWorkspace((s) => s.setView);
  const setFocusId = useWorkspace((s) => s.setFocusId);
  const openNewSession = useWorkspace((s) => s.openNewSession);
  const [query, setQuery] = useState("");
  const [board, setBoard] = useState("all");
  const [onlySnapshot, setOnlySnapshot] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const boardOptions = useMemo(
    () => (snapshot ? boardFilterOptions(snapshot) : [{ value: "all", label: "Todos os boards" }]),
    [snapshot],
  );

  if (!snapshot) return null;

  const contexts = snapshot.nodes.filter((n) => n.type === "context");
  const sessions = snapshot.nodes.filter((n) => n.type === "session");
  const snapshotCount = sessions.filter((n) => n.snapshot).length;
  const hasAny = contexts.length > 0 || sessions.length > 0;
  const filtersOn = query.trim() !== "" || board !== "all" || onlySnapshot;

  const visibleContexts = onlySnapshot
    ? []
    : contexts.filter((n) => memoryMatch(n, snapshot, query, board));
  const visibleSessions = sessions.filter(
    (n) => (!onlySnapshot || Boolean(n.snapshot)) && memoryMatch(n, snapshot, query, board),
  );

  function openNode(node: PolvNode) {
    setFocusId(node.id);
  }

  function clearFilters() {
    setQuery("");
    setBoard("all");
    setOnlySnapshot(false);
    requestAnimationFrame(() => searchRef.current?.focus());
  }

  const metaForContext = (node: PolvNode) => {
    const items = activeContextItems(node, snapshot);
    const tokens = items.reduce((sum, n) => sum + (n.tokens || 0), 0);
    return `${items.length} ${items.length === 1 ? "fonte" : "fontes"} · ≈ ${tokens} tokens · v${node.version} · ${boardLabel(node, snapshot)}`;
  };

  const metaForSession = (node: PolvNode) => {
    const items = activeContextItems(node, snapshot);
    const tokens = items.reduce((sum, n) => sum + (n.tokens || 0), 0);
    return `${items.length} ${items.length === 1 ? "fonte" : "fontes"} · ≈ ${tokens} tokens`;
  };

  return (
    <main className={styles.page} aria-label="Memória de contextos">
      <div className={styles.inner}>
        <header className={styles.head}>
          <div>
            <h1 ref={headingRef} tabIndex={-1} data-memory-heading>
              Memória
            </h1>
            <p>
              Contextos reutilizáveis, sessões e snapshots deste workspace. Tudo é local e continua
              disponível offline.
            </p>
          </div>
          <div className={styles.stats}>
            <span>
              {contexts.length} {contexts.length === 1 ? "contexto" : "contextos"}
            </span>
            <span>
              {sessions.length} {sessions.length === 1 ? "sessão" : "sessões"}
            </span>
            <span>{snapshotCount} com snapshot</span>
          </div>
        </header>

        <fieldset className={`${styles.filters} groupReset`} aria-label="Filtros da memória">
          <div className={styles.searchWrap}>
            <Icon name="search" size={16} />
            <input
              ref={searchRef}
              className={styles.search}
              type="search"
              placeholder="Filtrar por título, tag ou fonte…"
              aria-label="Filtrar contextos e sessões"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className={styles.boardWrap}>
            <BoardSelect
              label="Filtrar memória por board"
              value={board}
              onChange={setBoard}
              options={boardOptions}
            />
          </div>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={onlySnapshot}
              onChange={(event) => setOnlySnapshot(event.target.checked)}
            />
            Só sessões com snapshot
          </label>
          <button
            type="button"
            className={styles.clear}
            disabled={!filtersOn}
            onClick={clearFilters}
          >
            Limpar filtros
          </button>
        </fieldset>

        {!hasAny ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Icon name="book" size={22} />
            </span>
            <h2>Sua memória começa com o primeiro contexto</h2>
            <p>
              Crie um Contexto a partir de nodes selecionados no canvas ou abra uma sessão de
              agente. Contextos e sessões aparecem aqui para reutilizar.
            </p>
            <div className={styles.emptyActions}>
              <button type="button" className="btn primary" onClick={() => setView("global")}>
                <Icon name="layers" size={15} />
                Ir para o canvas
              </button>
            </div>
          </div>
        ) : visibleContexts.length === 0 && visibleSessions.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Icon name="search" size={22} />
            </span>
            <h2>
              {onlySnapshot && query.trim() === "" && board === "all"
                ? "Nenhuma sessão com snapshot ainda"
                : "Nenhum resultado com estes filtros"}
            </h2>
            <p>
              {onlySnapshot && query.trim() === "" && board === "all"
                ? "Envie uma mensagem em uma sessão para fixar o primeiro snapshot."
                : "Ajuste a busca ou o board para encontrar contextos e sessões reutilizáveis."}
            </p>
            <div className={styles.emptyActions}>
              {filtersOn ? (
                <button type="button" className="btn secondary" onClick={clearFilters}>
                  Limpar filtros
                </button>
              ) : null}
              <button type="button" className="btn primary" onClick={() => setView("global")}>
                <Icon name="layers" size={15} />
                Ir para o canvas
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.list}>
            {!onlySnapshot && visibleContexts.length > 0 ? (
              <section className={styles.section} aria-labelledby="memCtxTitle">
                <div className={styles.sectionHead}>
                  <h2 id="memCtxTitle">Contextos reutilizáveis</h2>
                  <span>
                    {visibleContexts.length}{" "}
                    {visibleContexts.length === 1 ? "contexto" : "contextos"}
                  </span>
                </div>
                {visibleContexts.map((node) => (
                  <div className={styles.row} key={node.id}>
                    <span className={styles.icon} aria-hidden="true">
                      <Icon name={NODE_ICON[node.type]} size={16} />
                    </span>
                    <div className={styles.txt}>
                      <strong>{node.title}</strong>
                      <span className={styles.meta}>{metaForContext(node)}</span>
                      {(node.tags ?? []).length ? (
                        <div className={styles.tags}>
                          {(node.tags ?? []).map((tag) => (
                            <span className="tag" key={tag}>
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => openNode(node)}
                      >
                        <Icon name="arrowUpRight" size={14} />
                        Abrir contexto
                      </button>
                      <button
                        type="button"
                        className="btn primary"
                        onClick={() => {
                          const refs = (node.refs ?? []).filter((id) =>
                            snapshot.nodes.some((n) => n.id === id),
                          );
                          openNewSession({
                            step: 2,
                            scope: scopeOfNode(node),
                            contextIds: refs,
                            suggestedTitle: `Sessão · ${node.title.replace(/^Contexto · /, "")}`,
                          });
                        }}
                      >
                        <Icon name="sparkle" size={14} />
                        Nova sessão com contexto
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            ) : null}

            {visibleSessions.length > 0 ? (
              <section className={styles.section} aria-labelledby="memSessTitle">
                <div className={styles.sectionHead}>
                  <h2 id="memSessTitle">Sessões e snapshots</h2>
                  <span>
                    {visibleSessions.length} {visibleSessions.length === 1 ? "sessão" : "sessões"}
                  </span>
                </div>
                {visibleSessions.map((node) => (
                  <div className={styles.row} key={node.id}>
                    <span className={styles.icon} aria-hidden="true">
                      <Icon name="sparkle" size={16} />
                    </span>
                    <div className={styles.txt}>
                      <strong>{node.title}</strong>
                      <span className={styles.meta}>
                        {node.agent || "Agente"} · {metaForSession(node)} ·{" "}
                        {node.snapshot ? (
                          <span className={styles.snapOn}>
                            Snapshot ativo ({Object.keys(node.snapshot).length})
                          </span>
                        ) : (
                          "Sem snapshot"
                        )}{" "}
                        · v{node.version} · {boardLabel(node, snapshot)}
                      </span>
                      {(node.tags ?? []).length ? (
                        <div className={styles.tags}>
                          {(node.tags ?? []).map((tag) => (
                            <span className="tag" key={tag}>
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => openNode(node)}
                      >
                        <Icon name="arrowUpRight" size={14} />
                        Abrir sessão
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
}
