import "server-only";

// Klaviyo API (revision 2024-10-15): campanhas de e-mail + contagem de listas -> AnalyticsDataset (analytics_daily).
// Paginação via links.next sempre validada por assertKlaviyoNextUrl (mantém host oficial a.klaviyo.com).

import type { AnalyticsDataset, AnalyticsDay } from "@/features/sync/analytics";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { fetchJson } from "@/server/integrations/providers/http";
import {
  assertKlaviyoNextUrl,
  KLAVIYO_API_BASE,
  klaviyoHeaders,
} from "@/server/integrations/providers/klaviyo";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const MAX_PAGES = 20;
export const KLAVIYO_CHANNEL = "Klaviyo · E-mail";

export type KlaviyoCampaign = {
  id?: string;
  attributes?: {
    name?: string;
    status?: string;
    send_time?: string | null;
    scheduled_at?: string | null;
    updated_at?: string | null;
    created_at?: string | null;
  };
};

type KlaviyoPageResponse<T> = {
  data?: T[];
  links?: { next?: string | null };
};

export type KlaviyoSummary = {
  totalCampaigns: number;
  sentCampaigns: number;
  listsCount: number;
};

export function mapKlaviyoToAnalyticsDays(
  campaigns: readonly KlaviyoCampaign[],
  opts: { range: { from: string; to: string }; timeZone: string; listsCount?: number },
): AnalyticsDay[] {
  const byDate = new Map<string, AnalyticsDay>();
  const seen = new Set<string>();

  for (const c of campaigns) {
    const id = c.id ?? "";
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    const rawDate =
      c.attributes?.send_time ??
      c.attributes?.scheduled_at ??
      c.attributes?.updated_at ??
      c.attributes?.created_at;
    if (!rawDate) continue;
    const dt = new Date(rawDate);
    if (Number.isNaN(dt.getTime())) continue;
    const date = localDate(dt, opts.timeZone);
    if (date < opts.range.from || date > opts.range.to) continue;

    const isSent = (c.attributes?.status ?? "").trim().toLowerCase() === "sent";
    const prev = byDate.get(date);
    if (!prev) {
      byDate.set(date, {
        date,
        channel: KLAVIYO_CHANNEL,
        sessions: 1,
        users: 0,
        newUsers: 0,
        engagedSessions: isSent ? 1 : 0,
        keyEvents: 0,
        transactions: 0,
        revenue: 0,
      });
    } else {
      prev.sessions += 1;
      if (isSent) prev.engagedSessions += 1;
    }
  }

  const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const lists = Math.max(0, Math.round(opts.listsCount ?? 0));
  if (lists > 0) {
    if (days.length > 0) {
      days[days.length - 1]!.users = lists;
    } else {
      days.push({
        date: opts.range.to,
        channel: KLAVIYO_CHANNEL,
        sessions: 0,
        users: lists,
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

export function summarizeKlaviyoCampaigns(
  campaigns: readonly KlaviyoCampaign[],
  listsCount = 0,
): KlaviyoSummary {
  let sentCampaigns = 0;
  for (const c of campaigns) {
    if ((c.attributes?.status ?? "").trim().toLowerCase() === "sent") sentCampaigns++;
  }
  return {
    totalCampaigns: campaigns.length,
    sentCampaigns,
    listsCount: Math.max(0, Math.round(listsCount)),
  };
}

export async function fetchKlaviyoDataset(
  account: SyncAccount & { platform: "klaviyo" },
  range: SyncRange,
): Promise<AnalyticsDataset> {
  const apiKey = await getValidAccessToken(account.connectionId);
  const headers = klaviyoHeaders(apiKey);

  const campaigns: KlaviyoCampaign[] = [];
  let nextUrl: URL | null = new URL(`${KLAVIYO_API_BASE}/campaigns`);
  nextUrl.searchParams.set("filter", "equals(messages.channel,'email')");

  for (let page = 0; page < MAX_PAGES && nextUrl; page++) {
    const res: KlaviyoPageResponse<KlaviyoCampaign> = await fetchJson<KlaviyoPageResponse<KlaviyoCampaign>>(nextUrl, {
      headers,
      label: "Klaviyo: campanhas de e-mail",
      rejectCode: "provedor_recusou",
    });
    campaigns.push(...(res.data ?? []));
    nextUrl = res.links?.next ? assertKlaviyoNextUrl(res.links.next) : null;
  }

  let listsCount = 0;
  try {
    let listsUrl: URL | null = new URL(`${KLAVIYO_API_BASE}/lists/`);
    for (let page = 0; page < MAX_PAGES && listsUrl; page++) {
      const res: KlaviyoPageResponse<{ id?: string }> = await fetchJson<KlaviyoPageResponse<{ id?: string }>>(listsUrl, {
        headers,
        label: "Klaviyo: listas",
        rejectCode: "provedor_recusou",
      });
      listsCount += (res.data ?? []).length;
      listsUrl = res.links?.next ? assertKlaviyoNextUrl(res.links.next) : null;
    }
  } catch {
    // contagem de listas é complementar; mantém 0 se indisponível
  }

  return {
    platform: "klaviyo",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapKlaviyoToAnalyticsDays(campaigns, {
      range,
      timeZone: account.timezone,
      listsCount,
    }),
  };
}
