import { describe, expect, it } from "vitest";
import { aggregateDashboard } from "@/features/analytics/aggregate";
import { applyMobileMetricPrefs, DEFAULT_MOBILE_SECTIONS, resolveMobileSectionOrder } from "@/features/analytics/mobile-parity";
import type { WarehouseRows } from "@/features/analytics/types";
import { parseMetaPeriodInsights } from "@/features/sync/meta-period";

const makeMetaRows = (periodSummary?: WarehouseRows["periodSummary"]): WarehouseRows => ({
  platform: "meta",
  current: { from: "2026-12-01", to: "2026-12-07", days: 7 },
  previous: { from: "2026-11-24", to: "2026-11-30", days: 7 },
  accountDaily: [
    { date: "2026-12-01", spend: 100, impressions: 5000, reach: 3000, clicks: 120, linkClicks: 100, landingPageViews: 80, addToCart: 20, initiateCheckout: 10, conversions: 5, conversionValue: 500, leads: null, messages: null, videoViews: null, videoThruplays: null, searchImpressionShare: null, searchLostIsBudget: null, searchLostIsRank: null },
    { date: "2026-12-02", spend: 100, impressions: 5000, reach: 3000, clicks: 120, linkClicks: 100, landingPageViews: 80, addToCart: 20, initiateCheckout: 10, conversions: 5, conversionValue: 500, leads: null, messages: null, videoViews: null, videoThruplays: null, searchImpressionShare: null, searchLostIsBudget: null, searchLostIsRank: null },
  ],
  campaigns: [],
  campaignDaily: [],
  ads: [],
  adDaily: [],
  breakdownDaily: [],
  searchTermDaily: [],
  products: [],
  productDaily: [],
  ...(periodSummary ? { periodSummary } : {}),
});

describe("paridade Desktop ↔ Mobile (metric_prefs e ordem dos cards)", () => {
  it("respeita metric_prefs do desktop: oculta métricas escondidas e exibe opcionais ativadas", () => {
    const view = aggregateDashboard(makeMetaRows(), { breakEvenRoas: null });
    const filtered = applyMobileMetricPrefs(view, "meta", {
      meta: { kpis: { hidden: ["cpm", "frequency"], shown: ["reach", "clicks"] } },
    });
    const ids = filtered.kpis.map((k) => k.id);
    expect(ids).not.toContain("cpm");
    expect(ids).not.toContain("frequency");
    expect(ids).toContain("reach");
    expect(ids).toContain("clicks");
  });

  it("respeita hideSpend removendo métricas derivadas de investimento", () => {
    const view = aggregateDashboard(makeMetaRows(), { breakEvenRoas: null });
    const filtered = applyMobileMetricPrefs(view, "meta", {}, { hideSpend: true });
    const ids = filtered.kpis.map((k) => k.id);
    expect(ids).not.toContain("spend");
    expect(ids).not.toContain("roas");
    expect(ids).not.toContain("cpa");
  });

  it("converte a ordem dos blocos do desktop (layout) na ordem de seções do mobile", () => {
    expect(resolveMobileSectionOrder(null)).toEqual([...DEFAULT_MOBILE_SECTIONS]);
    const order = resolveMobileSectionOrder(
      {
        "visao-geral": [
          { id: "c:rank:products:revenue:desc", x: 0, y: 0, w: 6, h: 10 },
          { id: "c:rank:creatives:roas:desc", x: 0, y: 10, w: 6, h: 10 },
          { id: "c:rank:campaigns:spend:desc", x: 0, y: 20, w: 6, h: 10 },
        ],
      },
      "vyz-ecommerce",
    );
    expect(order.slice(0, 3)).toEqual(["products", "creatives", "campaigns"]);
    // Demais seções continuam presentes depois das reordenadas
    expect(order.length).toBe(DEFAULT_MOBILE_SECTIONS.length);
  });
});

describe("alcance e frequência reais do período na Meta", () => {
  it("extrai reach e frequency diretamente do response agregado da Meta sem somar dias", () => {
    const parsed = parseMetaPeriodInsights([{ reach: "4200", frequency: "2.38", impressions: "10000" }], { from: "2026-12-01", to: "2026-12-07" });
    expect(parsed).toEqual({ from: "2026-12-01", to: "2026-12-07", reach: 4200, frequency: 2.38, impressions: 10000 });
  });

  it("calcula frequency a partir de impressions / reach quando a Meta omite frequency", () => {
    const parsed = parseMetaPeriodInsights([{ reach: "4000", impressions: "10000" }], { from: "2026-12-01", to: "2026-12-07" });
    expect(parsed).toEqual({ from: "2026-12-01", to: "2026-12-07", reach: 4000, frequency: 2.5, impressions: 10000 });
  });

  it("usa alcance e frequência deduplicados do período no aggregateDashboard quando disponíveis e faz fallback limpo quando ausentes", () => {
    const withPeriod = aggregateDashboard(
      makeMetaRows({
        current: { reach: 4200, frequency: 2.38, impressions: 10000 },
        previous: { reach: 3500, frequency: 2.0, impressions: 7000 },
      }),
      { breakEvenRoas: null },
    );
    const freq = withPeriod.kpis.find((k) => k.id === "frequency");
    const reach = withPeriod.extraKpis?.find((k) => k.id === "reach");
    expect(freq?.label).toBe("Frequência");
    expect(freq?.value).toBeCloseTo(2.38, 2);
    expect(reach?.label).toBe("Alcance");
    expect(reach?.value).toBe(4200);

    const fallback = aggregateDashboard(makeMetaRows(), { breakEvenRoas: null });
    const fbFreq = fallback.kpis.find((k) => k.id === "frequency");
    const fbReach = fallback.extraKpis?.find((k) => k.id === "reach");
    expect(fbFreq?.label).toBe("Frequência média por dia");
    expect(fbReach?.label).toBe("Alcance médio por dia");
    expect(fbReach?.value).toBe(3000);
  });
});
