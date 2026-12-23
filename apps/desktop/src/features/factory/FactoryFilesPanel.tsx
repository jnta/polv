import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
import { IpcError, invoke } from "../../lib/ipc";
import type {
  FactoryDetail,
  FactoryFileEntry,
  FactoryFileRead,
  FactoryFilesList,
  FactoryFileWrite,
  FactoryLineView,
} from "../../lib/types";
import { factoryFileDraftKey, useWorkspace } from "../../store/workspace";
import styles from "./FactoryFilesPanel.module.css";

export type PendingFactoryFile = {
  lineId: string;
  linePath: string;
  kind: "line" | "stage";
  stage?: string | null;
} | null;

function lineFactoryPath(linePath: string): string {
  return linePath === "." || linePath === "" ? "factory.yaml" : `${linePath}/factory.yaml`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const GROUP_ORDER = [
  "manifest",
  "exports",
  "line",
  "workers",
  "automations",
  "scorers",
  "runners",
  "webhooks",
  "benchmarks",
  "imports",
  "settings",
] as const;

function groupLabel(group: string): string {
  switch (group) {
    case "manifest":
      return t("factory.fileGroupManifest");
    case "exports":
      return t("factory.fileGroupExports");
    case "line":
      return t("factory.fileGroupLine");
    case "workers":
      return t("factory.fileGroupWorkers");
    case "automations":
      return t("factory.fileGroupAutomations");
    case "scorers":
      return t("factory.fileGroupScorers");
    case "runners":
      return t("factory.fileGroupRunners");
    case "webhooks":
      return t("factory.fileGroupWebhooks");
    case "benchmarks":
      return t("factory.fileGroupBenchmarks");
    case "imports":
      return t("factory.fileGroupImports");
    case "settings":
      return t("factory.fileGroupSettings");
    default:
      return group;
  }
}

function groupIcon(group: string): string {
  switch (group) {
    case "workers":
      return "sparkle";
    case "automations":
      return "clock";
    case "scorers":
      return "eye";
    case "runners":
      return "play";
    case "webhooks":
      return "send";
    case "benchmarks":
      return "activity";
    case "imports":
      return "link";
    case "settings":
      return "settings";
    default:
      return "file";
  }
}

export function FactoryFilesPanel({
  detail,
  activeLine,
  factoryId,
  selectedPath,
  onSelectPath,
  pendingFile,
  onPendingHandled,
  onBack,
  onDetailUpdated,
}: {
  detail: FactoryDetail;
  activeLine: FactoryLineView | null;
  factoryId: string;
  selectedPath: string;
  onSelectPath: (path: string) => void;
  pendingFile: PendingFactoryFile;
  onPendingHandled: () => void;
  onBack: () => void;
  onDetailUpdated: (detail: FactoryDetail) => void;
}) {
  const showToast = useWorkspace((s) => s.showToast);
  const openConfirm = useWorkspace((s) => s.openConfirm);
  const loadFactoryRegistry = useWorkspace((s) => s.loadFactoryRegistry);
  const drafts = useWorkspace((s) => s.factoryFileDrafts);
  const ensureDraft = useWorkspace((s) => s.ensureFactoryFileDraft);
  const editDraft = useWorkspace((s) => s.editFactoryFileDraft);
  const rebaseDraft = useWorkspace((s) => s.rebaseFactoryFileDraft);
  const reloadDraft = useWorkspace((s) => s.reloadFactoryFileDraft);

  const [entries, setEntries] = useState<FactoryFileEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(true);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [treeOpen, setTreeOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [focusStage, setFocusStage] = useState<{ path: string; stage: string } | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);
  const saveActionRef = useRef<() => void>(() => {});
  const selectedPathRef = useRef(selectedPath);
  selectedPathRef.current = selectedPath;

  const draftKey = selectedPath ? factoryFileDraftKey(factoryId, selectedPath) : "";
  const draft = draftKey ? (drafts[draftKey] ?? null) : null;
  const selectedEntry = entries.find((entry) => entry.path === selectedPath) ?? null;
  const displayName =
    selectedEntry?.displayPath ??
    (activeLine && selectedPath === lineFactoryPath(activeLine.path)
      ? "factory.yaml"
      : selectedPath);
  const dirty = Boolean(draft && draft.content !== draft.baseContent);

  const activeLineId = activeLine?.id ?? null;
  const visibleEntries = useMemo(
    () =>
      entries.filter(
        (entry) =>
          entry.lineId === null ||
          entry.lineId === undefined ||
          (activeLineId !== null && entry.lineId === activeLineId),
      ),
    [entries, activeLineId],
  );

  const grouped = useMemo(() => {
    const groups = new Map<string, FactoryFileEntry[]>();
    for (const group of GROUP_ORDER) {
      const list = visibleEntries.filter((entry) => entry.group === group);
      if (list.length) groups.set(group, list);
    }
    return groups;
  }, [visibleEntries]);

  const loadEntries = useCallback(async () => {
    setEntriesError(null);
    try {
      const res = await invoke<FactoryFilesList>("factory_files_list", { factoryId });
      setEntries(res.files);
    } catch (err) {
      setEntriesError(err instanceof Error ? err.message : t("factory.fileListError"));
    } finally {
      setEntriesLoading(false);
    }
  }, [factoryId]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  // Resolve pending navigation (Ver arquivo OFS / Abrir estágio no arquivo OFS).
  useEffect(() => {
    if (entriesLoading || !pendingFile) return;
    const expectedPath = lineFactoryPath(pendingFile.linePath);
    const target =
      entries.find((entry) => entry.path === expectedPath) ??
      entries.find((entry) => entry.kind === "factory-yaml" && entry.lineId === pendingFile.lineId);
    if (target) {
      onSelectPath(target.path);
    }
    if (pendingFile.kind === "stage" && pendingFile.stage && target) {
      setFocusStage({ path: target.path, stage: pendingFile.stage });
    }
    onPendingHandled();
  }, [entries, entriesLoading, pendingFile, onSelectPath, onPendingHandled]);

  // Keep a valid selection for the active line.
  useEffect(() => {
    if (entriesLoading) return;
    if (selectedPath && visibleEntries.some((entry) => entry.path === selectedPath)) return;
    const preferred = activeLine ? lineFactoryPath(activeLine.path) : "polv-factory.yaml";
    const fallback =
      visibleEntries.find((entry) => entry.path === preferred) ??
      visibleEntries.find(
        (entry) =>
          (activeLineId !== null &&
            entry.kind === "factory-yaml" &&
            entry.lineId === activeLineId) ||
          entry.path === "polv-factory.yaml",
      ) ??
      visibleEntries[0];
    if (fallback) onSelectPath(fallback.path);
  }, [entriesLoading, selectedPath, visibleEntries, activeLine, activeLineId, onSelectPath]);

  // Load from disk only when there is no in-memory draft for this file.
  useEffect(() => {
    if (!selectedPath) return;
    if (drafts[factoryFileDraftKey(factoryId, selectedPath)]) {
      setLoadingFile(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoadingFile(true);
    setError(null);
    invoke<FactoryFileRead>("factory_file_read", { factoryId, path: selectedPath })
      .then((res) => {
        if (cancelled) return;
        ensureDraft(factoryId, res.path, res.content, res.version);
        setLoadingFile(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("factory.fileLoadError"));
        setLoadingFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [factoryId, selectedPath, drafts, ensureDraft]);

  // Place focus on the requested stage block once content is available.
  useEffect(() => {
    if (!focusStage || selectedPath !== focusStage.path || !draft || loadingFile) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    const pattern = new RegExp(`^\\s*["']?${escapeRegex(focusStage.stage)}["']?:\\s*$`, "m");
    const match = pattern.exec(draft.content);
    if (match) {
      const lineStart = match.index;
      const stageOffset = Math.max(0, match[0].indexOf(focusStage.stage));
      const position = lineStart + stageOffset;
      const lineIndex = draft.content.slice(0, lineStart).split("\n").length - 1;
      const lineHeight = Number.parseFloat(getComputedStyle(textarea).lineHeight) || 21;
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(
        position,
        Math.min(position + focusStage.stage.length, draft.content.length),
      );
      textarea.scrollTop = Math.max(0, lineIndex * lineHeight - 80);
      if (gutterRef.current) gutterRef.current.scrollTop = textarea.scrollTop;
    }
    setFocusStage(null);
  }, [focusStage, selectedPath, draft, loadingFile]);

  function syncGutter() {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  }

  function applySaved(res: FactoryFileWrite, baseContent: string) {
    rebaseDraft(factoryId, res.path, baseContent, res.version);
    setConflict(false);
    setError(null);
    showToast(t("factory.fileSaved", { path: res.displayPath }));
    onDetailUpdated(res.detail);
    void loadFactoryRegistry();
    void loadEntries();
  }

  async function handleSave() {
    if (savingRef.current) return;
    if (!draft || !selectedPath || !dirty) return;
    const path = selectedPath;
    const content = draft.content;
    const expectedVersion = draft.baseVersion;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const res = await invoke<FactoryFileWrite>("factory_file_write", {
        factoryId,
        path,
        content,
        expectedVersion,
      });
      applySaved(res, content);
    } catch (err) {
      if (err instanceof IpcError && err.code === "conflict") {
        setConflict(true);
      } else {
        setError(err instanceof Error ? err.message : t("factory.fileSaveError"));
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleOverwrite() {
    if (savingRef.current || !selectedPath) return;
    const path = selectedPath;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const fresh = await invoke<FactoryFileRead>("factory_file_read", {
        factoryId,
        path,
      });
      const latest =
        useWorkspace.getState().factoryFileDrafts[factoryFileDraftKey(factoryId, path)] ?? draft;
      if (!latest) return;
      const res = await invoke<FactoryFileWrite>("factory_file_write", {
        factoryId,
        path,
        content: latest.content,
        expectedVersion: fresh.version,
      });
      applySaved(res, latest.content);
    } catch (err) {
      if (err instanceof IpcError && err.code === "conflict") {
        setConflict(true);
      } else {
        setError(err instanceof Error ? err.message : t("factory.fileSaveError"));
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleDiscard() {
    if (savingRef.current || !selectedPath || !draft) return;
    const path = selectedPath;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const fresh = await invoke<FactoryFileRead>("factory_file_read", {
        factoryId,
        path,
      });
      reloadDraft(factoryId, path, fresh.content, fresh.version);
      setConflict(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("factory.fileLoadError"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function requestReloadFromDisk() {
    if (savingRef.current || !selectedPath) return;
    const path = selectedPath;
    openConfirm({
      title: t("factory.fileReloadConfirmTitle"),
      desc: t("factory.fileReloadConfirmDesc"),
      cancelLabel: t("common.cancel"),
      confirmLabel: t("factory.fileReloadConfirm"),
      onConfirm: async () => {
        if (savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        try {
          const fresh = await invoke<FactoryFileRead>("factory_file_read", {
            factoryId,
            path,
          });
          reloadDraft(factoryId, path, fresh.content, fresh.version);
          setConflict(false);
          setError(null);
        } catch (err) {
          setError(err instanceof Error ? err.message : t("factory.fileLoadError"));
        } finally {
          savingRef.current = false;
          setSaving(false);
        }
      },
    });
  }

  async function openFolder() {
    setFolderError(null);
    try {
      const res = await invoke<{ path: string }>("factory_open_folder", { factoryId });
      showToast(t("factory.folderOpened", { path: res.path }));
    } catch (err) {
      const message = err instanceof Error ? err.message : t("factory.errorGeneric");
      setFolderError(message);
      showToast(message);
    }
  }

  saveActionRef.current = () => {
    void handleSave();
  };

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveActionRef.current();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const lineNumbers = useMemo(() => {
    const count = (draft?.content ?? "").split("\n").length;
    return Array.from({ length: Math.max(1, count) }, (_, index) => index + 1);
  }, [draft?.content]);

  const lineDiagnostics = useMemo(() => {
    const errors = [
      ...(detail.view?.diagnostics ?? []).filter((issue) => issue.severity === "error"),
      ...(activeLine?.diagnostics ?? []).filter((issue) => issue.severity === "error"),
    ];
    return errors;
  }, [detail.view, activeLine]);

  const statusText = saving
    ? t("factory.fileStatusSaving")
    : dirty
      ? t("factory.fileStatusDirty")
      : t("factory.fileStatusClean");

  function selectEntry(path: string) {
    onSelectPath(path);
    setTreeOpen(false);
  }

  const treeContent = (
    <>
      {entriesLoading ? <p className={styles.filesMuted}>{t("factory.loading")}</p> : null}
      {entriesError ? (
        <p className={styles.filesInlineError} role="alert">
          <Icon name="alert" size={13} />
          {entriesError}
        </p>
      ) : null}
      {!entriesLoading && !entriesError && !visibleEntries.length ? (
        <p className={styles.filesMuted}>{t("factory.fileEmptyBody")}</p>
      ) : null}
      {Array.from(grouped.entries()).map(([group, list]) => {
        const flat = group === "manifest" || group === "exports" || group === "line";
        const content = list.map((entry) => {
          const entryDraft = drafts[factoryFileDraftKey(factoryId, entry.path)];
          const entryDirty = Boolean(entryDraft && entryDraft.content !== entryDraft.baseContent);
          const active = entry.path === selectedPath;
          return (
            <button
              key={entry.path}
              type="button"
              className={`${styles.filesTreeItem} ${active ? styles.filesTreeItemActive : ""}`}
              aria-current={active ? "true" : undefined}
              title={entry.displayPath}
              data-dirty={entryDirty ? "true" : "false"}
              onClick={() => selectEntry(entry.path)}
            >
              {group !== "line" && !flat ? (
                <Icon name={groupIcon(group)} size={13} />
              ) : (
                <Icon name="file" size={13} />
              )}
              <span className={styles.filesTreeItemLabel}>{entry.label}</span>
              {entryDirty ? (
                <span
                  className={styles.filesTreeDirty}
                  title={t("factory.fileDirtyDot", { name: entry.label })}
                  aria-hidden="true"
                />
              ) : null}
            </button>
          );
        });
        if (!flat) {
          return (
            <div key={group} className={styles.filesTreeGroup}>
              <div className={styles.filesTreeGroupLabel}>{groupLabel(group)}</div>
              {content}
            </div>
          );
        }
        return (
          <div key={group} className={styles.filesTreeFlat}>
            {content}
          </div>
        );
      })}
    </>
  );

  return (
    <section className={styles.filesPanel} aria-label={t("factory.filesPanelAria")}>
      <aside className={styles.filesSidebar} aria-label={t("factory.fileTreeTitle")}>
        <div className={styles.filesTreeHead}>
          <strong>{t("factory.fileTreeTitle")}</strong>
        </div>
        <div className={styles.filesTreeBody}>{treeContent}</div>
        <div className={styles.filesTreeFooter} title={detail.registration.path}>
          {detail.registration.path}
        </div>
      </aside>

      <div className={styles.filesMain}>
        <Dialog.Root open={treeOpen} onOpenChange={setTreeOpen} modal={false}>
          <header className={styles.filesBar}>
            <Dialog.Trigger asChild>
              <button
                type="button"
                className={styles.filesPicker}
                disabled={entriesLoading || !entries.length}
                aria-label={displayName || t("factory.fileTreeTitle")}
              >
                <Icon name="file" size={14} />
                <span className={styles.filesPickerText}>{displayName || "—"}</span>
                <Icon name="chevronDown" size={13} />
              </button>
            </Dialog.Trigger>
            <span className={styles.filesContext} title={displayName || undefined}>
              {displayName || t("factory.fileTreeTitle")}
            </span>
            <span className={styles.filesBarSpacer} />
            <span
              className={`${styles.filesStatus} ${dirty ? styles.filesStatusDirty : ""}`}
              role="status"
              aria-live="polite"
            >
              <span className={styles.filesStatusDot} aria-hidden="true" />
              <span className={styles.filesStatusText}>{statusText}</span>
            </span>
            <button
              type="button"
              className={styles.filesDiscardBtn}
              aria-label={t("factory.fileDiscardAria")}
              disabled={!dirty || saving}
              onClick={() => void handleDiscard()}
            >
              <Icon name="close" size={13} />
              <span className={styles.filesDiscardText}>{t("factory.fileDiscard")}</span>
            </button>
            <button
              type="button"
              className="btn primary sm"
              aria-label={t("factory.fileSaveAria")}
              disabled={!dirty || saving}
              onClick={() => void handleSave()}
            >
              <Icon name="check" size={13} />
              {t("factory.fileSave")}
            </button>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  className={styles.filesMoreBtn}
                  aria-label={t("factory.fileMoreActions")}
                >
                  <Icon name="dots" size={16} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className={styles.filesMoreMenu}
                  align="end"
                  sideOffset={6}
                  aria-label={t("factory.fileMoreActions")}
                >
                  <DropdownMenu.Item
                    className={styles.filesMenuItem}
                    onSelect={() => void openFolder()}
                  >
                    <Icon name="folder" size={14} />
                    {t("factory.fileOpenFolder")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className={styles.filesMenuItem} onSelect={onBack}>
                    <Icon name="layers" size={14} />
                    {t("factory.fileViewBlueprint")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className={styles.filesMenuItem}
                    onSelect={() => setHelpOpen(true)}
                  >
                    <Icon name="book" size={14} />
                    {t("factory.fileHowEditsWork")}
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </header>

          <Dialog.Content
            className={styles.filesTreePanel}
            aria-label={t("factory.fileTreeTitle")}
            aria-describedby={undefined}
          >
            <div className={styles.filesTreeHead}>
              <Dialog.Title asChild>
                <strong>{t("factory.fileTreeTitle")}</strong>
              </Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="iconBtn" aria-label={t("factory.fileTreeClose")}>
                  <Icon name="close" size={16} />
                </button>
              </Dialog.Close>
            </div>
            <div className={styles.filesTreeBody}>{treeContent}</div>
            <div className={styles.filesTreeFooter} title={detail.registration.path}>
              {detail.registration.path}
            </div>
          </Dialog.Content>
        </Dialog.Root>

        {conflict ? (
          <div className={styles.filesConflict} role="alert">
            <div className={styles.filesConflictCopy}>
              <strong>{t("factory.fileConflictTitle")}</strong>
              <span>{t("factory.fileConflictBody")}</span>
            </div>
            <div className={styles.filesConflictActions}>
              <button
                type="button"
                className="btn secondary sm"
                disabled={saving}
                onClick={requestReloadFromDisk}
              >
                {t("factory.fileReloadDisk")}
              </button>
              <button
                type="button"
                className="btn primary sm"
                disabled={saving}
                onClick={() => void handleOverwrite()}
              >
                {t("factory.fileOverwrite")}
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <p className={styles.filesBannerError} role="alert">
            <Icon name="alert" size={14} />
            {error}
          </p>
        ) : null}
        {folderError ? (
          <p className={styles.filesBannerError} role="alert">
            <Icon name="alert" size={14} />
            {folderError}
          </p>
        ) : null}
        {lineDiagnostics.length ? (
          <div className={styles.filesDiagnostics} role="alert">
            <strong>
              <Icon name="alert" size={14} />
              {t("factory.fileDiagnosticsTitle")}
            </strong>
            <ul>
              {lineDiagnostics.map((issue) => (
                <li key={`${issue.path}-${issue.code}-${issue.message}`}>
                  <code>{issue.path}</code> — {issue.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className={styles.filesEditorArea}>
          {entriesLoading || loadingFile ? (
            <p className={styles.filesMuted}>
              {entriesLoading ? t("factory.loading") : t("factory.fileLoading")}
            </p>
          ) : !entries.length && !entriesError ? (
            <div className={styles.filesEmpty}>
              <h2>{t("factory.fileEmptyTitle")}</h2>
              <p>{t("factory.fileEmptyBody")}</p>
            </div>
          ) : selectedPath && draft ? (
            <div className={styles.filesEditorWrap}>
              <div ref={gutterRef} className={styles.filesGutter} aria-hidden="true">
                {lineNumbers.map((lineNumber) => (
                  <div key={lineNumber} className={styles.filesGutterLine}>
                    {lineNumber}
                  </div>
                ))}
              </div>
              <textarea
                ref={textareaRef}
                className={styles.filesTextarea}
                aria-label={t("factory.fileEditorLabel", { name: displayName })}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                wrap="off"
                value={draft.content}
                onChange={(event) => {
                  if (!selectedPath) return;
                  editDraft(factoryId, selectedPath, event.target.value);
                }}
                onScroll={syncGutter}
              />
            </div>
          ) : (
            <p className={styles.filesMuted}>
              {entriesError ? entriesError : t("factory.fileEmptyBody")}
            </p>
          )}
        </div>
      </div>

      <Dialog.Root open={helpOpen} onOpenChange={setHelpOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialogOverlay" />
          <Dialog.Content
            className="dialogContent"
            style={{ width: "min(34rem, 94vw)" }}
            aria-labelledby="factoryFilesHelpTitle"
          >
            <div className="dialogHead">
              <div>
                <Dialog.Title id="factoryFilesHelpTitle" asChild>
                  <h2>{t("factory.fileHowEditsWork")}</h2>
                </Dialog.Title>
                <Dialog.Description>{t("factory.fileHelpDesc")}</Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button type="button" className="iconBtn" aria-label={t("common.close")}>
                  <Icon name="close" size={18} />
                </button>
              </Dialog.Close>
            </div>
            <div className={styles.filesHelpBody}>
              <p>
                <strong>{t("factory.fileHelpFactoryName")}</strong>{" "}
                {t("factory.fileHelpFactoryTail")}
              </p>
              <p>
                <strong>{t("factory.fileHelpWorkerName")}</strong> {t("factory.fileHelpWorkerTail")}
              </p>
              <p>{t("factory.fileHelpExtra")}</p>
            </div>
            <div className="formActions">
              <Dialog.Close asChild>
                <button type="button" className="btn primary">
                  {t("factory.fileHelpUnderstood")}
                </button>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
