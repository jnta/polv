import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import styles from "../features/onboarding/Onboarding.module.css";
import { t } from "../i18n/ptBR";
import {
  BOARD_COLORS,
  BOARD_ICONS,
  type BoardColor,
  type BoardIcon,
  DEFAULT_BOARD_COLOR,
  DEFAULT_BOARD_ICON,
  nextBoardColor,
  normalizeBoardColor,
  normalizeBoardIcon,
} from "../lib/boardAppearance";
import type { Board } from "../lib/types";
import { useWorkspace } from "../store/workspace";
import { BoardBadge } from "./BoardBadge";
import { FormErrorSummary } from "./FormErrorSummary";
import { Icon } from "./Icon";

export function FirstBoardDialog({
  open,
  onOpenChange,
  board,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  board?: Board;
}) {
  const createBoard = useWorkspace((s) => s.createBoard);
  const updateBoard = useWorkspace((s) => s.updateBoard);
  const showToast = useWorkspace((s) => s.showToast);
  const boards = useWorkspace((s) => s.snapshot?.boards);
  const editing = Boolean(board);
  const boardCount = Object.keys(boards ?? {}).length;
  const hasBoards = boardCount > 0;
  const suggestedName = useMemo(() => {
    if (!hasBoards) return t("ui.meu-primeiro-board");
    const base = t("onboarding.boardNameDefaultNew");
    const taken = new Set(Object.values(boards ?? {}).map((b) => b.name.trim().toLowerCase()));
    let candidate = base;
    let index = 2;
    while (taken.has(candidate.trim().toLowerCase())) {
      candidate = `${base} ${index}`;
      index += 1;
    }
    return candidate;
  }, [boards, hasBoards]);
  const [boardName, setBoardName] = useState(suggestedName);
  const [color, setColor] = useState<BoardColor>(DEFAULT_BOARD_COLOR);
  const [icon, setIcon] = useState<BoardIcon | "">(DEFAULT_BOARD_ICON);
  const [nameError, setNameError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (board) {
      setBoardName(board.name);
      setColor(normalizeBoardColor(board.color));
      setIcon(board.icon ? (normalizeBoardIcon(board.icon) ?? "") : "");
    } else {
      setBoardName(suggestedName);
      setColor(nextBoardColor(boardCount));
      setIcon(DEFAULT_BOARD_ICON);
    }
    setNameError(false);
  }, [open, board, suggestedName, boardCount]);

  async function submitBoard(event: React.FormEvent) {
    event.preventDefault();
    const clean = boardName.trim();
    if (!clean) {
      setNameError(true);
      return;
    }
    setSubmitting(true);
    try {
      if (board) {
        await updateBoard(board.id, { name: clean, color, icon });
        onOpenChange(false);
        showToast(t("board.updated", { name: clean }));
      } else {
        await createBoard(clean, color, icon);
        onOpenChange(false);
        showToast(t("toast.boardCreated", { name: clean }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("error.generic"));
    } finally {
      setSubmitting(false);
    }
  }

  const pinColor = normalizeBoardColor(color);
  const pinIcon = normalizeBoardIcon(icon);
  const displayName = boardName.trim() || t("board.previewNameFallback");
  const colorLabel = t(
    BOARD_COLORS.find((item) => item.id === pinColor)?.labelKey ?? "board.color.mauve",
  );

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialogOverlay" />
        <Dialog.Content
          className={`dialogContent ${styles.firstBoardDialog}`}
          aria-labelledby="firstBoardTitle"
          aria-describedby="firstBoardDesc"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            nameInputRef.current?.focus();
            nameInputRef.current?.select();
          }}
        >
          <div className="dialogHead">
            <div className={styles.dialogHeadRow}>
              <span className={styles.dialogIcon} aria-hidden="true">
                <Icon name={editing ? "pencil" : (pinIcon ?? "layers")} size={17} />
              </span>
              <div>
                <Dialog.Title id="firstBoardTitle" asChild>
                  <h2>
                    {editing
                      ? t("board.editTitle")
                      : hasBoards
                        ? t("onboarding.dialogTitleNew")
                        : t("onboarding.dialogTitle")}
                  </h2>
                </Dialog.Title>
                <Dialog.Description id="firstBoardDesc">
                  {editing
                    ? t("board.editBody")
                    : hasBoards
                      ? t("onboarding.dialogBodyNew")
                      : t("onboarding.dialogBody")}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="iconBtn" aria-label={t("common.close")}>
                <Icon name="close" size={18} />
              </button>
            </Dialog.Close>
          </div>
          <form onSubmit={(e) => void submitBoard(e)} noValidate>
            <FormErrorSummary
              id="firstBoardErrorSummary"
              errors={
                nameError
                  ? [
                      {
                        fieldId: "firstBoardName",
                        label: t("onboarding.boardNameLabel"),
                        message: t("onboarding.boardNameError"),
                      },
                    ]
                  : []
              }
            />
            <label className="field">
              {t("onboarding.boardNameLabel")}
              <input
                ref={nameInputRef}
                id="firstBoardName"
                name="name"
                value={boardName}
                maxLength={120}
                autoComplete="off"
                aria-invalid={nameError}
                aria-describedby="firstBoardNameHint firstBoardNameErr"
                onChange={(e) => {
                  setBoardName(e.target.value);
                  if (nameError && e.target.value.trim()) setNameError(false);
                }}
              />
            </label>
            <p id="firstBoardNameHint" className="fieldHint">
              {t("onboarding.boardNameHint")}
            </p>
            {nameError ? (
              <p id="firstBoardNameErr" className="fieldError" role="alert">
                <Icon name="alert" size={14} />
                {t("onboarding.boardNameError")}
              </p>
            ) : null}

            <div className={styles.appearancePreview} aria-hidden="true">
              <BoardBadge
                board={{
                  color: pinColor,
                  icon: pinIcon ?? "",
                  letter: (displayName.charAt(0) || "B").toUpperCase(),
                  name: displayName,
                }}
                size="md"
              />
              <span className={styles.previewText}>
                <strong>{displayName}</strong>
                <small>
                  {t("board.canvasHint")} · {colorLabel}
                </small>
              </span>
            </div>

            <div className={styles.appearanceGroup}>
              <fieldset className={styles.appearanceFieldset}>
                <legend>{t("board.iconLabel")}</legend>
                <div className={styles.iconGrid}>
                  {BOARD_ICONS.map((item) => (
                    <label key={item.id} className={styles.iconOption} title={t(item.labelKey)}>
                      <input
                        type="radio"
                        name="board-icon"
                        value={item.id}
                        aria-label={t(item.labelKey)}
                        checked={icon === item.id}
                        onChange={() => setIcon(item.id)}
                        className={styles.optionInput}
                      />
                      <Icon name={item.id} size={18} />
                    </label>
                  ))}
                </div>
                <label className={styles.iconNone} title={t("board.iconNone")}>
                  <input
                    type="radio"
                    name="board-icon"
                    value=""
                    aria-label={t("board.iconNone")}
                    checked={icon === ""}
                    onChange={() => setIcon("")}
                    className={styles.optionInput}
                  />
                  <span className={styles.iconNoneBadge} aria-hidden="true">
                    {(displayName.charAt(0) || "B").toUpperCase()}
                  </span>
                  <span className={styles.iconNoneText}>
                    <strong>{t("board.iconNone")}</strong>
                    <small>{t("board.iconNoneHint")}</small>
                  </span>
                  <span className={styles.iconNoneCheck} aria-hidden="true">
                    <Icon name="check" size={12} />
                  </span>
                </label>
              </fieldset>
              <fieldset className={styles.appearanceFieldset}>
                <legend>{t("board.colorLabel")}</legend>
                <div className={styles.colorRow}>
                  {BOARD_COLORS.map((item) => (
                    <label key={item.id} className={styles.colorOption} title={t(item.labelKey)}>
                      <input
                        type="radio"
                        name="board-color"
                        value={item.id}
                        aria-label={t(item.labelKey)}
                        checked={color === item.id}
                        onChange={() => setColor(item.id)}
                        className={styles.optionInput}
                      />
                      <span className={`boardSwatch ${item.id}`} aria-hidden="true" />
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            <div className="formActions">
              <Dialog.Close asChild>
                <button type="button" className="btn secondary">
                  {editing || hasBoards ? t("common.cancel") : t("common.back")}
                </button>
              </Dialog.Close>
              <button type="submit" className="btn primary" disabled={submitting}>
                {editing ? t("board.saveAppearance") : t("onboarding.createBoard")}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
