import "server-only";

// Google Search Console (Search Analytics API v3) -> AnalyticsDataset (analytics_daily).
// Busca séries diárias (dimensions: ["date"]) com cliques, impressões, CTR e posição média.
// Mapeia cliques -> sessions/engagedSessions e impressões -> users, mantendo keyEvents,
// transactions e revenue em 0 para não misturar métricas de SEO com receita/conversões do GA4.
// Docs: developers.google.com/webmaster-tools/v1/searchanalytics/query

import type { AnalyticsDataset, AnalyticsDay } from "@/features/sync/analytics";
import type { SyncRange } from "@/features/sync/dates";
import { fetchJson } from "@/server/integrations/providers/http";
import { bearer } from "@/server/integrations/providers/oauth2";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const SEARCH_ANALYTICS_BASE = "https://searchconsole.googleapis.com/webmasters/v3/sites";
export const GSC_CHANNEL = "Google Search (SEO)";

export type SearchConsoleRow = {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
};

export type SearchConsoleQueryResponse = {
  rows?: SearchConsoleRow[];
  responseAggregationType?: string;
};

export type SearchConsoleSummary = {
  clicks: number;
  impressions: number;
  /** CTR ponderado (0 a 1). */
  ctr: number;
  /** Posição média ponderada por impressões (0 se sem impressões). */
  avgPosition: number;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Converte linhas da Search Analytics API (dimensions: ["date"]) em linhas de analytics_daily. */
export function mapSearchConsoleRows(
  rows: readonly SearchConsoleRow[],
  range: { from: string; to: string },
): AnalyticsDay[] {
  const byDate = new Map<string, AnalyticsDay>();
  for (const r of rows) {
    const date = r.keys?.[0]?.trim() ?? "";
    if (!ISO_DATE.test(date) || date < range.from || date > range.to) continue;
    const clicks = Math.max(0, Math.round(Number(r.clicks ?? 0) || 0));
    const impressions = Math.max(0, Math.round(Number(r.impressions ?? 0) || 0));
    const prev = byDate.get(date);
    if (!prev) {
      byDate.set(date, {
        date,
        channel: GSC_CHANNEL,
        sessions: clicks,
        users: impressions,
        newUsers: 0,
        engagedSessions: clicks,
        keyEvents: 0,
        transactions: 0,
        revenue: 0,
      });
    } else {
      prev.sessions += clicks;
      prev.users += impressions;
      prev.engagedSessions += clicks;
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Resumo agregado (cliques, impressões, CTR e posição média ponderada) das linhas do GSC. */
export function summarizeSearchConsoleRows(rows: readonly SearchConsoleRow[]): SearchConsoleSummary {
  let clicks = 0;
  let impressions = 0;
  let weightedPos = 0;
  for (const r of rows) {
    const c = Math.max(0, Number(r.clicks ?? 0) || 0);
    const imp = Math.max(0, Number(r.impressions ?? 0) || 0);
    const pos = Math.max(0, Number(r.position ?? 0) || 0);
    clicks += c;
    impressions += imp;
    weightedPos += pos * imp;
  }
  return {
    clicks: Math.round(clicks),
    impressions: Math.round(impressions),
    ctr: impressions > 0 ? clicks / impressions : 0,
    avgPosition: impressions > 0 ? Math.round((weightedPos / impressions) * 100) / 100 : 0,
  };
}

export async function fetchSearchConsoleDataset(
  account: SyncAccount & { platform: "search_console" },
  range: SyncRange,
): Promise<AnalyticsDataset> {
  const token = await getValidAccessToken(account.connectionId);
  const siteUrl = account.externalId.trim();
  const url = `${SEARCH_ANALYTICS_BASE}/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  const res = await fetchJson<SearchConsoleQueryResponse>(url, {
    method: "POST",
    headers: { ...bearer(token), "Content-Type": "application/json" },
    body: JSON.stringify({
      startDate: range.from,
      endDate: range.to,
      dimensions: ["date"],
      rowLimit: 25000,
    }),
    label: "Search Console: searchAnalytics",
    rejectCode: "provedor_recusou",
    timeoutMs: 30_000,
  });

  return {
    platform: "search_console",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapSearchConsoleRows(res.rows ?? [], range),
  };
}
