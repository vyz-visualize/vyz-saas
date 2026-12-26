import { describe, expect, it } from "vitest";
import { computeHoldRate, computeHookRate, evaluateCreativeFatigue, fatigueFromCreative } from "./intelligence";
import { metricsOfGallery, sortCreatives, sortOptions } from "./creative-sort";

describe("Creative Intelligence — Hook Rate e Hold Rate", () => {
  it("calcula Hook Rate (video_3s_views / impressions) e retorna null para não-vídeo ou zero impressões", () => {
    expect(computeHookRate(350, 1000)).toBeCloseTo(0.35, 5);
    expect(computeHookRate(0, 1000)).toBe(0);
    expect(computeHookRate(null, 1000)).toBeNull();
    expect(computeHookRate(undefined, 1000)).toBeNull();
    expect(computeHookRate(350, 0)).toBeNull();
    expect(computeHookRate(350, null)).toBeNull();
  });

  it("calcula Hold Rate (thruplay / video_3s_views) e retorna null quando indisponível", () => {
    expect(computeHoldRate(120, 400)).toBeCloseTo(0.3, 5);
    expect(computeHoldRate(0, 400)).toBe(0);
    expect(computeHoldRate(null, 400)).toBeNull();
    expect(computeHoldRate(120, 0)).toBeNull();
    expect(computeHoldRate(120, null)).toBeNull();
  });
});

describe("Creative Intelligence — Fadiga Criativa", () => {
  it("classifica como Em fadiga quando CTR cai >= 15% e frequência sobe >= 15%", () => {
    const res = evaluateCreativeFatigue({
      prior: { impressions: 4000, ctr: 0.02, frequency: 1.8, cpa: 25 },
      recent: { impressions: 4200, ctr: 0.015, frequency: 2.3, cpa: 32 },
    });
    expect(res.status).toBe("fatigued");
    expect(res.label).toBe("Em fadiga");
    expect(res.score).toBe(2);
  });

  it("classifica como Em fadiga quando CTR cai >= 15% e CPA sobe >= 20%", () => {
    const res = evaluateCreativeFatigue({
      prior: { impressions: 3000, ctr: 0.02, frequency: null, cpa: 20 },
      recent: { impressions: 3000, ctr: 0.016, frequency: null, cpa: 26 },
    });
    expect(res.status).toBe("fatigued");
    expect(res.label).toBe("Em fadiga");
  });

  it("classifica como Atenção em sinal moderado de queda de CTR ou alta de frequência", () => {
    const res = evaluateCreativeFatigue({
      prior: { impressions: 3000, ctr: 0.02, frequency: 1.5 },
      recent: { impressions: 3000, ctr: 0.018, frequency: 1.6 },
    });
    expect(res.status).toBe("attention");
    expect(res.label).toBe("Atenção");
    expect(res.score).toBe(1);
  });

  it("classifica como Saudável quando métricas permanecem estáveis", () => {
    const res = evaluateCreativeFatigue({
      prior: { impressions: 3000, ctr: 0.02, frequency: 1.4 },
      recent: { impressions: 3200, ctr: 0.021, frequency: 1.45 },
    });
    expect(res.status).toBe("healthy");
    expect(res.label).toBe("Saudável");
    expect(res.score).toBe(0);
  });

  it("usa fallback de janela única quando não há divisão temporal", () => {
    expect(evaluateCreativeFatigue({ single: { frequency: 4.8, ctr: 0.012, impressions: 5000 } }).status).toBe("fatigued");
    expect(evaluateCreativeFatigue({ single: { frequency: 2.8, ctr: 0.015, impressions: 3000 } }).status).toBe("attention");
    expect(evaluateCreativeFatigue({ single: { frequency: 1.4, ctr: 0.018, impressions: 3000 } }).status).toBe("healthy");
  });

  it("integra holdRate e fadiga na ordenação de criativos", () => {
    const items = [
      {
        id: "a",
        spend: 100,
        value: 300,
        conversions: 5,
        roas: 3,
        linkCtr: 0.02,
        frequency: 1.3,
        result: { label: "leads", value: 5 },
        costPerResult: 20,
        hasRevenue: true,
        hookRate: 0.3,
        holdRate: 0.25,
        fatigue: null,
      },
      {
        id: "b",
        spend: 120,
        value: 200,
        conversions: 3,
        roas: 1.6,
        linkCtr: 0.006,
        frequency: 4.6,
        result: { label: "leads", value: 3 },
        costPerResult: 40,
        hasRevenue: true,
        hookRate: 0.4,
        holdRate: 0.45,
        fatigue: { frequencyChange: 0.3, ctrChange: -0.25 },
      },
    ];
    const opts = sortOptions(items.map(metricsOfGallery));
    expect(opts.some((o) => o.id === "holdRate")).toBe(true);
    expect(opts.some((o) => o.id === "fatigue")).toBe(true);

    const byHold = sortCreatives(items, metricsOfGallery, "holdRate", "desc");
    expect(byHold.map((x) => x.id)).toEqual(["b", "a"]);

    const byFatigue = sortCreatives(items, metricsOfGallery, "fatigue", "desc");
    expect(byFatigue.map((x) => x.id)).toEqual(["b", "a"]);

    expect(fatigueFromCreative({ fatigue: items[1].fatigue, frequency: 4.6, linkCtr: 0.006 }).status).toBe("fatigued");
  });
});
