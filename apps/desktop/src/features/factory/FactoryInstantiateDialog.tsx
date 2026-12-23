import * as Dialog from "@radix-ui/react-dialog";
import { useMemo, useState } from "react";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
import type { FactoryDetail } from "../../lib/types";
import { useWorkspace } from "../../store/workspace";
import { factoryInstancePlacement } from "./factoryInstance";

function usableFactories(registry: Record<string, FactoryDetail>): FactoryDetail[] {
  return Object.values(registry)
    .filter((detail) => detail.exists && (detail.view?.lines.length ?? 0) > 0)
    .sort((a, b) => a.registration.name.localeCompare(b.registration.name));
}

export function FactoryInstantiateDialog({
  defaultBoardId,
  onClose,
}: {
  defaultBoardId: string | null;
  onClose: () => void;
}) {
  const snapshot = useWorkspace((s) => s.snapshot);
  const registry = useWorkspace((s) => s.factoryRegistry);
  const createNode = useWorkspace((s) => s.createNode);
  const loadFactoryRegistry = useWorkspace((s) => s.loadFactoryRegistry);
  const setView = useWorkspace((s) => s.setView);
  const showToast = useWorkspace((s) => s.showToast);

  const factories = useMemo(() => usableFactories(registry), [registry]);
  const boards = useMemo(
    () => (snapshot ? Object.values(snapshot.boards).sort((a, b) => a.y - b.y || a.x - b.x) : []),
    [snapshot],
  );
  const canvasBoards = boards.filter((board) => board.layout !== "roadmap");
  const boardChoices = canvasBoards.length ? canvasBoards : boards;

  const [factoryId, setFactoryId] = useState(() => factories[0]?.registration.id ?? "");
  const activeFactory =
    factories.find((item) => item.registration.id === factoryId) ?? factories[0];
  const lines = activeFactory?.view?.lines ?? [];
  const [lineId, setLineId] = useState(() => lines[0]?.id ?? "");
  const activeLine = lines.find((line) => line.id === lineId) ?? lines[0] ?? null;
  const [boardId, setBoardId] = useState(() => {
    const preferred = boardChoices.find((board) => board.id === defaultBoardId);
    return preferred?.id ?? boardChoices[0]?.id ?? "";
  });
  const defaultTitle =
    activeFactory && lines[0] ? `${activeFactory.registration.name} · ${lines[0].name}` : "";
  const [title, setTitle] = useState(defaultTitle);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const clean = title.trim();
    if (!activeFactory || !activeLine || !boardId) return;
    if (!clean) {
      setError(t("factory.instanceTitleRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const board = snapshot?.boards[boardId];
      const existing =
        snapshot?.nodes.filter((node) => node.board === boardId && node.type === "factory")
          .length ?? 0;
      const { x, y } = factoryInstancePlacement(board, existing);
      if (useWorkspace.getState().view !== boardId) setView(boardId);
      await createNode({
        kind: "factory",
        board: boardId,
        title: clean,
        x,
        y,
        w: 1040,
        h: 440,
        factoryId: activeFactory.registration.id,
        lineId: activeLine.id,
        defaultPrompt: "",
        contextNodeIds: [],
        startStage: "",
        automations: {},
      });
      await loadFactoryRegistry();
      showToast(t("factory.instanceCreated", { name: clean }));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("factory.errorGeneric"));
      setBusy(false);
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className="dialogContent"
          style={{ width: "min(30rem, 94vw)" }}
          aria-labelledby="factoryQuickInstanceTitle"
          aria-describedby="factoryQuickInstanceDesc"
        >
          <div className="dialogHead">
            <div>
              <Dialog.Title id="factoryQuickInstanceTitle" asChild>
                <h2>{t("canvas.instantiateFactory")}</h2>
              </Dialog.Title>
              <Dialog.Description id="factoryQuickInstanceDesc">
                {t("factory.instanceDialogDesc")}
              </Dialog.Description>
            </div>
            <button
              type="button"
              className="iconBtn"
              aria-label={t("common.close")}
              onClick={onClose}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <form onSubmit={(event) => void submit(event)}>
            <label className="field">
              {t("factory.instanceFactoryLabel")}
              <select
                value={activeFactory?.registration.id ?? ""}
                onChange={(event) => {
                  const nextFactory =
                    factories.find((item) => item.registration.id === event.target.value) ??
                    factories[0];
                  setFactoryId(event.target.value);
                  const nextLine = nextFactory?.view?.lines[0] ?? null;
                  setLineId(nextLine?.id ?? "");
                  setTitle(
                    nextFactory && nextLine
                      ? `${nextFactory.registration.name} · ${nextLine.name}`
                      : "",
                  );
                  if (error) setError(null);
                }}
              >
                {factories.map((factory) => (
                  <option key={factory.registration.id} value={factory.registration.id}>
                    {factory.registration.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ marginTop: 12 }}>
              {t("factory.instanceLineLabel")}
              <select
                value={activeLine?.id ?? ""}
                disabled={lines.length <= 1}
                onChange={(event) => {
                  setLineId(event.target.value);
                  const nextLine =
                    lines.find((line) => line.id === event.target.value) ?? lines[0] ?? null;
                  setTitle(
                    activeFactory && nextLine
                      ? `${activeFactory.registration.name} · ${nextLine.name}`
                      : "",
                  );
                  if (error) setError(null);
                }}
              >
                {lines.map((line) => (
                  <option key={line.id} value={line.id}>
                    {line.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ marginTop: 12 }}>
              {t("factory.instanceBoardLabel")}
              <select
                value={boardId}
                onChange={(event) => {
                  setBoardId(event.target.value);
                  if (error) setError(null);
                }}
              >
                {boardChoices.map((board) => (
                  <option key={board.id} value={board.id}>
                    {board.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ marginTop: 12 }}>
              {t("factory.instanceNameLabel")}
              <input
                value={title}
                maxLength={80}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (error) setError(null);
                }}
              />
            </label>
            {error ? (
              <p className="fieldError" role="alert" style={{ marginTop: 8 }}>
                <Icon name="alert" size={14} />
                {error}
              </p>
            ) : null}
            <div className="formActions">
              <button type="button" className="btn secondary" onClick={onClose}>
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                className="btn primary"
                disabled={busy || !activeFactory || !activeLine || !boardId}
              >
                {busy ? t("factory.starting") : t("factory.instanceCreate")}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
