import { useEffect, useRef, useState } from "react";
import logoUrl from "../../assets/logos/liquen-logo-plum.svg";
import { FirstBoardDialog } from "../../components/FirstBoardDialog";
import { Icon } from "../../components/Icon";
import { t } from "../../i18n/ptBR";
import { useWorkspace } from "../../store/workspace";
import styles from "./Onboarding.module.css";

export function Onboarding() {
  const snapshot = useWorkspace((s) => s.snapshot);
  const updateWorkspaceName = useWorkspace((s) => s.updateWorkspaceName);
  const setOnboarded = useWorkspace((s) => s.setOnboarded);
  const loadExample = useWorkspace((s) => s.loadExample);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(snapshot?.workspaceName ?? t("ui.workspace-local"));
  const [dialogOpen, setDialogOpen] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const workspaceName = snapshot?.workspaceName ?? t("ui.workspace-local");

  useEffect(() => {
    primaryRef.current?.focus();
  }, []);

  useEffect(() => {
    setNameDraft(workspaceName);
  }, [workspaceName]);

  useEffect(() => {
    if (editingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [editingName]);

  async function commitName() {
    const next = nameDraft.trim();
    setEditingName(false);
    if (!next) {
      setNameDraft(t("ui.workspace-local"));
      await updateWorkspaceName("");
      return;
    }
    await updateWorkspaceName(next);
  }

  async function handleExample() {
    await loadExample();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('[data-nav="global"]')?.focus();
      });
    });
  }

  return (
    <main className={styles.onboarding} aria-label={t("onboarding.brandAlt")}>
      <a className={styles.skip} href="#onboardingPrimary">
        {t("onboarding.skipToCanvas")}
      </a>
      <div className="srOnly" role="status" aria-live="polite">
        {t("onboarding.status")}
      </div>
      <header className={styles.topbar}>
        <img className={styles.logo} src={logoUrl} alt={t("onboarding.brandAlt")} />
        {editingName ? (
          <input
            ref={nameInputRef}
            className={styles.nameInput}
            aria-label={t("onboarding.workspaceNameLabel")}
            value={nameDraft}
            maxLength={40}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => void commitName()}
            onKeyDown={(e) => {
              if (e.key === t("ui.enter")) {
                e.preventDefault();
                void commitName();
              } else if (e.key === t("ui.escape")) {
                e.preventDefault();
                setNameDraft(workspaceName);
                setEditingName(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            className={styles.namePill}
            aria-label={t("onboarding.renameWorkspace", { name: workspaceName })}
            onClick={() => setEditingName(true)}
          >
            <span>{workspaceName}</span>
            <Icon name="pencil" size={13} />
          </button>
        )}
      </header>

      <section className={styles.left}>
        <span className={styles.eyebrow}>{t("onboarding.eyebrow")}</span>
        <h1 className={styles.title}>{t("onboarding.title")}</h1>
        <p className={styles.body}>{t("onboarding.body")}</p>

        <div className={styles.actions}>
          <button
            id="onboardingPrimary"
            ref={primaryRef}
            type="button"
            className={`btn primary lg ${styles.primaryBtn}`}
            onClick={() => setDialogOpen(true)}
          >
            <span>{t("onboarding.primary")}</span>
            <span className={styles.arrow} aria-hidden="true">
              →
            </span>
          </button>
          <button
            type="button"
            className={`btn secondary lg ${styles.secondaryBtn}`}
            onClick={() => void handleExample()}
          >
            {t("onboarding.example")}
          </button>
          <button
            type="button"
            className={`btn ghost ${styles.skipBtn}`}
            onClick={() => void setOnboarded(true)}
          >
            {t("onboarding.skip")}
          </button>
        </div>

        <p className={styles.localNote}>
          <Icon name="shield" size={15} />
          <span>{t("onboarding.localNote")}</span>
        </p>
      </section>

      <aside className={styles.illustration} aria-hidden="true">
        <div className={styles.illustrationFrame}>
          <div className={`${styles.card} ${styles.cardNote}`}>
            <div className={styles.cardKicker}>
              <Icon name="note" size={12} />
              <span>{t("canvas.newNote")}</span>
            </div>
            <div className={`${styles.cardTitle} ${styles.serifTitle}`}>
              {t("onboarding.demo.noteTitle")}
            </div>
            <div className={styles.cardMeta}>{t("onboarding.demo.noteMeta")}</div>
          </div>
          <div className={`${styles.card} ${styles.cardContext}`}>
            <div className={styles.cardKicker}>
              <Icon name="context" size={12} />
              <span>{t("nodeType.context")}</span>
            </div>
            <div className={styles.cardTitle}>{t("onboarding.demo.contextTitle")}</div>
            <ul className={styles.demoList}>
              <li>{t("onboarding.demo.contextRef1")}</li>
              <li>{t("onboarding.demo.contextRef2")}</li>
            </ul>
            <div className={styles.cardMeta}>{t("ui.2-fontes-960-tokens")}</div>
          </div>
          <div className={`${styles.card} ${styles.cardTask}`}>
            <div className={styles.cardKicker}>
              <Icon name="checkSquare" size={12} />
              <span>{t("nodeType.task")}</span>
            </div>
            <div className={styles.cardSub}>{t("onboarding.demo.taskState")}</div>
            <div className={styles.cardTitle}>{t("onboarding.demo.taskTitle")}</div>
            <div className={styles.cardBar}>
              <div className={styles.cardBarFill} />
            </div>
            <div className={styles.cardMeta}>{t("onboarding.demo.taskMeta")}</div>
          </div>
        </div>
      </aside>

      <FirstBoardDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </main>
  );
}
