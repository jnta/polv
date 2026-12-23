import * as Select from "@radix-ui/react-select";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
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
  const [tab, setTab] = useState<"all" | "contexts" | "sessions">("all");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const boardOptions = useMemo(
    () =>
      snapshot ? boardFilterOptions(snapshot) : [{ value: "all", label: t("ui.todos-os-boards") }],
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
  const contextsShown = tab === "sessions" ? [] : visibleContexts;
  const sessionsShown = tab === "contexts" ? [] : visibleSessions;
  const itemCount =
    tab === "contexts"
      ? visibleContexts.length
      : tab === "sessions"
        ? visibleSessions.length
        : visibleContexts.length + visibleSessions.length;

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
    return t("ui.v0-v1-v2-tokens-v-v3-v4", {
      v0: items.length,
      v1: items.length === 1 ? t("ui.fonte") : t("ui.fontes"),
      v2: tokens,
      v3: node.version,
      v4: boardLabel(node, snapshot),
    });
  };

  const metaForSession = (node: PolvNode) => {
    const items = activeContextItems(node, snapshot);
    const tokens = items.reduce((sum, n) => sum + (n.tokens || 0), 0);
    return t("ui.v0-v1-v2-tokens", {
      v0: items.length,
      v1: items.length === 1 ? t("ui.fonte") : t("ui.fontes"),
      v2: tokens,
    });
  };

  return (
    <main className={styles.page} aria-label={t("shell.memory")}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <div className={styles.titleRow}>
            <h1 ref={headingRef} tabIndex={-1} data-memory-heading>
              {t("ui.memoria")}
            </h1>
            <div className={styles.stats}>
              {[
                t(contexts.length === 1 ? "memory.contextOne" : "memory.contextMany", {
                  count: contexts.length,
                }),
                t(sessions.length === 1 ? "memory.sessionOne" : "memory.sessionMany", {
                  count: sessions.length,
                }),
                t(snapshotCount === 1 ? "memory.snapshotOne" : "memory.snapshotMany", {
                  count: snapshotCount,
                }),
              ].join(" · ")}
            </div>
          </div>
        </header>

        <fieldset className={styles.filters} aria-label={t("ui.filtros-da-memoria")}>
          <div className={styles.searchWrap}>
            <Icon name="search" size={16} />
            <input
              ref={searchRef}
              className={styles.search}
              type="search"
              placeholder={t("ui.filtrar-por-titulo-tag-ou-fonte")}
              aria-label={t("ui.filtrar-contextos-e-sessoes")}
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className={styles.boardWrap}>
            <BoardSelect
              label={t("ui.filtrar-memoria-por-board")}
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
            />{" "}
            {t("ui.so-sessoes-com-snapshot")}
          </label>
          <button
            type="button"
            className={styles.clear}
            disabled={!filtersOn}
            onClick={clearFilters}
          >
            {t("ui.limpar-filtros")}
          </button>
        </fieldset>

        <div className={styles.tabsRow}>
          <div className={styles.tabs} role="tablist" aria-label={t("memory.tabsLabel")}>
            {(
              [
                ["all", t("ui.tudo"), visibleContexts.length + visibleSessions.length],
                ["contexts", t("memory.tabContexts"), visibleContexts.length],
                ["sessions", t("memory.tabSessions"), visibleSessions.length],
              ] as Array<["all" | "contexts" | "sessions", string, number]>
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`${styles.tab} ${tab === key ? styles.tabActive : ""}`}
                onClick={() => setTab(key)}
              >
                {label} <span className={styles.tabCount}>{count}</span>
              </button>
            ))}
          </div>
          <span className={styles.itemsCount}>
            {t(itemCount === 1 ? "memory.itemOne" : "memory.itemMany", { count: itemCount })}
          </span>
        </div>

        {!hasAny ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Icon name="book" size={22} />
            </span>
            <h2>{t("ui.sua-memoria-comeca-com-o-primeiro-contex")}</h2>
            <p>{t("ui.crie-um-contexto-a-partir-de-nodes-selec")}</p>
            <div className={styles.emptyActions}>
              <button type="button" className="btn primary" onClick={() => setView("global")}>
                <Icon name="layers" size={15} /> {t("shell.skipToCanvas")}
              </button>
            </div>
          </div>
        ) : visibleContexts.length === 0 &&
          visibleSessions.length === 0 &&
          (tab === "all" ||
            (tab === "contexts" && visibleContexts.length === 0) ||
            (tab === "sessions" && visibleSessions.length === 0)) ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Icon name="search" size={22} />
            </span>
            <h2>
              {onlySnapshot && query.trim() === "" && board === "all"
                ? t("ui.nenhuma-sessao-com-snapshot-ainda")
                : t("ui.nenhum-resultado-com-estes-filtros")}
            </h2>
            <p>
              {onlySnapshot && query.trim() === "" && board === "all"
                ? t("ui.envie-uma-mensagem-em-uma-sessao-para-fi")
                : t("ui.ajuste-a-busca-ou-o-board-para-encontrar")}
            </p>
            <div className={styles.emptyActions}>
              {filtersOn ? (
                <button type="button" className="btn secondary" onClick={clearFilters}>
                  {t("ui.limpar-filtros")}
                </button>
              ) : null}
              <button type="button" className="btn primary" onClick={() => setView("global")}>
                <Icon name="layers" size={15} /> {t("shell.skipToCanvas")}
              </button>
            </div>
          </div>
        ) : itemCount === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Icon name="search" size={22} />
            </span>
            <h2>{t("ui.nenhum-resultado-com-estes-filtros")}</h2>
            <p>{t("ui.ajuste-a-busca-ou-o-board-para-encontrar")}</p>
            <div className={styles.emptyActions}>
              <button type="button" className="btn secondary" onClick={clearFilters}>
                {t("ui.limpar-filtros")}
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.list}>
            {contextsShown.length > 0 ? (
              <section className={styles.section} aria-labelledby="memCtxTitle">
                <div className={styles.sectionHead}>
                  <h2 id="memCtxTitle">{t("ui.contextos-reutilizaveis")}</h2>
                  <span>
                    {t(contextsShown.length === 1 ? "memory.contextOne" : "memory.contextMany", {
                      count: contextsShown.length,
                    })}
                  </span>
                </div>
                {contextsShown.map((node) => (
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
                      <button type="button" className="btn ghost sm" onClick={() => openNode(node)}>
                        <Icon name="arrowUpRight" size={14} /> {t("ui.abrir-contexto")}
                      </button>
                      <button
                        type="button"
                        className="btn primary sm"
                        onClick={() => {
                          const refs = (node.refs ?? []).filter((id) =>
                            snapshot.nodes.some((n) => n.id === id),
                          );
                          openNewSession({
                            step: 2,
                            scope: scopeOfNode(node),
                            contextIds: refs,
                            suggestedTitle: t("ui.sessao-v0", {
                              v0: node.title.replace(/^Contexto · /, ""),
                            }),
                          });
                        }}
                      >
                        <Icon name="sparkle" size={14} /> {t("ui.nova-sessao-com-contexto")}
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            ) : null}

            {sessionsShown.length > 0 ? (
              <section className={styles.section} aria-labelledby="memSessTitle">
                <div className={styles.sectionHead}>
                  <h2 id="memSessTitle">{t("ui.sessoes-e-snapshots")}</h2>
                  <span>
                    {t(sessionsShown.length === 1 ? "memory.sessionOne" : "memory.sessionMany", {
                      count: sessionsShown.length,
                    })}
                  </span>
                </div>
                {sessionsShown.map((node) => (
                  <div className={styles.row} key={node.id}>
                    <span className={styles.icon} aria-hidden="true">
                      <Icon name="sparkle" size={16} />
                    </span>
                    <div className={styles.txt}>
                      <strong>{node.title}</strong>
                      <span className={styles.meta}>
                        {node.agent || t("ui.agente")} · {metaForSession(node)} ·{" "}
                        {node.snapshot ? (
                          <span className={styles.snapOn}>
                            {t("ui.snapshot-ativo")}
                            {Object.keys(node.snapshot).length})
                          </span>
                        ) : (
                          t("ui.sem-snapshot")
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
                      <button type="button" className="btn ghost sm" onClick={() => openNode(node)}>
                        <Icon name="arrowUpRight" size={14} /> {t("ui.abrir-sessao")}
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
