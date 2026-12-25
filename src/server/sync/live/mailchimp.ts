import "server-only";

// Mailchimp Marketing API 3.0 (/3.0/campaigns?status=sent + /3.0/) -> AnalyticsDataset (analytics_daily).
// Mapeia por dia de envio (send_time):
//   sessions        -> e-mails enviados (emails_sent)
//   engagedSessions -> aberturas únicas (report_summary.unique_opens)
//   keyEvents       -> cliques (report_summary.subscriber_clicks ?? clicks)
//   transactions    -> pedidos de e-commerce (report_summary.ecommerce.total_orders)
//   revenue         -> receita de e-commerce (report_summary.ecommerce.total_revenue)
//   users           -> inscritos totais (total_subscribers) no dia mais recente

import type { AnalyticsDataset, AnalyticsDay } from "@/features/sync/analytics";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { fetchJson } from "@/server/integrations/providers/http";
import { parseMailchimpApiKey, type MailchimpRootResponse } from "@/server/integrations/providers/mailchimp";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const MAX_PAGES = 30;
const PAGE_SIZE = 100;
export const MAILCHIMP_CHANNEL = "Mailchimp · E-mail";

export type MailchimpCampaign = {
  id?: string;
  send_time?: string | null;
  emails_sent?: number;
  report_summary?: {
    unique_opens?: number;
    open_rate?: number;
    clicks?: number;
    subscriber_clicks?: number;
    click_rate?: number;
    ecommerce?: {
      total_orders?: number;
      total_revenue?: number;
    };
  };
};

type MailchimpCampaignsResponse = {
  campaigns?: MailchimpCampaign[];
  total_items?: number;
};

export type MailchimpSummary = {
  emailsSent: number;
  uniqueOpens: number;
  clicks: number;
  openRate: number;
  clickRate: number;
  revenue: number;
  totalSubscribers: number;
};

const toNum = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function mapMailchimpToAnalyticsDays(
  campaigns: readonly MailchimpCampaign[],
  opts: { range: { from: string; to: string }; timeZone: string; totalSubscribers?: number },
): AnalyticsDay[] {
  const byDate = new Map<string, AnalyticsDay>();
  const seen = new Set<string>();

  for (const c of campaigns) {
    const id = c.id ?? "";
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    if (!c.send_time) continue;
    const dt = new Date(c.send_time);
    if (Number.isNaN(dt.getTime())) continue;
    const date = localDate(dt, opts.timeZone);
    if (date < opts.range.from || date > opts.range.to) continue;

    const sent = Math.round(toNum(c.emails_sent));
    const opens = Math.round(toNum(c.report_summary?.unique_opens));
    const clicks = Math.round(toNum(c.report_summary?.subscriber_clicks ?? c.report_summary?.clicks));
    const orders = Math.round(toNum(c.report_summary?.ecommerce?.total_orders));
    const revenue = Math.round(toNum(c.report_summary?.ecommerce?.total_revenue) * 100) / 100;

    const prev = byDate.get(date);
    if (!prev) {
      byDate.set(date, {
        date,
        channel: MAILCHIMP_CHANNEL,
        sessions: sent,
        users: opens,
        newUsers: 0,
        engagedSessions: opens,
        keyEvents: clicks,
        transactions: orders,
        revenue,
      });
    } else {
      prev.sessions += sent;
      prev.users += opens;
      prev.engagedSessions += opens;
      prev.keyEvents += clicks;
      prev.transactions += orders;
      prev.revenue = Math.round((prev.revenue + revenue) * 100) / 100;
    }
  }

  const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const subscribers = Math.max(0, Math.round(opts.totalSubscribers ?? 0));
  if (subscribers > 0) {
    if (days.length > 0) {
      days[days.length - 1]!.users = subscribers;
    } else {
      days.push({
        date: opts.range.to,
        channel: MAILCHIMP_CHANNEL,
        sessions: 0,
        users: subscribers,
        newUsers: 0,
        engagedSessions: 0,
        keyEvents: 0,
        transactions: 0,
        revenue: 0,
      });
    }
  }
  return days;
}

export function summarizeMailchimpCampaigns(
  campaigns: readonly MailchimpCampaign[],
  totalSubscribers = 0,
): MailchimpSummary {
  let emailsSent = 0;
  let uniqueOpens = 0;
  let clicks = 0;
  let revenue = 0;
  for (const c of campaigns) {
    emailsSent += Math.round(toNum(c.emails_sent));
    uniqueOpens += Math.round(toNum(c.report_summary?.unique_opens));
    clicks += Math.round(toNum(c.report_summary?.subscriber_clicks ?? c.report_summary?.clicks));
    revenue += toNum(c.report_summary?.ecommerce?.total_revenue);
  }
  return {
    emailsSent,
    uniqueOpens,
    clicks,
    openRate: emailsSent > 0 ? uniqueOpens / emailsSent : 0,
    clickRate: emailsSent > 0 ? clicks / emailsSent : 0,
    revenue: Math.round(revenue * 100) / 100,
    totalSubscribers: Math.max(0, Math.round(totalSubscribers)),
  };
}

export async function fetchMailchimpDataset(
  account: SyncAccount & { platform: "mailchimp" },
  range: SyncRange,
): Promise<AnalyticsDataset> {
  const apiKey = await getValidAccessToken(account.connectionId);
  const { baseUrl, authHeader } = parseMailchimpApiKey(apiKey);
  const headers = { Authorization: authHeader, Accept: "application/json" };

  let totalSubscribers = 0;
  try {
    const root = await fetchJson<MailchimpRootResponse>(`${baseUrl}/`, {
      headers,
      label: "Mailchimp: resumo da conta",
      rejectCode: "provedor_recusou",
    });
    totalSubscribers = Math.round(toNum(root.total_subscribers));
  } catch {
    // continua com campanhas mesmo se o resumo raiz falhar
  }

  const campaigns: MailchimpCampaign[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${baseUrl}/campaigns`);
    url.searchParams.set("status", "sent");
    url.searchParams.set("since_send_time", `${range.from}T00:00:00Z`);
    url.searchParams.set("count", String(PAGE_SIZE));
    url.searchParams.set("offset", String(page * PAGE_SIZE));
    const res = await fetchJson<MailchimpCampaignsResponse>(url, {
      headers,
      label: "Mailchimp: campanhas enviadas",
      rejectCode: "provedor_recusou",
    });
    const batch = res.campaigns ?? [];
    campaigns.push(...batch);
    const total = Math.round(toNum(res.total_items));
    if (batch.length < PAGE_SIZE || (total > 0 && campaigns.length >= total)) break;
  }

  return {
    platform: "mailchimp",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapMailchimpToAnalyticsDays(campaigns, {
      range,
      timeZone: account.timezone,
      totalSubscribers,
    }),
  };
}
