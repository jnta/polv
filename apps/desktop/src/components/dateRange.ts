export interface DateRange {
  from: string;
  to: string;
}

export type DateRangePreset = "today" | "last7" | "last30" | "thisMonth";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS_SHORT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseIsoDate(value: string): Date | null {
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function presetRange(preset: DateRangePreset, today = new Date()): DateRange {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  switch (preset) {
    case "today":
      return { from: toIsoDate(day), to: toIsoDate(day) };
    case "last7":
      return { from: toIsoDate(addDays(day, -6)), to: toIsoDate(day) };
    case "last30":
      return { from: toIsoDate(addDays(day, -29)), to: toIsoDate(day) };
    case "thisMonth":
      return { from: toIsoDate(startOfMonth(day)), to: toIsoDate(day) };
  }
}

export function matchesPreset(
  range: DateRange,
  preset: DateRangePreset,
  today = new Date(),
): boolean {
  const expected = presetRange(preset, today);
  return range.from === expected.from && range.to === expected.to;
}

export function sortDateRange(from: string, to: string): DateRange {
  return from <= to ? { from, to } : { from: to, to: from };
}

export function formatDayBR(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  return `${String(date.getDate()).padStart(2, "0")} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatShortBR(iso: string, withYear: boolean): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  const base = `${String(date.getDate()).padStart(2, "0")} ${MONTHS_SHORT[date.getMonth()]}`;
  return withYear ? `${base} ${date.getFullYear()}` : base;
}

export function formatDateRangeBR(range: DateRange): string {
  const from = parseIsoDate(range.from);
  const to = parseIsoDate(range.to);
  if (!from || !to) return `${range.from} – ${range.to}`;
  if (range.from === range.to) return formatDayBR(range.from);
  if (from.getFullYear() === to.getFullYear() && from.getMonth() === to.getMonth()) {
    return `${String(from.getDate()).padStart(2, "0")}–${formatDayBR(range.to)}`;
  }
  if (from.getFullYear() === to.getFullYear()) {
    return `${formatShortBR(range.from, false)} – ${formatDayBR(range.to)}`;
  }
  return `${formatDayBR(range.from)} – ${formatDayBR(range.to)}`;
}

export function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(
    new Date(year, month, 1),
  );
}

export function weekdayLabels(): string[] {
  const formatter = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });
  const sunday = new Date(2023, 0, 1);
  return Array.from({ length: 7 }, (_, index) =>
    formatter.format(addDays(sunday, index)).replace(".", ""),
  );
}

export function monthMatrix(year: number, month: number): string[][] {
  const first = new Date(year, month, 1);
  const start = addDays(first, -first.getDay());
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => toIsoDate(addDays(start, week * 7 + day))),
  );
}
