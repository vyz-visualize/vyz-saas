import "server-only";

// Mercado Ads (Product Ads API v2) -> AccountDataset (ad_campaigns, insights_campaign_daily, insights_account_daily).
// Endpoints oficiais:
//   1) GET https://api.mercadolibre.com/advertising/advertisers?product_id=PADS (api-version: 1)
//   2) GET https://api.mercadolibre.com/advertising/{site_id}/advertisers/{advertiser_id}/product_ads/campaigns/search (api-version: 2)
// Métricas:
//   prints                -> impressions
//   clicks                -> clicks
//   cost                  -> spend
//   units_quantity        -> conversions (fallback: direct_units_quantity)
//   total_amount          -> conversionValue (fallback: direct_amount)

import type { AccountDataset, CampaignDay, CampaignEntity, EntityStatus } from "@/features/sync/dataset";
import type { SyncRange } from "@/features/sync/dates";
import { fetchJson } from "@/server/integrations/providers/http";
import { MERCADO_API, type MercadoAdvertiser } from "@/server/integrations/providers/mercado";
import { bearer } from "@/server/integrations/providers/oauth2";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";
import { sumAccountDays } from "./map";

const PAGE_LIMIT = 50;
const MAX_PAGES = 20;
const METRICS_PARAM =
  "clicks,prints,ctr,cost,cpc,acos,direct_amount,indirect_amount,total_amount,direct_units_quantity,indirect_units_quantity,units_quantity";

export type MercadoCampaignMetrics = {
  date?: string;
  prints?: number | string;
  clicks?: number | string;
  cost?: number | string;
  direct_amount?: number | string;
  indirect_amount?: number | string;
  total_amount?: number | string;
  direct_units_quantity?: number | string;
  indirect_units_quantity?: number | string;
  units_quantity?: number | string;
};

export type MercadoCampaignItem = {
  id: number | string;
  name?: string;
  status?: string;
  budget?: number | string;
  strategy?: string;
  date_created?: string;
  metrics_summary?: MercadoCampaignMetrics;
  daily_metrics?: MercadoCampaignMetrics[];
};

export type MercadoCampaignsSearchResponse = {
  results?: MercadoCampaignItem[];
  paging?: { total?: number; offset?: number; limit?: number };
};

const toNum = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function mapMercadoStatus(raw: string | undefined): EntityStatus {
  const s = (raw ?? "").toLowerCase();
  if (s === "active" || s === "enabled") return "active";
  if (s === "paused" || s === "hold") return "paused";
  if (s === "deleted" || s === "removed") return "removed";
  return "archived";
}

export function mapMercadoCampaign(item: MercadoCampaignItem): CampaignEntity {
  const budget = toNum(item.budget);
  const startedOn = item.date_created && /^\d{4}-\d{2}-\d{2}/.test(item.date_created) ? item.date_created.slice(0, 10) : null;
  return {
    externalId: String(item.id),
    name: item.name?.trim() || `Campanha #${item.id}`,
    status: mapMercadoStatus(item.status),
    objective: item.strategy?.trim() || "PRODUCT_ADS",
    channel: "shopping",
    funnelStage: null,
    dailyBudget: budget > 0 ? round2(budget) : null,
    startedOn,
  };
}

function buildCampaignDay(campaignId: string, date: string, m: MercadoCampaignMetrics): CampaignDay {
  const impressions = Math.round(toNum(m.prints));
  const clicks = Math.round(toNum(m.clicks));
  const spend = round2(toNum(m.cost));
  const conversions = round2(toNum(m.units_quantity) || toNum(m.direct_units_quantity));
  const conversionValue = round2(toNum(m.total_amount) || toNum(m.direct_amount));

  return {
    campaignExternalId: campaignId,
    date,
    spend,
    impressions,
    reach: null,
    clicks,
    linkClicks: null,
    landingPageViews: null,
    addToCart: null,
    initiateCheckout: null,
    conversions,
    conversionValue,
    leads: null,
    messages: null,
    videoViews: null,
    videoThruplays: null,
    searchImpressionShare: null,
    searchLostIsBudget: null,
    searchLostIsRank: null,
  };
}

/** Mapeia campanhas do Mercado Product Ads v2 para entidades e fatos diários do armazém. */
export function mapMercadoCampaignsToDataset(
  items: MercadoCampaignItem[],
  range: { from: string; to: string },
): { campaigns: CampaignEntity[]; campaignDaily: CampaignDay[] } {
  const campaigns: CampaignEntity[] = [];
  const campaignDaily: CampaignDay[] = [];

  for (const item of items) {
    const campaign = mapMercadoCampaign(item);
    campaigns.push(campaign);

    if (Array.isArray(item.daily_metrics) && item.daily_metrics.length > 0) {
      for (const m of item.daily_metrics) {
        const date = m.date?.slice(0, 10);
        if (!date || date < range.from || date > range.to) continue;
        const day = buildCampaignDay(campaign.externalId, date, m);
        if (day.impressions > 0 || day.clicks > 0 || day.spend > 0 || day.conversions > 0 || day.conversionValue > 0) {
          campaignDaily.push(day);
        }
      }
    } else if (item.metrics_summary) {
      const day = buildCampaignDay(campaign.externalId, range.to, item.metrics_summary);
      if (day.impressions > 0 || day.clicks > 0 || day.spend > 0 || day.conversions > 0 || day.conversionValue > 0) {
        campaignDaily.push(day);
      }
    }
  }

  return { campaigns, campaignDaily };
}

async function resolveAdvertiser(
  accessToken: string,
  externalId: string,
): Promise<{ advertiserId: string; siteId: string }> {
  try {
    const res = await fetchJson<{ advertisers?: MercadoAdvertiser[] }>(
      `${MERCADO_API}/advertising/advertisers?product_id=PADS`,
      { headers: bearer(accessToken, { "api-version": "1" }), label: "Mercado Ads: anunciantes" },
    );
    const list = res.advertisers ?? [];
    const exact = list.find((a) => String(a.advertiser_id) === externalId);
    const chosen = exact ?? list[0];
    if (chosen) {
      return {
        advertiserId: String(chosen.advertiser_id),
        siteId: chosen.site_id?.trim() || "MLB",
      };
    }
  } catch {
    // Fallback para o próprio externalId + MLB se a listagem não responder.
  }
  return { advertiserId: externalId, siteId: "MLB" };
}

async function fetchAllMercadoCampaigns(
  accessToken: string,
  siteId: string,
  advertiserId: string,
  range: { from: string; to: string },
): Promise<MercadoCampaignItem[]> {
  const all: MercadoCampaignItem[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const offset = page * PAGE_LIMIT;
    const qs = new URLSearchParams({
      date_from: range.from,
      date_to: range.to,
      metrics: METRICS_PARAM,
      metrics_summary: "true",
      aggregation_type: "DAILY",
      limit: String(PAGE_LIMIT),
      offset: String(offset),
    });
    const res = await fetchJson<MercadoCampaignsSearchResponse>(
      `${MERCADO_API}/advertising/${encodeURIComponent(siteId)}/advertisers/${encodeURIComponent(advertiserId)}/product_ads/campaigns/search?${qs.toString()}`,
      {
        headers: bearer(accessToken, { "api-version": "2" }),
        label: "Mercado Ads: campanhas Product Ads",
        rejectCode: "provedor_recusou",
      },
    );
    const batch = res.results ?? [];
    all.push(...batch);
    const total = res.paging?.total ?? batch.length;
    if (batch.length < PAGE_LIMIT || all.length >= total) break;
  }
  return all;
}

export async function fetchMercadoDataset(
  account: SyncAccount & { platform: "mercado" },
  range: SyncRange,
): Promise<AccountDataset> {
  const token = await getValidAccessToken(account.connectionId);
  const { advertiserId, siteId } = await resolveAdvertiser(token, account.externalId);
  const items = await fetchAllMercadoCampaigns(token, siteId, advertiserId, range);
  const { campaigns, campaignDaily } = mapMercadoCampaignsToDataset(items, range);

  return {
    platform: "mercado",
    accountExternalId: account.externalId,
    currency: account.currency,
    range: { from: range.from, to: range.to },
    campaigns,
    ads: [],
    products: [],
    accountDaily: sumAccountDays(campaignDaily),
    campaignDaily,
    adDaily: [],
    breakdownDaily: [],
    searchTermDaily: [],
    productDaily: [],
  };
}
