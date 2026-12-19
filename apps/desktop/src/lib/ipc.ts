import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { t } from "../i18n/ptBR";

export class IpcError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "IpcError";
    this.code = code;
  }
}

function normalizeError(raw: unknown): IpcError {
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const code = typeof obj.code === "string" ? obj.code : "error";
    const message =
      typeof obj.message === "string"
        ? obj.message
        : typeof obj.error === "string"
          ? obj.error
          : t("error.generic");
    return new IpcError(code, message);
  }
  return new IpcError("error", typeof raw === "string" ? raw : t("error.generic"));
}

function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function invoke<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  if (inTauri()) {
    try {
      return await tauriInvoke<T>(command, { args });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  let response: Response;
  try {
    response = await fetch(t("ui.ipc-v0", { v0: command }), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
  } catch {
    window.dispatchEvent(new CustomEvent("polv:save-error"));
    throw new IpcError("network", t("ui.nao-foi-possivel-conectar-ao-servico-loc"));
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) throw normalizeError(payload);
  const obj = payload as { ok?: boolean; data?: T } | null;
  if (obj && obj.ok === false) throw normalizeError(obj);
  if (obj && "data" in obj) return obj.data as T;
  return payload as T;
}
