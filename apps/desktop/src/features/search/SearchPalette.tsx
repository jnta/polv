import * as Dialog from "@radix-ui/react-dialog";
import * as Select from "@radix-ui/react-select";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { invoke } from "../../lib/ipc";
import { NODE_ICON, NODE_LABEL, type NodeType, type PolvNode } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import styles from "./SearchPalette.module.css";
import {
  boardFilterOptions,
  buildSnippet,
  clearSearchRecents,
  filterSearchResults,
  getSearchRecents,
  resultMeta,
  saveSearchRecent,
} from "./search";

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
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

export function SearchPalette() {
  const open = useWorkspace((s) => s.searchOpen);
  const seed = useWorkspace((s) => s.searchSeed);
  const snapshot = useWorkspace((s) => s.snapshot);
  const closeSearch = useWorkspace((s) => s.closeSearch);
  const setFocusId = useWorkspace((s) => s.setFocusId);
  const setRoomTaskId = useWorkspace((s) => s.setRoomTaskId);
  const selectNodes = useWorkspace((s) => s.selectNodes);

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [boardFilter, setBoardFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const [recents, setRecents] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // reset state when palette opens
  useEffect(() => {
    if (!open) return;
    setQuery(seed);
    setTypeFilter("all");
    setBoardFilter("all");
    setSelectedIndex(0);
    setError(null);
    setIds([]);
    setRecents(getSearchRecents());
  }, [open, seed]);

  useEffect(() => {
    if (!open) return;
    void retryKey;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      invoke<{ ids: string[] }>("workspace_search", { query: query.trim() })
        .then((res) => {
          if (cancelled) return;
          setIds(Array.isArray(res.ids) ? res.ids : []);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : "Falha na busca local.");
          setLoading(false);
        });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, retryKey]);

  const results = useMemo(() => {
    if (!snapshot) return [];
    return filterSearchResults(ids, snapshot, typeFilter, boardFilter);
  }, [ids, snapshot, typeFilter, boardFilter]);

  useEffect(() => {
    setSelectedIndex((idx) => Math.min(Math.max(idx, 0), Math.max(results.length - 1, 0)));
  }, [results.length]);

  const boardOptions = useMemo(
    () => (snapshot ? boardFilterOptions(snapshot) : [{ value: "all", label: "Todos os boards" }]),
    [snapshot],
  );
  const typeOptions = useMemo(() => {
    const present = new Set<NodeType>();
    for (const node of snapshot?.nodes ?? []) present.add(node.type);
    const ordered = Object.keys(NODE_LABEL).filter((t) => present.has(t as NodeType));
    return [
      { value: "all", label: "Todos os tipos" },
      ...ordered.map((t) => ({ value: t, label: NODE_LABEL[t as NodeType] })),
    ];
  }, [snapshot]);

  const openNode = useCallback(
    (node: PolvNode) => {
      const trimmed = query.trim();
      if (trimmed) {
        setRecents(saveSearchRecent(trimmed));
      } else {
        setRecents(getSearchRecents());
      }
      selectNodes([node.id]);
      closeSearch();
      if (node.type === "task") setRoomTaskId(node.id);
      else setFocusId(node.id);
    },
    [query, selectNodes, closeSearch, setRoomTaskId, setFocusId],
  );

  const clearFilters = useCallback(() => {
    setQuery("");
    setTypeFilter("all");
    setBoardFilter("all");
    setSelectedIndex(0);
    setError(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (results.length) setSelectedIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length) setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const chosen = results[selectedIndex];
      if (chosen) openNode(chosen);
    } else if (event.key === "Home") {
      event.preventDefault();
      setSelectedIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setSelectedIndex(Math.max(results.length - 1, 0));
    }
  }

  const activeId = results.length ? `search-opt-${selectedIndex}` : undefined;
  const hasNodes = Boolean(snapshot && snapshot.nodes.length > 0);
  const filtersOn = typeFilter !== "all" || boardFilter !== "all" || query.trim() !== "";

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (!next ? closeSearch() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className={styles.dialog}
          aria-labelledby="searchTitle"
          aria-describedby="searchDesc"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
            inputRef.current?.select();
          }}
        >
          <div className={styles.head}>
            <div>
              <Dialog.Title id="searchTitle" asChild>
                <h2>Buscar nodes</h2>
              </Dialog.Title>
              <Dialog.Description id="searchDesc">
                Busca local em título, texto e tags. Filtre por tipo ou board.
              </Dialog.Description>
            </div>
            <button type="button" className="iconBtn" aria-label="Fechar" onClick={closeSearch}>
              <Icon name="close" size={17} />
            </button>
          </div>
          <div className={styles.body}>
            <input
              ref={inputRef}
              className={styles.input}
              type="search"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-haspopup="listbox"
              aria-controls="searchResults"
              aria-activedescendant={activeId}
              aria-label="Buscar nodes"
              placeholder="Buscar por título, texto ou tag…"
              autoComplete="off"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelectedIndex(0);
              }}
              onKeyDown={onInputKeyDown}
            />
            <div className={styles.filters}>
              <FilterSelect
                label="Filtrar busca por tipo"
                value={typeFilter}
                onChange={(value) => {
                  setTypeFilter(value);
                  setSelectedIndex(0);
                }}
                options={typeOptions}
              />
              <FilterSelect
                label="Filtrar busca por board"
                value={boardFilter}
                onChange={(value) => {
                  setBoardFilter(value);
                  setSelectedIndex(0);
                }}
                options={boardOptions}
              />
              <span className={styles.count} role="status" aria-live="polite">
                {loading
                  ? "Buscando…"
                  : error
                    ? "Erro na busca"
                    : `${results.length} ${results.length === 1 ? "node" : "nodes"}`}
              </span>
            </div>

            {query.trim() === "" && recents.length > 0 ? (
              <div className={styles.recents}>
                <span className={styles.recentsLabel}>Buscas recentes</span>
                {recents.map((recent) => (
                  <button
                    key={recent}
                    type="button"
                    className={styles.recentChip}
                    onClick={() => {
                      setQuery(recent);
                      setSelectedIndex(0);
                      inputRef.current?.focus();
                    }}
                  >
                    <Icon name="clock" size={13} />
                    {recent}
                  </button>
                ))}
                <button
                  type="button"
                  className={styles.clearRecents}
                  onClick={() => {
                    clearSearchRecents();
                    setRecents([]);
                    inputRef.current?.focus();
                  }}
                >
                  Limpar
                </button>
              </div>
            ) : null}

            <div
              id="searchResults"
              className={styles.results}
              role="listbox"
              aria-label="Resultados da busca"
              aria-busy={loading}
              tabIndex={-1}
            >
              {loading ? (
                <>
                  <div className={styles.status} role="status">
                    <span className={styles.spinner} aria-hidden="true" />
                    Buscando em títulos, textos e tags…
                  </div>
                  {[0, 1, 2].map((i) => (
                    <div className={styles.skeletonRow} key={i} aria-hidden="true">
                      <span className={styles.skeletonIcon} />
                      <span style={{ flex: 1, display: "grid", gap: 6 }}>
                        <span className={styles.skeletonLine} style={{ width: "62%" }} />
                        <span className={styles.skeletonLine} style={{ width: "38%" }} />
                      </span>
                    </div>
                  ))}
                </>
              ) : error ? (
                <div className={styles.error} role="alert">
                  <Icon name="alert" size={15} />
                  <div className={styles.errorText}>
                    <strong>Não foi possível buscar agora.</strong>
                    <span>O índice local não respondeu. Seus dados continuam no dispositivo.</span>
                  </div>
                  <div className={styles.errorActions}>
                    <button
                      type="button"
                      className="btn secondary sm"
                      onClick={() => setRetryKey((k) => k + 1)}
                    >
                      <Icon name="refresh" size={13} />
                      Tentar de novo
                    </button>
                    {filtersOn ? (
                      <button type="button" className="btn ghost sm" onClick={clearFilters}>
                        Limpar filtros
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : !hasNodes ? (
                <div className={styles.empty}>
                  <span className={styles.status}>
                    <Icon name="search" size={18} />
                  </span>
                  <strong>Nenhum node no workspace</strong>
                  <p>Crie um board e adicione uma nota para começar a buscar.</p>
                </div>
              ) : results.length === 0 ? (
                <div className={styles.empty}>
                  <span className={styles.status}>
                    <Icon name="search" size={18} />
                  </span>
                  <strong>Nenhum node encontrado</strong>
                  <p>
                    {query.trim()
                      ? `Nada corresponde a “${query.trim()}”${typeFilter !== "all" || boardFilter !== "all" ? " com os filtros atuais" : ""}. Tente outro termo ou verifique a grafia.`
                      : "Nenhum node corresponde aos filtros atuais."}
                  </p>
                  <div className={styles.emptyActions}>
                    {filtersOn ? (
                      <button type="button" className="btn secondary sm" onClick={clearFilters}>
                        Limpar filtros
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : snapshot ? (
                results.map((node, index) => {
                  const snippet = buildSnippet(node, snapshot, query);
                  return (
                    <button
                      key={node.id}
                      id={`search-opt-${index}`}
                      type="button"
                      role="option"
                      aria-selected={index === selectedIndex}
                      tabIndex={-1}
                      className={styles.option}
                      onMouseEnter={() => setSelectedIndex(index)}
                      onClick={() => openNode(node)}
                    >
                      <span className="resultIcon">
                        <Icon name={NODE_ICON[node.type]} size={15} />
                      </span>
                      <span className={styles.optionText}>
                        <strong className={styles.optionTitle}>{node.title}</strong>
                        <span className={styles.optionMeta}>{resultMeta(node, snapshot)}</span>
                        {snippet ? (
                          <span className={styles.snippet}>
                            {snippet.before}
                            <mark>{snippet.match}</mark>
                            {snippet.after}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })
              ) : null}
            </div>

            <div className={styles.hints} aria-hidden="true">
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd> navegar
              </span>
              <span>
                <kbd>Enter</kbd> abrir
              </span>
              <span>
                <kbd>Esc</kbd> fechar
              </span>
              <span>
                <kbd>Ctrl</kbd>
                <kbd>K</kbd> abrir a busca
              </span>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
