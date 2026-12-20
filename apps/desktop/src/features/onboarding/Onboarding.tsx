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

      <div className={styles.grid}>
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
            <Icon name="shield" size={14} />
            <span>{t("onboarding.localNote")}</span>
          </p>
        </section>

        <aside className={styles.illustration} aria-hidden="true">
          <svg className={styles.wires} viewBox="0 0 460 380" preserveAspectRatio="none">
            <title>{t("onboarding.brandAlt")}</title>
            <path
              className={`${styles.wire} ${styles.wireDashed}`}
              d="M198 110 C 216 118 224 138 246 150"
            />
            <path className={styles.wire} d="M292 236 C 282 252 258 256 232 260" />
            <polygon className={styles.arrowHead} points="232,260 243,253 244,262" />
          </svg>
          <div className={`${styles.mini} ${styles.noteMini}`}>
            <span className={styles.mk}>{t("canvas.newNote")}</span>
            <p className={styles.mt}>{t("onboarding.demo.noteTitle")}</p>
            <span className={styles.mg}>{t("onboarding.demo.noteMeta")}</span>
          </div>
          <div className={`${styles.mini} ${styles.contextMini}`}>
            <span className={styles.mk}>{t("nodeType.context")}</span>
            <p className={styles.mt}>{t("onboarding.demo.contextTitle")}</p>
            <div className={styles.ml}>
              <i />
              {t("onboarding.demo.contextRef1")}
            </div>
            <div className={styles.ml}>
              <i />
              {t("onboarding.demo.contextRef2")}
            </div>
            <span className={styles.mm}>{t("ui.2-fontes-960-tokens")}</span>
          </div>
          <div className={`${styles.mini} ${styles.taskMini}`}>
            <span className={styles.mk}>
              {t("nodeType.task")} ·{" "}
              <em className={styles.ok}>✓ {t("onboarding.demo.taskState")}</em>
            </span>
            <p className={styles.mt}>{t("onboarding.demo.taskTitle")}</p>
            <span className={styles.mg}>{t("onboarding.demo.taskMeta")}</span>
          </div>
        </aside>
      </div>

      <FirstBoardDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </main>
  );
}
