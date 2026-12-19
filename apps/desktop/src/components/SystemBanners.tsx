import { useEffect, useRef } from "react";
import { t } from "../i18n/ptBR";
import { useWorkspace } from "../store/workspace";
import { Icon } from "./Icon";
import styles from "./SystemBanners.module.css";

export function SystemBanners() {
  const offline = useWorkspace((s) => s.offline);
  const localError = useWorkspace((s) => s.localError);
  const setOffline = useWorkspace((s) => s.setOffline);
  const setLocalError = useWorkspace((s) => s.setLocalError);
  const load = useWorkspace((s) => s.load);
  const showToast = useWorkspace((s) => s.showToast);
  const retryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (localError) retryRef.current?.focus();
  }, [localError]);

  if (!offline && !localError) return null;
  return (
    <div className={styles.stack}>
      {offline ? (
        <div className={`${styles.banner} ${styles.neutral}`} role="status">
          <span className={styles.icon}>
            <Icon name="wifiOff" size={16} />
          </span>
          <div className={styles.text}>
            <strong>{t("system.offlineTitle")}</strong>
            <span>{t("system.offlineBody")}</span>
          </div>
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => {
              if (typeof navigator !== "undefined" && navigator.onLine === false) {
                showToast("Ainda sem conexão. Verifique a rede e tente novamente.");
                return;
              }
              setOffline(false);
              showToast("Você está online novamente. As sessões podem continuar.");
            }}
          >
            <Icon name="refresh" size={13} />
            {t("system.retryConnection")}
          </button>
        </div>
      ) : null}
      {localError ? (
        <div className={`${styles.banner} ${styles.danger}`} role="alert">
          <span className={styles.icon}>
            <Icon name="alert" size={16} />
          </span>
          <div className={styles.text}>
            <strong>{t("system.localErrorTitle")}</strong>
            <span>{t("system.localErrorBody")}</span>
          </div>
          <button
            ref={retryRef}
            type="button"
            className="btn secondary sm"
            onClick={() => {
              setLocalError(null);
              void load().then(() => showToast("Alteração salva neste dispositivo."));
            }}
          >
            <Icon name="refresh" size={13} />
            {t("common.retry")}
          </button>
          <button
            type="button"
            className="iconBtn"
            aria-label={t("system.dismiss")}
            onClick={() => setLocalError(null)}
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
