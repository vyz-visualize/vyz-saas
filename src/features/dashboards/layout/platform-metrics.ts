// Métricas que cada plataforma entrega pela API, com o nome do campo na API (para a
// pessoa entender de onde vem o número) e o estado da conexão na VYZ. Nos dashboards
// de exemplo o valor vem da parte daquela plataforma no simulador.

import { isAdPlatform, PLATFORMS, type PlatformId } from "@/features/accounts/platforms";
import { currentTotals, platformPart, previousTotals, type Totals } from "@/features/metrics/compute";
import { isSampleSpendDerived } from "../metric-prefs";
import { metric as metricDef, type MetricId, type Profile } from "@/features/metrics/definitions";
import { parseMetricCardId } from "./model";
import type { Dataset } from "@/features/metrics/source";

/** sync: a VYZ já sincroniza essa plataforma; soon: a API entrega, a conexão chega em breve. */
export type ApiStatus = "sync" | "soon";

export type PlatformMetric = { metric: MetricId; field: string };

export type PlatformApi = { status: ApiStatus; api: string; metrics: PlatformMetric[] };

const m = (metric: MetricId, field: string): PlatformMetric => ({ metric, field });

export const PLATFORM_API: Record<PlatformId, PlatformApi> = {
  meta: {
    status: "sync",
    api: "Marketing API (Insights)",
    metrics: [
      m("spend", "spend"),
      m("impressions", "impressions"),
      m("clicks", "clicks"),
      m("ctr", "ctr"),
      m("cpc", "cpc"),
      m("cpm", "cpm"),
      m("frequency", "frequency"),
      m("conversions", "actions"),
      m("cpa", "cost_per_action_type"),
      m("revenue", "action_values"),
      m("roas", "purchase_roas"),
      m("leads", "actions · lead"),
      m("cpl", "cost_per_action_type · lead"),
      m("views", "video_thruplay_watched_actions"),
    ],
  },
  google: {
    status: "sync",
    api: "Google Ads API (GAQL)",
    metrics: [
      m("spend", "metrics.cost_micros"),
      m("impressions", "metrics.impressions"),
      m("clicks", "metrics.clicks"),
      m("ctr", "metrics.ctr"),
      m("cpc", "metrics.average_cpc"),
      m("cpm", "metrics.average_cpm"),
      m("conversions", "metrics.conversions"),
      m("cpa", "metrics.cost_per_conversion"),
      m("revenue", "metrics.conversions_value"),
      m("roas", "conversions_value ÷ cost"),
      m("views", "metrics.video_views"),
      m("cpv", "metrics.average_cpv"),
    ],
  },
  youtube: {
    status: "sync",
    api: "Google Ads API (campanhas de vídeo)",
    metrics: [m("spend", "metrics.cost_micros"), m("impressions", "metrics.impressions"), m("views", "metrics.video_views"), m("viewRate", "metrics.video_view_rate"), m("cpv", "metrics.average_cpv"), m("clicks", "metrics.clicks"), m("ctr", "metrics.ctr"), m("conversions", "metrics.conversions")],
  },
  instagram: {
    status: "sync",
    api: "Instagram API com Login do Facebook (Insights)",
    metrics: [m("views", "views"), m("impressions", "views"), m("clicks", "profile_links_taps")],
  },
  facebook: {
    status: "sync",
    api: "Pages API (Page Insights)",
    metrics: [m("views", "page_media_view"), m("impressions", "page_media_view"), m("clicks", "page_total_actions")],
  },
  ga4: {
    status: "sync",
    api: "GA4 Data API",
    metrics: [m("sessions", "sessions"), m("conversions", "keyEvents"), m("revenue", "totalRevenue"), m("convRate", "sessionKeyEventRate")],
  },
  search_console: {
    status: "sync",
    api: "Google Search Console API (Search Analytics)",
    metrics: [m("clicks", "clicks"), m("impressions", "impressions"), m("ctr", "ctr"), m("sessions", "clicks (orgânico)")],
  },
  tiktok: {
    status: "soon",
    api: "TikTok Marketing API (Reporting)",
    metrics: [m("spend", "spend"), m("impressions", "impressions"), m("clicks", "clicks"), m("ctr", "ctr"), m("cpc", "cpc"), m("cpm", "cpm"), m("conversions", "conversion"), m("cpa", "cost_per_conversion"), m("views", "video_play_actions"), m("revenue", "total_purchase_value"), m("roas", "complete_payment_roas")],
  },
  linkedin: {
    status: "soon",
    api: "LinkedIn Marketing API (adAnalytics)",
    metrics: [m("spend", "costInLocalCurrency"), m("impressions", "impressions"), m("clicks", "clicks"), m("ctr", "clicks ÷ impressions"), m("cpc", "cost ÷ clicks"), m("cpm", "cost ÷ impressions × 1000"), m("leads", "oneClickLeads"), m("cpl", "cost ÷ oneClickLeads"), m("conversions", "externalWebsiteConversions")],
  },
  mercado: {
    status: "sync",
    api: "Mercado Ads API (Product Ads v2)",
    metrics: [m("spend", "cost"), m("impressions", "prints"), m("clicks", "clicks"), m("conversions", "units_quantity"), m("revenue", "total_amount")],
  },
  shopee: {
    status: "soon",
    api: "Shopee Ads (Open Platform)",
    metrics: [m("spend", "expense"), m("impressions", "impression"), m("clicks", "clicks"), m("ctr", "ctr"), m("conversions", "direct_order"), m("revenue", "direct_gmv"), m("roas", "direct_roas")],
  },
  crm: {
    status: "soon",
    api: "API do CRM (RD Station, HubSpot, Pipedrive)",
    metrics: [m("leads", "contatos"), m("qualified", "negócios qualificados"), m("conversions", "negócios ganhos"), m("revenue", "valor ganho")],
  },
  rdstation: {
    status: "soon",
    api: "RD Station CRM API (login OAuth)",
    metrics: [m("leads", "contacts"), m("qualified", "deals · qualificados"), m("conversions", "deals · win"), m("revenue", "deals · amount_total")],
  },
  hubspot: {
    status: "soon",
    api: "HubSpot CRM API (login OAuth)",
    metrics: [m("leads", "contacts"), m("qualified", "deals · dealstage"), m("conversions", "deals · closedwon"), m("revenue", "deals · amount")],
  },
  pipedrive: {
    status: "soon",
    api: "Pipedrive API (login OAuth)",
    metrics: [m("leads", "persons"), m("qualified", "deals · open"), m("conversions", "deals · won"), m("revenue", "deals · value")],
  },
  kommo: {
    status: "soon",
    api: "Kommo API v4 (login OAuth)",
    metrics: [m("leads", "contacts"), m("qualified", "leads · pipeline"), m("conversions", "leads · status 142"), m("revenue", "leads · price")],
  },
  hotmart: {
    status: "sync",
    api: "Hotmart Payments API v1 (sales/history)",
    metrics: [m("conversions", "approved_sales"), m("revenue", "net_revenue"), m("ticket", "net_revenue ÷ approved_sales")],
  },
  kiwify: {
    status: "sync",
    api: "Kiwify Public API v1 (/sales)",
    metrics: [m("conversions", "paid_sales"), m("revenue", "net_amount"), m("ticket", "net_amount ÷ paid_sales")],
  },
  woocommerce: {
    status: "sync",
    api: "WooCommerce REST API v3 (/wp-json/wc/v3/orders)",
    metrics: [m("conversions", "completed_orders"), m("revenue", "order_total"), m("ticket", "order_total ÷ completed_orders")],
  },
  shopify: {
    status: "sync",
    api: "Shopify Admin REST API 2025-01 (/orders.json)",
    metrics: [m("conversions", "paid_orders"), m("revenue", "current_total_price"), m("ticket", "current_total_price ÷ paid_orders")],
  },
  nuvemshop: {
    status: "sync",
    api: "Nuvemshop / Tiendanube API v1 (/orders)",
    metrics: [m("conversions", "paid_orders"), m("revenue", "total"), m("ticket", "total ÷ paid_orders")],
  },
  eduzz: {
    status: "sync",
    api: "Eduzz MyEduzz API v1 (/myeduzz/v1/sales)",
    metrics: [m("conversions", "paid_sales"), m("revenue", "netGain.value"), m("ticket", "netGain.value ÷ paid_sales")],
  },
  activecampaign: {
    status: "sync",
    api: "ActiveCampaign API v3 (/api/3/campaigns)",
    metrics: [m("sessions", "send_amt (e-mails enviados)"), m("clicks", "uniquelinkclicks"), m("conversions", "uniqueopens"), m("convRate", "taxa de abertura")],
  },
  mailchimp: {
    status: "sync",
    api: "Mailchimp Marketing API 3.0 (/3.0/campaigns)",
    metrics: [m("sessions", "emails_sent"), m("clicks", "subscriber_clicks"), m("conversions", "unique_opens"), m("revenue", "ecommerce.total_revenue"), m("convRate", "open_rate")],
  },
  klaviyo: {
    status: "sync",
    api: "Klaviyo API (2024-10-15)",
    metrics: [m("sessions", "campanhas de e-mail"), m("conversions", "campanhas enviadas")],
  },
  google_business_profile: {
    status: "sync",
    api: "Google Business Profile Performance API v1",
    metrics: [m("impressions", "Busca + Maps"), m("clicks", "Cliques no site + Rotas"), m("conversions", "Ligações")],
  },
  rd_station_marketing: {
    status: "sync",
    api: "RD Station Marketing Analytics API",
    metrics: [m("sessions", "E-mails entregues / Visitas"), m("clicks", "Cliques em e-mails"), m("conversions", "Aberturas / Conversões")],
  },
  salesforce: {
    status: "soon",
    api: "Salesforce REST API (token)",
    metrics: [m("leads", "Lead"), m("qualified", "Opportunity · aberta"), m("conversions", "Opportunity · IsWon"), m("revenue", "Opportunity · Amount")],
  },
  x: { status: "soon", api: "X Ads API (stats)", metrics: [m("spend", "billed_charge_local_micro"), m("impressions", "impressions"), m("clicks", "clicks"), m("ctr", "clicks ÷ impressions")] },
  spotify: { status: "soon", api: "Spotify Ads API", metrics: [m("spend", "spend"), m("impressions", "impressions"), m("clicks", "clicks")] },
  globo: { status: "soon", api: "Globo Ads", metrics: [] },
  chatgpt: { status: "soon", api: "ChatGPT Ads", metrics: [] },
};

/** Plataformas do dashboard que têm métricas para oferecer. */
export function metricPlatforms(sources: readonly PlatformId[]): PlatformId[] {
  return sources.filter((s) => PLATFORM_API[s]?.metrics.length);
}

export function platformMetric(platform: string, metric: string): PlatformMetric | null {
  const p = PLATFORM_API[platform as PlatformId];
  return p?.metrics.find((x) => x.metric === metric) ?? null;
}

/** Métrica vale neste dashboard (a plataforma é uma das fontes; com investimento oculto, sem as de custo). */
export function metricAllowed(sources: readonly PlatformId[], platform: string, metric: string, hideSpend = false): boolean {
  if (!sources.includes(platform as PlatformId) || !platformMetric(platform, metric)) return false;
  return !(hideSpend && isSampleSpendDerived(metric as MetricId));
}

/** Atual e anterior da métrica naquela plataforma, nos dados do dashboard. */
export function platformValue(ds: Dataset, platform: PlatformId, metric: MetricId): { cur: number; prev: number } {
  const pick = (t: Totals) => t[metric] ?? 0;
  if (isAdPlatform(platform) && ds.adPlatforms.includes(platform)) {
    return { cur: pick(platformPart(ds, platform, "current")), prev: pick(platformPart(ds, platform, "previous")) };
  }
  // análise e CRM: o total confirmado do dashboard
  return { cur: pick(currentTotals(ds)), prev: pick(previousTotals(ds)) };
}

export const platformLabel = (id: PlatformId) => PLATFORMS[id].name;

/** Nome do card de uma métrica de uma plataforma ("CTR · Meta Ads"). */
export function metricCardLabel(id: string, profile: Profile): string {
  const m = parseMetricCardId(id);
  return m ? `${metricDef(m.metric as MetricId, profile).label} · ${platformLabel(m.platform as PlatformId)}` : id;
}
