import "server-only";

// Google Meu Negócio (Business Profile Performance API v1) -> AnalyticsDataset (analytics_daily).
// Endpoint:
//   GET https://businessprofileperformance.googleapis.com/v1/{location}:fetchMultiDailyMetricsTimeSeries
// Métricas buscadas:
//   - BUSINESS_IMPRESSIONS_DESKTOP_SEARCH + BUSINESS_IMPRESSIONS_MOBILE_SEARCH -> canal "Busca Google"
//   - BUSINESS_IMPRESSIONS_DESKTOP_MAPS + BUSINESS_IMPRESSIONS_MOBILE_MAPS     -> canal "Google Maps"
//   - WEBSITE_CLICKS                                                           -> engagedSessions/keyEvents em "Busca Google"
//   - BUSINESS_DIRECTION_REQUESTS                                              -> engagedSessions/keyEvents em "Google Maps"
//   - CALL_CLICKS                                                              -> canal "Ligações" (sessions/engagedSessions/keyEvents/transactions)

import type { AnalyticsDataset, AnalyticsDay } from "@/features/sync/analytics";
import type { SyncRange } from "@/features/sync/dates";
import { normalizeGbpLocationId } from "@/server/integrations/providers/google-business-profile";
import { fetchJson } from "@/server/integrations/providers/http";
import { bearer } from "@/server/integrations/providers/oauth2";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const PERFORMANCE_API = "https://businessprofileperformance.googleapis.com/v1";

export const GBP_DAILY_METRICS = [
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "WEBSITE_CLICKS",
  "CALL_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
] as const;

export type GbpDailyMetricName = (typeof GBP_DAILY_METRICS)[number];

export type GbpDatedValue = {
  date?: { year?: number; month?: number; day?: number };
  value?: string | number;
};

export type GbpMetricTimeSeries = {
  dailyMetric?: string;
  timeSeries?: { datedValues?: GbpDatedValue[] };
};

export type GbpPerformanceResponse = {
  multiDailyMetricTimeSeries?: {
    dailyMetricTimeSeries?: GbpMetricTimeSeries[];
  }[];
};

export type GbpDailySummary = {
  searchImpressions: number;
  mapsImpressions: number;
  websiteClicks: number;
  callClicks: number;
  directionRequests: number;
};

function parseIsoDateParts(iso: string): { year: string; month: string; day: string } {
  const [y, m, d] = iso.split("-");
  return { year: String(Number(y)), month: String(Number(m)), day: String(Number(d)) };
}

function formatGbpDate(d?: { year?: number; month?: number; day?: number }): string | null {
  if (!d?.year || !d?.month || !d?.day) return null;
  const y = String(d.year).padStart(4, "0");
  const m = String(d.month).padStart(2, "0");
  const day = String(d.day).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const toInt = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/** Monta a URL oficial da Business Profile Performance API para fetchMultiDailyMetricsTimeSeries. */
export function buildGbpPerformanceUrl(locationExternalId: string, range: { from: string; to: string }): string {
  const loc = normalizeGbpLocationId(locationExternalId);
  const start = parseIsoDateParts(range.from);
  const end = parseIsoDateParts(range.to);
  const qs = new URLSearchParams();
  for (const metric of GBP_DAILY_METRICS) qs.append("dailyMetrics", metric);
  qs.set("dailyRange.start_date.year", start.year);
  qs.set("dailyRange.start_date.month", start.month);
  qs.set("dailyRange.start_date.day", start.day);
  qs.set("dailyRange.end_date.year", end.year);
  qs.set("dailyRange.end_date.month", end.month);
  qs.set("dailyRange.end_date.day", end.day);
  return `${PERFORMANCE_API}/${loc}:fetchMultiDailyMetricsTimeSeries?${qs.toString()}`;
}

/** Converte a série temporal do Google Business Profile em linhas diárias de analytics_daily. */
export function mapGbpTimeSeriesToDaily(
  response: GbpPerformanceResponse,
  range: { from: string; to: string },
): { daily: AnalyticsDay[]; summary: GbpDailySummary } {
  const byDate = new Map<string, GbpDailySummary>();
  const ensure = (date: string): GbpDailySummary => {
    const existing = byDate.get(date);
    if (existing) return existing;
    const created: GbpDailySummary = {
      searchImpressions: 0,
      mapsImpressions: 0,
      websiteClicks: 0,
      callClicks: 0,
      directionRequests: 0,
    };
    byDate.set(date, created);
    return created;
  };

  for (const group of response.multiDailyMetricTimeSeries ?? []) {
    for (const series of group.dailyMetricTimeSeries ?? []) {
      const metric = series.dailyMetric;
      if (!metric) continue;
      for (const dv of series.timeSeries?.datedValues ?? []) {
        const date = formatGbpDate(dv.date);
        if (!date || date < range.from || date > range.to) continue;
        const val = toInt(dv.value);
        if (val <= 0) continue;
        const bucket = ensure(date);
        if (metric === "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH" || metric === "BUSINESS_IMPRESSIONS_MOBILE_SEARCH") {
          bucket.searchImpressions += val;
        } else if (metric === "BUSINESS_IMPRESSIONS_DESKTOP_MAPS" || metric === "BUSINESS_IMPRESSIONS_MOBILE_MAPS") {
          bucket.mapsImpressions += val;
        } else if (metric === "WEBSITE_CLICKS") {
          bucket.websiteClicks += val;
        } else if (metric === "CALL_CLICKS") {
          bucket.callClicks += val;
        } else if (metric === "BUSINESS_DIRECTION_REQUESTS") {
          bucket.directionRequests += val;
        }
      }
    }
  }

  const daily: AnalyticsDay[] = [];
  const summary: GbpDailySummary = {
    searchImpressions: 0,
    mapsImpressions: 0,
    websiteClicks: 0,
    callClicks: 0,
    directionRequests: 0,
  };

  for (const [date, d] of [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    summary.searchImpressions += d.searchImpressions;
    summary.mapsImpressions += d.mapsImpressions;
    summary.websiteClicks += d.websiteClicks;
    summary.callClicks += d.callClicks;
    summary.directionRequests += d.directionRequests;

    if (d.searchImpressions > 0 || d.websiteClicks > 0) {
      daily.push({
        date,
        channel: "Busca Google",
        sessions: d.searchImpressions,
        users: d.searchImpressions,
        newUsers: 0,
        engagedSessions: d.websiteClicks,
        keyEvents: d.websiteClicks,
        transactions: 0,
        revenue: 0,
      });
    }
    if (d.mapsImpressions > 0 || d.directionRequests > 0) {
      daily.push({
        date,
        channel: "Google Maps",
        sessions: d.mapsImpressions,
        users: d.mapsImpressions,
        newUsers: 0,
        engagedSessions: d.directionRequests,
        keyEvents: d.directionRequests,
        transactions: 0,
        revenue: 0,
      });
    }
    if (d.callClicks > 0) {
      daily.push({
        date,
        channel: "Ligações",
        sessions: d.callClicks,
        users: d.callClicks,
        newUsers: 0,
        engagedSessions: d.callClicks,
        keyEvents: d.callClicks,
        transactions: d.callClicks,
        revenue: 0,
      });
    }
  }

  return { daily, summary };
}

export async function fetchGoogleBusinessProfileDataset(
  account: SyncAccount & { platform: "google_business_profile" },
  range: SyncRange,
): Promise<AnalyticsDataset> {
  const token = await getValidAccessToken(account.connectionId);
  const url = buildGbpPerformanceUrl(account.externalId, range);
  const res = await fetchJson<GbpPerformanceResponse>(url, {
    headers: bearer(token),
    label: "Google Meu Negócio: métricas de desempenho",
    rejectCode: "provedor_recusou",
  });
  const { daily } = mapGbpTimeSeriesToDaily(res, range);

  return {
    platform: "google_business_profile",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily,
  };
}
