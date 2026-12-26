import { describe, expect, it } from "vitest";
import { calculateBudgetPacing } from "./pacing";
import { detectPredictiveAnomalies, type DailyKpiPoint } from "./anomalies";
import { buildMmmReallocationPlan } from "./mmm-advisor";

describe("Pacing de Verba (Burn Rate)", () => {
  it("identifica 'No ritmo' quando o gasto acompanha o calendário", () => {
    const res = calculateBudgetPacing({
      budget: 30000,
      spent: 15000,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-30",
      today: "2026-12-15",
    });
    expect(res).not.toBeNull();
    expect(res!.status).toBe("on_track");
    expect(res!.label).toBe("No ritmo");
    expect(res!.elapsedPct).toBeCloseTo(0.5, 2);
    expect(res!.spentPct).toBeCloseTo(0.5, 2);
    expect(res!.dailyBurnRate).toBeCloseTo(1000, 1);
    expect(res!.projectedSpend).toBeCloseTo(30000, 0);
  });

  it("identifica 'Risco de estouro' quando a projeção ultrapassa +10%", () => {
    const res = calculateBudgetPacing({
      budget: 30000,
      spent: 18000,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-30",
      today: "2026-12-15",
    });
    expect(res!.status).toBe("overpacing");
    expect(res!.label).toBe("Risco de estouro");
    expect(res!.projectedSpend).toBeCloseTo(36000, 0);
  });

  it("identifica 'Abaixo do ritmo' quando a projeção fica 15%+ abaixo", () => {
    const res = calculateBudgetPacing({
      budget: 30000,
      spent: 10000,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-30",
      today: "2026-12-15",
    });
    expect(res!.status).toBe("underpacing");
    expect(res!.label).toBe("Abaixo do ritmo");
  });
});

describe("Anomalias Preditivas (z-score)", () => {
  it("detecta alta crítica de CPA e queda crítica de ROAS fora da baseline", () => {
    const series: DailyKpiPoint[] = Array.from({ length: 14 }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, "0")}`,
      spend: 1000 + (i % 2 === 0 ? 30 : -30),
      impressions: 50000,
      clicks: 1000,
      conversions: 40 + (i % 2 === 0 ? 1 : -1),
      revenue: 4000 + (i % 2 === 0 ? 100 : -100),
    }));
    // Dia 15: CPA dispara (conversões despencam) e ROAS despenca
    series.push({
      date: "2026-12-15",
      spend: 1050,
      impressions: 50000,
      clicks: 980,
      conversions: 12,
      revenue: 1100,
    });

    const anomalies = detectPredictiveAnomalies(series);
    const cpa = anomalies.find((a) => a.metric === "cpa");
    const roas = anomalies.find((a) => a.metric === "roas");
    expect(cpa).toBeDefined();
    expect(cpa!.severity).toBe("critical");
    expect(cpa!.direction).toBe("up");
    expect(roas).toBeDefined();
    expect(roas!.severity).toBe("critical");
    expect(roas!.direction).toBe("down");
  });

  it("retorna lista vazia quando não há histórico suficiente", () => {
    expect(detectPredictiveAnomalies([])).toEqual([]);
  });
});

describe("MMM Acionável — Realocação de verba", () => {
  it("indica graciosamente quando faltam canais ou histórico", () => {
    const plan = buildMmmReallocationPlan([
      { channelId: "meta", channelName: "Meta Ads", monthlySpend: 10000, monthlyRevenue: 30000, monthlyConversions: 100, monthsOfHistory: 1 },
    ]);
    expect(plan.ready).toBe(false);
    if (!plan.ready) expect(plan.missingItems.length).toBeGreaterThan(0);
  });

  it("sugere realocação concreta com impacto incremental estimado quando há diferença de eficiência", () => {
    const plan = buildMmmReallocationPlan([
      { channelId: "meta", channelName: "Meta Ads", monthlySpend: 20000, monthlyRevenue: 90000, monthlyConversions: 300, monthsOfHistory: 6 },
      { channelId: "google", channelName: "Google Ads", monthlySpend: 15000, monthlyRevenue: 30000, monthlyConversions: 120, monthsOfHistory: 6 },
    ]);
    expect(plan.ready).toBe(true);
    if (plan.ready) {
      expect(plan.confidence).toBe("high");
      expect(plan.moves.length).toBe(1);
      expect(plan.moves[0].fromChannelId).toBe("google");
      expect(plan.moves[0].toChannelId).toBe("meta");
      expect(plan.moves[0].shiftAmount).toBeGreaterThan(0);
      expect(plan.moves[0].estimatedIncrementalRevenue).toBeGreaterThan(0);
    }
  });
});
