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
      <section className={styles.left}>
        <div className={styles.brandRow}>
          <img className={styles.logo} src={logoUrl} alt={t("onboarding.brandAlt")} />
        </div>

        <div className={styles.nameRow}>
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
              className={styles.nameBtn}
              aria-label={t("onboarding.renameWorkspace", { name: workspaceName })}
              onClick={() => setEditingName(true)}
            >
              <span>{workspaceName}</span>
              <Icon name="pencil" size={14} />
            </button>
          )}
        </div>

        <h1 className={styles.title}>{t("onboarding.title")}</h1>
        <p className={styles.body}>{t("onboarding.body")}</p>

        <div className={styles.actions}>
          <button
            ref={primaryRef}
            type="button"
            className="btn primary lg"
            onClick={() => setDialogOpen(true)}
          >
            {t("onboarding.primary")}
          </button>
          <button type="button" className="btn secondary" onClick={() => void handleExample()}>
            {t("onboarding.example")}
          </button>
          <button type="button" className="btn ghost" onClick={() => void setOnboarded(true)}>
            {t("onboarding.skip")}
          </button>
        </div>

        <p className={styles.localNote}>
          <Icon name="shield" size={16} />
          <span>{t("onboarding.localNote")}</span>
        </p>
      </section>

      <aside className={styles.illustration} aria-hidden="true">
        <div className={`${styles.card} ${styles.cardNote}`}>
          <div className={styles.cardKicker}>
            <Icon name="note" size={14} />
            <span>{t("canvas.newNote")}</span>
          </div>
          <div className={`${styles.cardTitle} ${styles.serifTitle}`}>
            {t("ui.pesquisa-de-checkout")}
          </div>
          <div className={styles.cardMeta}>{t("ui.so-descobri-o-valor-do-frete-depois-de-p")}</div>
        </div>
        <div className={`${styles.card} ${styles.cardContext}`}>
          <div className={styles.cardKicker}>
            <Icon name="context" size={14} />
            <span>{t("nodeType.context")}</span>
          </div>
          <div className={styles.cardTitle}>{t("ui.redesenho-do-checkout")}</div>
          <div className={styles.cardMeta}>{t("ui.2-fontes-960-tokens")}</div>
        </div>
        <div className={`${styles.card} ${styles.cardTask}`}>
          <div className={styles.cardKicker}>
            <Icon name="checkSquare" size={14} />
            <span>{t("nodeType.task")}</span>
          </div>
          <div className={styles.cardTitle}>{t("ui.checkout-em-uma-etapa")}</div>
          <div className={styles.cardBar}>
            <div className={styles.cardBarFill} />
          </div>
          <div className={styles.cardMeta}>{t("ui.em-execucao-precisa-de-voce")}</div>
        </div>
      </aside>

      <FirstBoardDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </main>
  );
}
