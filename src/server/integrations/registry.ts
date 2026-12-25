import "server-only";

// Registro centralizado dos conectores de sincronização (arquitetura plugável).
// Novos conectores de mídia paga, analytics/SEO e CRM/e-commerce se registram aqui.

import type { AnalyticsDataset, AnalyticsPlatform } from "@/features/sync/analytics";
import type { CrmDataset, CrmPlatform } from "@/features/sync/crm";
import type { AccountDataset, SyncPlatform } from "@/features/sync/dataset";
import type { SyncRange } from "@/features/sync/dates";
import { fetchCrmDataset } from "@/server/sync/live/crm";
import { fetchGa4Dataset } from "@/server/sync/live/ga4";
import { fetchGoogleDataset } from "@/server/sync/live/google";
import { fetchHotmartDataset } from "@/server/sync/live/hotmart";
import { fetchEduzzDataset } from "@/server/sync/live/eduzz";
import { fetchKiwifyDataset } from "@/server/sync/live/kiwify";
import { fetchNuvemshopDataset } from "@/server/sync/live/nuvemshop";
import { fetchShopifyDataset } from "@/server/sync/live/shopify";
import { fetchWooCommerceDataset } from "@/server/sync/live/woocommerce";
import { fetchLinkedInDataset } from "@/server/sync/live/linkedin";
import { fetchMetaDataset } from "@/server/sync/live/meta";
import { fetchSearchConsoleDataset } from "@/server/sync/live/search-console";
import { fetchActiveCampaignDataset } from "@/server/sync/live/activecampaign";
import { fetchMailchimpDataset } from "@/server/sync/live/mailchimp";
import { fetchKlaviyoDataset } from "@/server/sync/live/klaviyo";
import { fetchTikTokDataset } from "@/server/sync/live/tiktok";
import type { SyncAccount, SyncSource } from "@/server/sync/source";

export type AdSyncHandler = (
  account: SyncAccount & { platform: SyncPlatform },
  range: SyncRange,
  opts?: Parameters<SyncSource["fetch"]>[2],
) => Promise<AccountDataset>;

export type AnalyticsSyncHandler = (
  account: SyncAccount & { platform: AnalyticsPlatform },
  range: SyncRange,
) => Promise<AnalyticsDataset>;

export type CrmSyncHandler = (
  account: SyncAccount & { platform: CrmPlatform },
  range: SyncRange,
) => Promise<CrmDataset>;

export const AD_SYNC_HANDLERS: Record<SyncPlatform, AdSyncHandler> = {
  meta: (account, range, opts) =>
    fetchMetaDataset(account, range, { breakdowns: opts?.breakdowns, adRange: opts?.adRange }),
  google: (account, range) => fetchGoogleDataset(account, range),
  tiktok: (account, range) => fetchTikTokDataset(account, range),
  linkedin: (account, range) => fetchLinkedInDataset(account, range),
};

export const ANALYTICS_SYNC_HANDLERS: Record<AnalyticsPlatform, AnalyticsSyncHandler> = {
  ga4: (account, range) => fetchGa4Dataset(account as SyncAccount & { platform: "ga4" }, range),
  search_console: (account, range) => fetchSearchConsoleDataset(account as SyncAccount & { platform: "search_console" }, range),
  activecampaign: (account, range) => fetchActiveCampaignDataset(account as SyncAccount & { platform: "activecampaign" }, range),
  mailchimp: (account, range) => fetchMailchimpDataset(account as SyncAccount & { platform: "mailchimp" }, range),
  klaviyo: (account, range) => fetchKlaviyoDataset(account as SyncAccount & { platform: "klaviyo" }, range),
};

export const CRM_SYNC_HANDLERS: Record<CrmPlatform, CrmSyncHandler> = {
  rdstation: (account, range) => fetchCrmDataset(account, range),
  hubspot: (account, range) => fetchCrmDataset(account, range),
  pipedrive: (account, range) => fetchCrmDataset(account, range),
  kommo: (account, range) => fetchCrmDataset(account, range),
  salesforce: (account, range) => fetchCrmDataset(account, range),
  hotmart: (account, range) => fetchHotmartDataset(account as SyncAccount & { platform: "hotmart" }, range),
  kiwify: (account, range) => fetchKiwifyDataset(account as SyncAccount & { platform: "kiwify" }, range),
  woocommerce: (account, range) => fetchWooCommerceDataset(account as SyncAccount & { platform: "woocommerce" }, range),
  shopify: (account, range) => fetchShopifyDataset(account as SyncAccount & { platform: "shopify" }, range),
  nuvemshop: (account, range) => fetchNuvemshopDataset(account as SyncAccount & { platform: "nuvemshop" }, range),
  eduzz: (account, range) => fetchEduzzDataset(account as SyncAccount & { platform: "eduzz" }, range),
};

export function getAdSyncHandler(platform: string): AdSyncHandler | null {
  return (AD_SYNC_HANDLERS as Record<string, AdSyncHandler | undefined>)[platform] ?? null;
}

export function getAnalyticsSyncHandler(platform: string): AnalyticsSyncHandler | null {
  return (ANALYTICS_SYNC_HANDLERS as Record<string, AnalyticsSyncHandler | undefined>)[platform] ?? null;
}

export function getCrmSyncHandler(platform: string): CrmSyncHandler | null {
  return (CRM_SYNC_HANDLERS as Record<string, CrmSyncHandler | undefined>)[platform] ?? null;
}
