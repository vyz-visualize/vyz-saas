import { describe, expect, it, vi } from "vitest";
import type { GbpPerformanceResponse } from "./google-business-profile";

vi.mock("server-only", () => ({}));

const { formatGbpLocationName, normalizeGbpLocationId } = await import(
  "@/server/integrations/providers/google-business-profile"
);
const { buildGbpPerformanceUrl, GBP_DAILY_METRICS, mapGbpTimeSeriesToDaily } = await import(
  "./google-business-profile"
);

describe("Google Meu Negócio (Google Business Profile)", () => {
  it("normaliza diferentes formatos de locationId para locations/{id}", () => {
    expect(normalizeGbpLocationId("123456789")).toBe("locations/123456789");
    expect(normalizeGbpLocationId("locations/123456789")).toBe("locations/123456789");
    expect(normalizeGbpLocationId("accounts/999/locations/123456789/")).toBe("locations/123456789");
  });

  it("formata o nome amigável do local com a cidade sem duplicar", () => {
    expect(formatGbpLocationName({ title: "Clínica Vyz", storefrontAddress: { locality: "Salvador" } })).toBe("Clínica Vyz · Salvador");
    expect(formatGbpLocationName({ title: "Clínica Vyz Salvador", storefrontAddress: { locality: "Salvador" } })).toBe("Clínica Vyz Salvador");
    expect(formatGbpLocationName({}, "Conta Principal")).toBe("Conta Principal");
  });

  it("monta a URL oficial de fetchMultiDailyMetricsTimeSeries com todas as 7 métricas", () => {
    const url = buildGbpPerformanceUrl("locations/42", { from: "2026-12-01", to: "2026-12-25" });
    const parsed = new URL(url);
    expect(parsed.origin).toBe("https://businessprofileperformance.googleapis.com");
    expect(parsed.pathname).toBe("/v1/locations/42:fetchMultiDailyMetricsTimeSeries");
    expect(parsed.searchParams.getAll("dailyMetrics")).toEqual([...GBP_DAILY_METRICS]);
    expect(parsed.searchParams.get("dailyRange.start_date.year")).toBe("2026");
    expect(parsed.searchParams.get("dailyRange.start_date.month")).toBe("12");
    expect(parsed.searchParams.get("dailyRange.start_date.day")).toBe("1");
    expect(parsed.searchParams.get("dailyRange.end_date.day")).toBe("25");
  });

  it("agrega impressões de Busca, Maps, cliques no site, rotas e ligações por dia", () => {
    const response: GbpPerformanceResponse = {
      multiDailyMetricTimeSeries: [
        {
          dailyMetricTimeSeries: [
            {
              dailyMetric: "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
              timeSeries: {
                datedValues: [
                  { date: { year: 2026, month: 12, day: 20 }, value: "100" },
                  { date: { year: 2026, month: 11, day: 1 }, value: "999" }, // fora do intervalo
                ],
              },
            },
            {
              dailyMetric: "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
              timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 20 }, value: "250" }] },
            },
            {
              dailyMetric: "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
              timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 20 }, value: "80" }] },
            },
            {
              dailyMetric: "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
              timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 20 }, value: "120" }] },
            },
            {
              dailyMetric: "WEBSITE_CLICKS",
              timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 20 }, value: "35" }] },
            },
            {
              dailyMetric: "BUSINESS_DIRECTION_REQUESTS",
              timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 20 }, value: "18" }] },
            },
            {
              dailyMetric: "CALL_CLICKS",
              timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 20 }, value: "9" }] },
            },
          ],
        },
      ],
    };

    const { daily, summary } = mapGbpTimeSeriesToDaily(response, { from: "2026-12-01", to: "2026-12-25" });
    expect(summary).toEqual({
      searchImpressions: 350,
      mapsImpressions: 200,
      websiteClicks: 35,
      callClicks: 9,
      directionRequests: 18,
    });
    expect(daily).toHaveLength(3);
    expect(daily.find((d) => d.channel === "Busca Google")).toMatchObject({
      date: "2026-12-20",
      sessions: 350,
      engagedSessions: 35,
      keyEvents: 35,
    });
    expect(daily.find((d) => d.channel === "Google Maps")).toMatchObject({
      date: "2026-12-20",
      sessions: 200,
      engagedSessions: 18,
      keyEvents: 18,
    });
    expect(daily.find((d) => d.channel === "Ligações")).toMatchObject({
      date: "2026-12-20",
      sessions: 9,
      transactions: 9,
    });
  });

  it("retorna lista vazia quando não há métricas no período", () => {
    const { daily, summary } = mapGbpTimeSeriesToDaily({}, { from: "2026-12-01", to: "2026-12-25" });
    expect(daily).toEqual([]);
    expect(summary.searchImpressions).toBe(0);
  });
});
