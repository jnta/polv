import { describe, expect, it } from "vitest";
import { formatTokens, limitBars, parseUsage, unwrapEnvelope } from "./usage";

const NOW = new Date(2026, 11, 20, 0, 0, 0).getTime();
const RESETS = new Date(2027, 0, 1, 0, 0, 0).getTime();

function fixture(overrides: Record<string, unknown> = {}) {
  return {
    limits: {
      location: {},
      data: {
        workspace: { id: "w1", name: "Mock Workspace" },
        go: {
          rolling: { percent: 20, limited: false, resetsAt: NOW + 3_600_000 },
          weekly: { percent: 40, limited: false, resetsAt: NOW + 3 * 86_400_000 },
          monthly: { percent: 55, limited: false, resetsAt: RESETS },
        },
        budgets: [{ id: "b1", limit: 50, spent: 12.5, scope: "combined", resetsAt: RESETS }],
      },
    },
    stats: {
      data: {
        range: { from: new Date(2026, 11, 1).getTime(), to: NOW },
        tokens: { input: 1000, output: 500, reasoning: 0 },
        cost: 0.42,
      },
    },
    ...overrides,
  };
}

describe("usage parsing", () => {
  it("unwraps API envelopes and treats data:null as unavailable", () => {
    expect(unwrapEnvelope({ data: { a: 1 } })).toEqual({ a: 1 });
    expect(unwrapEnvelope({ a: 1 })).toEqual({ a: 1 });
    expect(parseUsage({ limits: { location: {}, data: null }, stats: null }, NOW)).toBeNull();
    expect(parseUsage(null, NOW)).toBeNull();
  });

  it("computes real dates, tokens, ideal point and verdict from the monthly window", () => {
    const parsed = parseUsage(fixture(), NOW);
    expect(parsed).not.toBeNull();
    if (!parsed) return;
    expect(parsed.tokensUsed).toBe(1500);
    expect(formatTokens(parsed.tokensUsed)).toBe("1,5 mil");
    expect(parsed.cycleFrom).toBe(new Date(2026, 11, 1).getTime());
    expect(parsed.cycleTo).toBe(NOW);
    expect(parsed.renewal).toBe(RESETS);
    expect(parsed.idealPercent).toBe(61);
    expect(parsed.monthlyPercent).toBe(55);
    expect(parsed.verdictKind).toBe("within");
    expect(parsed.verdictLabel).toBe("Dentro do limite projetado");
    expect(parsed.consequence).toContain("duram até a renovação");
    expect(parsed.windows).toHaveLength(3);
    expect(parsed.budgets[0]).toMatchObject({ spent: 12.5, limit: 50 });
  });

  it("reports above-limit verdict and consequence when usage is ahead of the ideal point", () => {
    const usage = fixture();
    const limits = (usage.limits.data as { go: { monthly: { percent: number } } }).go;
    limits.monthly.percent = 85;
    const parsed = parseUsage(usage, NOW);
    expect(parsed?.idealPercent).toBe(61);
    expect(parsed?.verdictKind).toBe("above");
    expect(parsed?.verdictLabel).toBe("Acima do limite projetado");
    expect(parsed?.consequence).toContain("acabam em");
    expect(parsed?.consequence).toContain("antes de renovar");
  });

  it("exposes exactly three limit bars (5h, week, month) with resets", () => {
    const parsed = parseUsage(fixture(), NOW);
    const bars = limitBars(parsed);
    expect(bars.map((b) => b.key)).toEqual(["rolling", "weekly", "monthly"]);
    expect(bars.map((b) => b.percent)).toEqual([20, 40, 55]);
    expect(bars[0].resetsAt).toBe(NOW + 3_600_000);
    expect(bars[2].resetsAt).toBe(RESETS);
    const partial = fixture();
    delete (partial.limits.data as { go: Record<string, unknown> }).go.weekly;
    expect(limitBars(parseUsage(partial, NOW))[1]).toMatchObject({
      key: "weekly",
      percent: null,
      limited: false,
      resetsAt: null,
    });
    expect(limitBars(null).every((b) => b.percent === null)).toBe(true);
  });

  it("reports limited monthly windows explicitly", () => {
    const usage = fixture();
    const data = usage.limits.data as {
      go: { monthly: { limited: boolean; percent: number } };
    };
    data.go.monthly.limited = true;
    data.go.monthly.percent = 100;
    const parsed = parseUsage(usage, NOW);
    expect(parsed?.verdictKind).toBe("limited");
    expect(parsed?.verdictLabel).toBe("Limite mensal atingido");
    expect(parsed?.consequence).toContain("limite mensal foi atingido");
  });
});
