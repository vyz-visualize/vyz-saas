import "server-only";

// ActiveCampaign API v3 (/api/3/campaigns + /api/3/contacts?status=1&limit=1) -> AnalyticsDataset (analytics_daily).
// Mapeia por dia de envio:
//   sessions        -> e-mails enviados (send_amt)
//   engagedSessions -> aberturas únicas (uniqueopens)
//   keyEvents       -> cliques únicos (uniquelinkclicks)
//   transactions    -> bounces + descadastros (hardbounces + softbounces + unsubscribes)
//   users           -> contatos ativos (meta.total) no dia mais recente do período

import type { AnalyticsDataset, AnalyticsDay } from "@/features/sync/analytics";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { activeCampaignAuth } from "@/server/integrations/providers/activecampaign";
import { fetchJson } from "@/server/integrations/providers/http";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const MAX_PAGES = 30;
const PAGE_SIZE = 100;
export const ACTIVECAMPAIGN_CHANNEL = "ActiveCampaign · E-mail";

export type ActiveCampaignCampaign = {
  id?: string | number;
  name?: string;
  sdate?: string | null;
  ldate?: string | null;
  cdate?: string | null;
  send_amt?: string | number;
  uniqueopens?: string | number;
  uniquelinkclicks?: string | number;
  hardbounces?: string | number;
  softbounces?: string | number;
  unsubscribes?: string | number;
};

type ActiveCampaignCampaignsResponse = {
  campaigns?: ActiveCampaignCampaign[];
  meta?: { total?: string | number };
};

type ActiveCampaignContactsResponse = {
  meta?: { total?: string | number };
};

export type ActiveCampaignSummary = {
  sent: number;
  uniqueOpens: number;
  uniqueClicks: number;
  bounces: number;
  unsubscribes: number;
  openRate: number;
  clickRate: number;
  activeContacts: number;
};

const toInt = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

function parseAcDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s || s.startsWith("0000-00-00")) return null;
  // Formatos comuns: "2026-12-20T14:00:00-05:00" ou "2026-12-20 14:00:00"
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(" ", "T")}Z` : s;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function mapActiveCampaignToAnalyticsDays(
  campaigns: readonly ActiveCampaignCampaign[],
  opts: { range: { from: string; to: string }; timeZone: string; activeContacts?: number },
): AnalyticsDay[] {
  const byDate = new Map<string, AnalyticsDay>();
  const seen = new Set<string>();

  for (const c of campaigns) {
    const id = c.id !== undefined ? String(c.id) : "";
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    const dt = parseAcDate(c.sdate) ?? parseAcDate(c.ldate) ?? parseAcDate(c.cdate);
    if (!dt) continue;
    const date = localDate(dt, opts.timeZone);
    if (date < opts.range.from || date > opts.range.to) continue;

    const sent = toInt(c.send_amt);
    const opens = toInt(c.uniqueopens);
    const clicks = toInt(c.uniquelinkclicks);
    const bounces = toInt(c.hardbounces) + toInt(c.softbounces);
    const unsubs = toInt(c.unsubscribes);

    const prev = byDate.get(date);
    if (!prev) {
      byDate.set(date, {
        date,
        channel: ACTIVECAMPAIGN_CHANNEL,
        sessions: sent,
        users: opens,
        newUsers: 0,
        engagedSessions: opens,
        keyEvents: clicks,
        transactions: bounces + unsubs,
        revenue: 0,
      });
    } else {
      prev.sessions += sent;
      prev.users += opens;
      prev.engagedSessions += opens;
      prev.keyEvents += clicks;
      prev.transactions += bounces + unsubs;
    }
  }

  const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const contacts = Math.max(0, Math.round(opts.activeContacts ?? 0));
  if (contacts > 0) {
    if (days.length > 0) {
      days[days.length - 1]!.users = contacts;
    } else {
      days.push({
        date: opts.range.to,
        channel: ACTIVECAMPAIGN_CHANNEL,
        sessions: 0,
        users: contacts,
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

export function summarizeActiveCampaignCampaigns(
  campaigns: readonly ActiveCampaignCampaign[],
  activeContacts = 0,
): ActiveCampaignSummary {
  let sent = 0;
  let uniqueOpens = 0;
  let uniqueClicks = 0;
  let bounces = 0;
  let unsubscribes = 0;
  for (const c of campaigns) {
    sent += toInt(c.send_amt);
    uniqueOpens += toInt(c.uniqueopens);
    uniqueClicks += toInt(c.uniquelinkclicks);
    bounces += toInt(c.hardbounces) + toInt(c.softbounces);
    unsubscribes += toInt(c.unsubscribes);
  }
  return {
    sent,
    uniqueOpens,
    uniqueClicks,
    bounces,
    unsubscribes,
    openRate: sent > 0 ? uniqueOpens / sent : 0,
    clickRate: sent > 0 ? uniqueClicks / sent : 0,
    activeContacts: Math.max(0, Math.round(activeContacts)),
  };
}

export async function fetchActiveCampaignDataset(
  account: SyncAccount & { platform: "activecampaign" },
  range: SyncRange,
): Promise<AnalyticsDataset> {
  const packed = await getValidAccessToken(account.connectionId);
  const { baseUrl, headers } = activeCampaignAuth(packed);

  const campaigns: ActiveCampaignCampaign[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${baseUrl}/api/3/campaigns`);
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(page * PAGE_SIZE));
    const res = await fetchJson<ActiveCampaignCampaignsResponse>(url, {
      headers,
      label: "ActiveCampaign: campanhas",
      rejectCode: "provedor_recusou",
    });
    const batch = res.campaigns ?? [];
    campaigns.push(...batch);
    const total = toInt(res.meta?.total);
    if (batch.length < PAGE_SIZE || (total > 0 && campaigns.length >= total)) break;
  }

  let activeContacts = 0;
  try {
    const contactsUrl = new URL(`${baseUrl}/api/3/contacts`);
    contactsUrl.searchParams.set("status", "1");
    contactsUrl.searchParams.set("limit", "1");
    const contactsRes = await fetchJson<ActiveCampaignContactsResponse>(contactsUrl, {
      headers,
      label: "ActiveCampaign: contatos ativos",
      rejectCode: "provedor_recusou",
    });
    activeContacts = toInt(contactsRes.meta?.total);
  } catch {
    // contagem de contatos é complementar; mantém 0 se não disponível
  }

  return {
    platform: "activecampaign",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapActiveCampaignToAnalyticsDays(campaigns, {
      range,
      timeZone: account.timezone,
      activeContacts,
    }),
  };
}
