import { describe, expect, it } from "vitest";
import {
  addDays,
  formatDateRangeBR,
  matchesPreset,
  monthMatrix,
  parseIsoDate,
  presetRange,
  sortDateRange,
  toIsoDate,
} from "./dateRange";

describe("dateRange", () => {
  it("calcula presets relativos a uma data local", () => {
    const today = new Date(2026, 11, 23, 15, 30);
    expect(presetRange("today", today)).toEqual({ from: "2026-12-23", to: "2026-12-23" });
    expect(presetRange("last7", today)).toEqual({ from: "2026-12-17", to: "2026-12-23" });
    expect(presetRange("last30", today)).toEqual({ from: "2026-11-24", to: "2026-12-23" });
    expect(presetRange("thisMonth", today)).toEqual({ from: "2026-12-01", to: "2026-12-23" });
    expect(matchesPreset({ from: "2026-12-01", to: "2026-12-23" }, "thisMonth", today)).toBe(true);
    expect(matchesPreset({ from: "2026-12-02", to: "2026-12-23" }, "thisMonth", today)).toBe(false);
  });

  it("parseia e valida datas ISO sem escorregar para outro dia", () => {
    const parsed = parseIsoDate("2026-03-08");
    expect(parsed && toIsoDate(parsed)).toBe("2026-03-08");
    expect(parseIsoDate("2026-02-30")).toBeNull();
    expect(parseIsoDate("08/03/2026")).toBeNull();
  });

  it("formata intervalos em pt-BR de forma compacta", () => {
    expect(formatDateRangeBR({ from: "2026-12-23", to: "2026-12-23" })).toBe("23 dez 2026");
    expect(formatDateRangeBR({ from: "2026-12-01", to: "2026-12-23" })).toBe("01–23 dez 2026");
    expect(formatDateRangeBR({ from: "2026-11-24", to: "2026-12-23" })).toBe(
      "24 nov – 23 dez 2026",
    );
    expect(formatDateRangeBR({ from: "2025-12-28", to: "2026-01-03" })).toBe(
      "28 dez 2025 – 03 jan 2026",
    );
  });

  it("gera matriz de calendário começando no domingo com 6 semanas", () => {
    const weeks = monthMatrix(2026, 11);
    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0][0]).toBe("2026-11-29");
    expect(weeks[5][6]).toBe("2027-01-09");
  });

  it("normaliza intervalo invertido e soma dias", () => {
    expect(sortDateRange("2026-12-23", "2026-12-01")).toEqual({
      from: "2026-12-01",
      to: "2026-12-23",
    });
    expect(toIsoDate(addDays(new Date(2026, 11, 31), 1))).toBe("2027-01-01");
  });
});
