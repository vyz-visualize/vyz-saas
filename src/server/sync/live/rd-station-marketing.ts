import "server-only";

// RD Station Marketing Analytics API -> AnalyticsDataset (analytics_daily).
// Endpoints oficiais:
//   GET https://api.rd.services/platform/analytics/emails?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
//   GET https://api.rd.services/platform/analytics/conversions?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
//   GET https://api.rd.services/platform/analytics/funnel?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
// Mapeamento em analytics_daily:
//   Canal "RD Station · E-mail" (por dia de envio):
//     sessions        -> e-mails entregues (email_delivered_count)
//     users           -> contatos impactados (contacts_count || delivered)
//     engagedSessions -> e-mails abertos (email_opened_count)
//     keyEvents       -> cliques em links (email_clicked_count)
//     transactions    -> bounces + descadastros (email_bounced_count + email_unsubscribed_count)
//   Canal "RD Station · Conversões" (consolidado no período, gravado em range.to):
//     sessions        -> visitas em LPs/formulários (visits_count)
//     users           -> visitantes (visits_count || visitors)
//     newUsers        -> novos leads / conversões (conversion_count || leads)
//     engagedSessions -> conversões (conversion_count)
//     keyEvents       -> oportunidades/conversões (opportunities || conversion_count)
//     transactions    -> vendas do funil (sales)

import type { AnalyticsDataset, AnalyticsDay } from "@/features/sync/analytics";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { fetchJson } from "@/server/integrations/providers/http";
import { bearer } from "@/server/integrations/providers/oauth2";
import { RD_MARKETING_API } from "@/server/integrations/providers/rd-station-marketing";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

export const RD_EMAIL_CHANNEL = "RD Station · E-mail";
export const RD_CONVERSIONS_CHANNEL = "RD Station · Conversões";

export type RdEmailAnalyticsItem = {
  campaign_id?: string | number;
  campaign_name?: string;
  send_at?: string | null;
  contacts_count?: number | string;
  email_delivered_count?: number | string;
  email_opened_count?: number | string;
  email_clicked_count?: number | string;
  email_bounced_count?: number | string;
  email_unsubscribed_count?: number | string;
  email_dropped_count?: number | string;
};

export type RdConversionAnalyticsItem = {
  asset_id?: string | number;
  asset_identifier?: string;
  asset_type?: string;
  visits_count?: number | string;
  conversion_count?: number | string;
  conversion_rate?: number | string;
};

export type RdFunnelAnalyticsResponse = {
  visitors?: number | string;
  leads?: number | string;
  qualified_leads?: number | string;
  opportunities?: number | string;
  sales?: number | string;
};

export type RdMarketingSummary = {
  emailsDelivered: number;
  emailsOpened: number;
  emailsClicked: number;
  emailsBounced: number;
  visits: number;
  conversions: number;
  leads: number;
  sales: number;
};

const toInt = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

function parseRdDate(raw: string | null | undefined, timeZone: string): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return localDate(d, timeZone);
}

/** Mapeia respostas dos endpoints de analytics do RD Station Marketing para AnalyticsDay[]. */
export function mapRdStationMarketingToDaily(input: {
  emails: RdEmailAnalyticsItem[];
  conversions: RdConversionAnalyticsItem[];
  funnel?: RdFunnelAnalyticsResponse | null;
  range: { from: string; to: string };
  timeZone: string;
}): { daily: AnalyticsDay[]; summary: RdMarketingSummary } {
  const emailByDate = new Map<
    string,
    { delivered: number; contacts: number; opened: number; clicked: number; bounces: number }
  >();

  const summary: RdMarketingSummary = {
    emailsDelivered: 0,
    emailsOpened: 0,
    emailsClicked: 0,
    emailsBounced: 0,
    visits: 0,
    conversions: 0,
    leads: 0,
    sales: 0,
  };

  for (const item of input.emails) {
    const date = parseRdDate(item.send_at, input.timeZone) ?? input.range.to;
    if (date < input.range.from || date > input.range.to) continue;
    const delivered = toInt(item.email_delivered_count);
    const contacts = toInt(item.contacts_count) || delivered;
    const opened = toInt(item.email_opened_count);
    const clicked = toInt(item.email_clicked_count);
    const bounces = toInt(item.email_bounced_count) + toInt(item.email_unsubscribed_count) + toInt(item.email_dropped_count);
    if (delivered === 0 && contacts === 0 && opened === 0 && clicked === 0) continue;

    const bucket = emailByDate.get(date) ?? { delivered: 0, contacts: 0, opened: 0, clicked: 0, bounces: 0 };
    bucket.delivered += delivered;
    bucket.contacts += contacts;
    bucket.opened += opened;
    bucket.clicked += clicked;
    bucket.bounces += bounces;
    emailByDate.set(date, bucket);

    summary.emailsDelivered += delivered;
    summary.emailsOpened += opened;
    summary.emailsClicked += clicked;
    summary.emailsBounced += bounces;
  }

  const daily: AnalyticsDay[] = [];
  for (const [date, b] of [...emailByDate.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    daily.push({
      date,
      channel: RD_EMAIL_CHANNEL,
      sessions: b.delivered,
      users: b.contacts,
      newUsers: 0,
      engagedSessions: b.opened,
      keyEvents: b.clicked,
      transactions: b.bounces,
      revenue: 0,
    });
  }

  let totalVisits = 0;
  let totalConversions = 0;
  for (const conv of input.conversions) {
    totalVisits += toInt(conv.visits_count);
    totalConversions += toInt(conv.conversion_count);
  }
  const funnelVisitors = toInt(input.funnel?.visitors);
  const funnelLeads = toInt(input.funnel?.leads);
  const funnelOpportunities = toInt(input.funnel?.opportunities);
  const funnelSales = toInt(input.funnel?.sales);

  const visits = Math.max(totalVisits, funnelVisitors);
  const conversions = Math.max(totalConversions, funnelLeads);
  summary.visits = visits;
  summary.conversions = conversions;
  summary.leads = funnelLeads || totalConversions;
  summary.sales = funnelSales;

  if (visits > 0 || conversions > 0 || funnelOpportunities > 0 || funnelSales > 0) {
    daily.push({
      date: input.range.to,
      channel: RD_CONVERSIONS_CHANNEL,
      sessions: visits,
      users: visits,
      newUsers: conversions,
      engagedSessions: conversions,
      keyEvents: funnelOpportunities || conversions,
      transactions: funnelSales,
      revenue: 0,
    });
  }

  return { daily, summary };
}

async function optionalFetch<T>(p: Promise<T>, label: string): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    console.warn(`[vyz] RD Station Marketing: ${label} ficou de fora`, err instanceof Error ? err.message.slice(0, 300) : err);
    return null;
  }
}

export async function fetchRdStationMarketingDataset(
  account: SyncAccount & { platform: "rd_station_marketing" },
  range: SyncRange,
): Promise<AnalyticsDataset> {
  const token = await getValidAccessToken(account.connectionId);
  const qs = new URLSearchParams({ start_date: range.from, end_date: range.to }).toString();

  const [emailsRes, conversionsRes, funnelRes] = await Promise.all([
    fetchJson<{ emails?: RdEmailAnalyticsItem[] }>(`${RD_MARKETING_API}/platform/analytics/emails?${qs}`, {
      headers: bearer(token),
      label: "RD Station Marketing: analytics de e-mails",
      rejectCode: "provedor_recusou",
    }),
    optionalFetch(
      fetchJson<{ conversions?: RdConversionAnalyticsItem[] }>(`${RD_MARKETING_API}/platform/analytics/conversions?${qs}`, {
        headers: bearer(token),
        label: "RD Station Marketing: conversões",
      }),
      "conversões",
    ),
    optionalFetch(
      fetchJson<RdFunnelAnalyticsResponse>(`${RD_MARKETING_API}/platform/analytics/funnel?${qs}`, {
        headers: bearer(token),
        label: "RD Station Marketing: funil",
      }),
      "funil",
    ),
  ]);

  const { daily } = mapRdStationMarketingToDaily({
    emails: emailsRes.emails ?? [],
    conversions: conversionsRes?.conversions ?? [],
    funnel: funnelRes,
    range,
    timeZone: account.timezone || "America/Sao_Paulo",
  });

  return {
    platform: "rd_station_marketing",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily,
  };
}
