import * as Dialog from "@radix-ui/react-dialog";
import { useRef, useState } from "react";
import styles from "../features/onboarding/Onboarding.module.css";
import { t } from "../i18n/ptBR";
import { useWorkspace } from "../store/workspace";
import { FormErrorSummary } from "./FormErrorSummary";
import { Icon } from "./Icon";

const TEMPLATES = [
  {
    value: "blank",
    icon: "note" as const,
    title: t("onboarding.template.blank"),
    hint: t("onboarding.template.blankHint"),
  },
  {
    value: "kanban",
    icon: "kanban" as const,
    title: t("onboarding.template.kanban"),
    hint: t("onboarding.template.kanbanHint"),
  },
  {
    value: "list",
    icon: "listCheck" as const,
    title: t("onboarding.template.list"),
    hint: t("onboarding.template.listHint"),
  },
] as const;

export function FirstBoardDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const createBoard = useWorkspace((s) => s.createBoard);
  const showToast = useWorkspace((s) => s.showToast);
  const [boardName, setBoardName] = useState(t("ui.meu-primeiro-board"));
  const [template, setTemplate] = useState<string>("blank");
  const [nameError, setNameError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  function reset() {
    setBoardName(t("ui.meu-primeiro-board"));
    setTemplate("blank");
    setNameError(false);
  }

  async function submitBoard(event: React.FormEvent) {
    event.preventDefault();
    const clean = boardName.trim();
    if (!clean) {
      setNameError(true);
      return;
    }
    setSubmitting(true);
    try {
      await createBoard(clean, template);
      onOpenChange(false);
      reset();
      if (template === "kanban") {
        showToast(t("toast.boardCreatedKanban", { name: clean }));
      } else if (template === "list") {
        showToast(t("toast.boardCreatedList", { name: clean }));
      } else {
        showToast(t("toast.boardCreated", { name: clean }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("error.generic"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) reset();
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
                <Icon name="note" size={17} />
              </span>
              <div>
                <Dialog.Title id="firstBoardTitle" asChild>
                  <h2>{t("onboarding.dialogTitle")}</h2>
                </Dialog.Title>
                <Dialog.Description id="firstBoardDesc">
                  {t("onboarding.dialogBody")}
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

            <fieldset className={styles.templateGroup}>
              <legend className={styles.templateLegend}>{t("onboarding.startingPoint")}</legend>
              <div className={styles.templateGrid}>
                {TEMPLATES.map((item) => (
                  <label key={item.value} className={styles.templateCard}>
                    <span className={styles.templateRadioRow}>
                      <span className={styles.templateIcon} aria-hidden="true">
                        <Icon name={item.icon} size={15} />
                      </span>
                      <input
                        type="radio"
                        name="template"
                        value={item.value}
                        aria-label={item.title}
                        checked={template === item.value}
                        onChange={() => setTemplate(item.value)}
                      />
                    </span>
                    <span>
                      <span className={styles.templateTitle}>{item.title}</span>
                      <span className={styles.templateHint}>{item.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="formActions">
              <Dialog.Close asChild>
                <button type="button" className="btn secondary">
                  {t("common.back")}
                </button>
              </Dialog.Close>
              <button type="submit" className="btn primary" disabled={submitting}>
                {t("onboarding.createBoard")}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
