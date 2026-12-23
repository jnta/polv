import { t } from "../../i18n/ptBR";
export interface UsageWindow {
  percent: number;
  limited: boolean;
  resetsAt?: number;
}

export interface UsageBudget {
  id?: string;
  scope?: string;
  limit: number;
  spent: number;
  resetsAt?: number;
}

export type LimitKey = "rolling" | "weekly" | "monthly";

export interface LimitBar {
  key: LimitKey;
  percent: number | null;
  limited: boolean;
  resetsAt: number | null;
}

export interface UsageSummary {
  windows: { key: string; label: string; window: UsageWindow }[];
  budgets: UsageBudget[];
  tokensUsed: number;
  cost: number | null;
  sessions: number | null;
  prompts: number | null;
  cycleFrom: number | null;
  cycleTo: number | null;
  renewal: number | null;
  monthlyPercent: number | null;
  idealPercent: number;
  elapsedPercent: number;
  verdictKind: "above" | "within" | "limited" | "unknown";
  verdictLabel: string;
  consequence: string;
}

const DAY = 86_400_000;

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function unwrapPayload(value: unknown): unknown {
  if (value && typeof value === "object" && !Array.isArray(value) && "data" in value) {
    return (value as Record<string, unknown>).data;
  }
  return value;
}

export const unwrapEnvelope = unwrapPayload;

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toTimestamp(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const asNumber = Number(value);
    if (Number.isFinite(asNumber)) return asNumber < 1e12 ? asNumber * 1000 : asNumber;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function parseWindow(value: unknown): UsageWindow | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  const percent = toNumber(obj.percent);
  if (percent === null) return null;
  const resetsAt = toTimestamp(obj.resetsAt);
  return {
    percent,
    limited: Boolean(obj.limited),
    ...(resetsAt !== null ? { resetsAt } : {}),
  };
}

function parseBudgets(value: unknown): UsageBudget[] {
  if (!Array.isArray(value)) return [];
  const out: UsageBudget[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const limit = toNumber(obj.limit);
    const spent = toNumber(obj.spent);
    if (limit === null || spent === null) continue;
    const resetsAt = toTimestamp(obj.resetsAt);
    out.push({
      ...(typeof obj.id === "string" ? { id: obj.id } : {}),
      ...(typeof obj.scope === "string" ? { scope: obj.scope } : {}),
      limit,
      spent,
      ...(resetsAt !== null ? { resetsAt } : {}),
    });
  }
  return out;
}

function monthlyWindow(now: number, renewal: number | null): { start: number; end: number } {
  const current = new Date(now);
  if (renewal !== null) {
    const monthEnd = new Date(current.getFullYear(), current.getMonth() + 1, 1).getTime();
    if (Math.abs(renewal - monthEnd) <= 3 * DAY) {
      const monthStart = new Date(current.getFullYear(), current.getMonth(), 1).getTime();
      return { start: monthStart, end: renewal };
    }
    const start = renewal - 30 * DAY;
    if (start < now && renewal > now) {
      return { start, end: renewal };
    }
  }
  const start = new Date(current.getFullYear(), current.getMonth(), 1).getTime();
  const end = new Date(current.getFullYear(), current.getMonth() + 1, 1).getTime();
  return { start, end };
}

export function formatShortDay(ms: number): string {
  const date = new Date(ms);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

export function formatFullDate(ms: number | null): string {
  if (ms === null) return t("ui.data-nao-informada");
  const date = new Date(ms);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatDateRange(from: number | null, to: number | null): string {
  if (from === null || to === null) return t("ui.periodo-nao-informado");
  const a = new Date(from);
  const b = new Date(to);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    if (a.getDate() === b.getDate()) return formatFullDate(from);
    return `${a.getDate()}–${b.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
  }
  if (a.getFullYear() === b.getFullYear()) {
    return `${a.getDate()} ${MONTHS[a.getMonth()]}–${b.getDate()} ${MONTHS[b.getMonth()]} ${a.getFullYear()}`;
  }
  return `${formatFullDate(from)}–${formatFullDate(to)}`;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (Math.abs(value) >= 1_000_000) {
    return t("ui.v0-mi", {
      v0: (value / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 }),
    });
  }
  if (Math.abs(value) >= 1_000) {
    return t("ui.v0-mil", {
      v0: (value / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }),
    });
  }
  return value.toLocaleString("pt-BR");
}

export const formatTokens = formatCompactNumber;

export function limitBars(summary: UsageSummary | null): LimitBar[] {
  const keys: LimitKey[] = ["rolling", "weekly", "monthly"];
  return keys.map((key) => {
    const found = summary?.windows.find((item) => item.key === key)?.window;
    return {
      key,
      percent: found ? found.percent : null,
      limited: found?.limited ?? false,
      resetsAt: found?.resetsAt ?? null,
    };
  });
}

export function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

export function parseUsage(usage: unknown, nowMs: number): UsageSummary | null {
  if (!usage || typeof usage !== "object" || Array.isArray(usage)) return null;
  const raw = usage as Record<string, unknown>;
  const limitsRaw = unwrapPayload(raw.limits);
  if (!limitsRaw || typeof limitsRaw !== "object" || Array.isArray(limitsRaw)) return null;
  const limits = limitsRaw as Record<string, unknown>;
  const statsRaw = unwrapPayload(raw.stats);
  if (!statsRaw || typeof statsRaw !== "object" || Array.isArray(statsRaw)) return null;
  const stats = statsRaw as Record<string, unknown>;

  const goRaw =
    limits.go && typeof limits.go === "object" && !Array.isArray(limits.go)
      ? (limits.go as Record<string, unknown>)
      : {};
  const rolling = parseWindow(goRaw.rolling);
  const weekly = parseWindow(goRaw.weekly);
  const monthly = parseWindow(goRaw.monthly);
  const budgets = parseBudgets(limits.budgets);

  const tokensRaw =
    stats.tokens && typeof stats.tokens === "object" && !Array.isArray(stats.tokens)
      ? (stats.tokens as Record<string, unknown>)
      : {};
  const cacheRaw =
    tokensRaw.cache && typeof tokensRaw.cache === "object" && !Array.isArray(tokensRaw.cache)
      ? (tokensRaw.cache as Record<string, unknown>)
      : {};
  const tokenParts = [
    toNumber(tokensRaw.input) ?? 0,
    toNumber(tokensRaw.output) ?? 0,
    toNumber(tokensRaw.reasoning) ?? 0,
    toNumber(tokensRaw.cacheRead) ?? toNumber(cacheRaw.read) ?? 0,
    toNumber(tokensRaw.cacheWrite) ?? toNumber(cacheRaw.write) ?? 0,
  ];
  const tokensUsed = tokenParts.reduce((sum, part) => sum + part, 0);
  const cost = toNumber(stats.cost);
  const sessions = toNumber(stats.sessions);
  const prompts = toNumber(stats.prompts);
  const rangeRaw =
    stats.range && typeof stats.range === "object" && !Array.isArray(stats.range)
      ? (stats.range as Record<string, unknown>)
      : {};
  const cycleFrom = toTimestamp(rangeRaw.from);
  const cycleTo = toTimestamp(rangeRaw.to);
  const renewal = monthly?.resetsAt ?? weekly?.resetsAt ?? budgets[0]?.resetsAt ?? null;

  const window = monthlyWindow(nowMs, renewal);
  const elapsedFraction = clamp(
    (nowMs - window.start) / Math.max(1, window.end - window.start),
    0,
    1,
  );
  const elapsedPercent = Math.round(elapsedFraction * 100);
  const idealPercent = elapsedPercent;
  const monthlyPercent = monthly ? monthly.percent : null;

  let verdictKind: UsageSummary["verdictKind"] = "unknown";
  let verdictLabel = t("ui.consumo-do-ciclo");
  if (monthly) {
    if (monthly.limited) {
      verdictKind = "limited";
      verdictLabel = t("ui.limite-mensal-atingido");
    } else if (monthly.percent > idealPercent) {
      verdictKind = "above";
      verdictLabel = t("ui.acima-do-limite-projetado");
    } else {
      verdictKind = "within";
      verdictLabel = t("ui.dentro-do-limite-projetado");
    }
  }

  let consequence = "";
  const renewalLabel = formatFullDate(renewal);
  if (monthly?.limited) {
    consequence = t("ui.o-limite-mensal-foi-atingido-a-renovacao", { v0: renewalLabel });
  } else if (monthly && monthly.percent > idealPercent) {
    const elapsedDays = Math.max(0.25, elapsedFraction * ((window.end - window.start) / DAY));
    const dailyRate = monthly.percent / elapsedDays;
    if (dailyRate > 0) {
      const daysToExhaust = Math.max(0, (100 - monthly.percent) / dailyRate);
      const exhaustedAt = nowMs + daysToExhaust * DAY;
      if (renewal !== null && exhaustedAt < renewal - DAY) {
        const daysBefore = Math.max(1, Math.round((renewal - exhaustedAt) / DAY));
        consequence = t("ui.no-ritmo-atual-os-tokens-acabam-em-v0-v1", {
          v0: formatShortDay(exhaustedAt),
          v1: daysBefore,
          v2: daysBefore === 1 ? "dia" : "dias",
        });
      } else {
        consequence = t("ui.no-ritmo-atual-os-tokens-duram-ate-a-ren", { v0: renewalLabel });
      }
    } else {
      consequence = t("ui.no-ritmo-atual-os-tokens-duram-ate-a-ren", { v0: renewalLabel });
    }
  } else if (monthly) {
    consequence = t("ui.no-ritmo-atual-os-tokens-duram-ate-a-ren", { v0: renewalLabel });
  } else if (renewal !== null) {
    consequence = t("ui.acompanhe-o-orcamento-ate-a-renovacao-em", { v0: renewalLabel });
  } else {
    consequence = t("ui.a-api-nao-informou-datas-de-renovacao-pa");
  }

  const windows: UsageSummary["windows"] = [];
  if (rolling) windows.push({ key: "rolling", label: t("ui.janela-movel"), window: rolling });
  if (weekly) windows.push({ key: "weekly", label: t("ui.semanal"), window: weekly });
  if (monthly) windows.push({ key: "monthly", label: t("ui.mensal"), window: monthly });

  return {
    windows,
    budgets,
    tokensUsed,
    cost,
    sessions,
    prompts,
    cycleFrom,
    cycleTo,
    renewal,
    monthlyPercent,
    idealPercent,
    elapsedPercent,
    verdictKind,
    verdictLabel,
    consequence,
  };
}
