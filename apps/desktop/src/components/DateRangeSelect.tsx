import * as Popover from "@radix-ui/react-popover";
import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "../i18n/ptBR";
import styles from "./DateRangeSelect.module.css";
import {
  addDays,
  type DateRange,
  type DateRangePreset,
  formatDateRangeBR,
  matchesPreset,
  monthLabel,
  monthMatrix,
  parseIsoDate,
  presetRange,
  sortDateRange,
  toIsoDate,
  weekdayLabels,
} from "./dateRange";
import { Icon } from "./Icon";

const PRESETS: { id: DateRangePreset; label: string }[] = [
  { id: "today", label: t("dateRange.today") },
  { id: "last7", label: t("dateRange.last7") },
  { id: "last30", label: t("dateRange.last30") },
  { id: "thisMonth", label: t("dateRange.thisMonth") },
];

export function DateRangeSelect({
  value,
  onChange,
  label,
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [focusDate, setFocusDate] = useState(value.from);
  const [view, setView] = useState(() => {
    const base = parseIsoDate(value.from) ?? new Date();
    return { year: base.getFullYear(), month: base.getMonth() };
  });
  const gridRef = useRef<HTMLTableSectionElement>(null);

  useEffect(() => {
    if (!open) return;
    const base = parseIsoDate(value.from) ?? new Date();
    setView({ year: base.getFullYear(), month: base.getMonth() });
    setFocusDate(value.from || toIsoDate(base));
    setAnchor(null);
    setHover(null);
  }, [open, value.from]);

  const weeks = useMemo(() => monthMatrix(view.year, view.month), [view]);
  const weekdays = useMemo(() => weekdayLabels(), []);
  const todayIso = toIsoDate(new Date());
  const display = anchor
    ? hover
      ? sortDateRange(anchor, hover)
      : { from: anchor, to: anchor }
    : value;

  function focusDay(iso: string) {
    setFocusDate(iso);
    requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${iso}"]`)?.focus();
    });
  }

  function moveMonth(delta: number) {
    const next = new Date(view.year, view.month + delta, 1);
    setView({ year: next.getFullYear(), month: next.getMonth() });
    setFocusDate(toIsoDate(next));
  }

  function pickDay(iso: string) {
    if (!anchor) {
      setAnchor(iso);
      setHover(iso);
      setFocusDate(iso);
      return;
    }
    onChange(sortDateRange(anchor, iso));
    setOpen(false);
  }

  function applyPreset(preset: DateRangePreset) {
    onChange(presetRange(preset));
    setOpen(false);
  }

  function onGridKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const date = parseIsoDate(focusDate);
    if (!date) return;
    let next: Date | null = null;
    if (event.key === "ArrowLeft") next = addDays(date, -1);
    else if (event.key === "ArrowRight") next = addDays(date, 1);
    else if (event.key === "ArrowUp") next = addDays(date, -7);
    else if (event.key === "ArrowDown") next = addDays(date, 7);
    else if (event.key === "PageUp")
      next = new Date(date.getFullYear(), date.getMonth() - 1, date.getDate());
    else if (event.key === "PageDown")
      next = new Date(date.getFullYear(), date.getMonth() + 1, date.getDate());
    else if (event.key === "Home") next = addDays(date, -date.getDay());
    else if (event.key === "End") next = addDays(date, 6 - date.getDay());
    if (!next) return;
    event.preventDefault();
    const iso = toIsoDate(next);
    if (next.getMonth() !== view.month || next.getFullYear() !== view.year) {
      setView({ year: next.getFullYear(), month: next.getMonth() });
    }
    focusDay(iso);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={styles.trigger}
          aria-label={`${label}: ${formatDateRangeBR(value)}`}
        >
          <Icon name="calendar" size={15} className={styles.calendarIcon} />
          <span className={styles.value}>{formatDateRangeBR(value)}</span>
          <Icon name="chevronDown" size={14} className={styles.chevron} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={styles.content}
          align="start"
          sideOffset={6}
          collisionPadding={8}
          role="dialog"
          aria-label={label}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const initial = parseIsoDate(value.from) ? value.from : toIsoDate(new Date());
            requestAnimationFrame(() => {
              gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${initial}"]`)?.focus();
            });
          }}
        >
          <fieldset className={styles.presets} aria-label={t("dateRange.presetsLabel")}>
            {PRESETS.map((preset) => {
              const active = matchesPreset(value, preset.id);
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`${styles.preset} ${active ? styles.presetActive : ""}`}
                  aria-pressed={active}
                  onClick={() => applyPreset(preset.id)}
                >
                  {preset.label}
                </button>
              );
            })}
          </fieldset>

          <div className={styles.calendarHead}>
            <button
              type="button"
              className={styles.navBtn}
              aria-label={t("dateRange.prevMonth")}
              onClick={() => moveMonth(-1)}
            >
              <Icon name="chevronLeft" size={15} />
            </button>
            <strong className={styles.monthLabel} aria-live="polite">
              {monthLabel(view.year, view.month)}
            </strong>
            <button
              type="button"
              className={styles.navBtn}
              aria-label={t("dateRange.nextMonth")}
              onClick={() => moveMonth(1)}
            >
              <Icon name="chevronRight" size={15} />
            </button>
          </div>

          <table className={styles.calendar} aria-label={t("dateRange.calendarLabel")}>
            <thead>
              <tr>
                {weekdays.map((day) => (
                  <th key={day} scope="col" className={styles.weekday}>
                    {day.slice(0, 1).toUpperCase()}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody
              ref={gridRef}
              onKeyDown={onGridKeyDown}
              onMouseLeave={() => {
                if (anchor) setHover(anchor);
              }}
            >
              {weeks.map((week) => (
                <tr key={week[0]}>
                  {week.map((iso) => {
                    const date = parseIsoDate(iso);
                    const outside = !date || date.getMonth() !== view.month;
                    const inRange = iso >= display.from && iso <= display.to;
                    const isStart = iso === display.from;
                    const isEnd = iso === display.to;
                    const isToday = iso === todayIso;
                    const classes = [
                      styles.day,
                      outside ? styles.dayOutside : "",
                      inRange ? styles.dayInRange : "",
                      isStart ? styles.dayStart : "",
                      isEnd ? styles.dayEnd : "",
                      isToday ? styles.dayToday : "",
                    ]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <td key={iso}>
                        <button
                          type="button"
                          className={classes}
                          data-day={iso}
                          tabIndex={iso === focusDate ? 0 : -1}
                          aria-label={formatDateRangeBR({ from: iso, to: iso })}
                          aria-pressed={isStart || isEnd}
                          onClick={() => pickDay(iso)}
                          onFocus={() => setFocusDate(iso)}
                          onMouseEnter={() => {
                            if (anchor) setHover(iso);
                          }}
                        >
                          {date ? date.getDate() : ""}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          <div className={styles.footer}>
            <span>{anchor ? t("dateRange.pickEnd") : t("dateRange.hint")}</span>
            <strong>{formatDateRangeBR(display)}</strong>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
