import type { Tier } from "@/features/pricing/entitlements";
import { joinPt } from "@/lib/format";

export type PlatformId =
  | "meta"
  | "instagram"
  | "facebook"
  | "google"
  | "ga4"
  | "search_console"
  | "google_business_profile"
  | "tiktok"
  | "linkedin"
  | "rdstation"
  | "hubspot"
  | "pipedrive"
  | "kommo"
  | "salesforce"
  | "hotmart"
  | "kiwify"
  | "woocommerce"
  | "shopify"
  | "nuvemshop"
  | "eduzz"
  | "activecampaign"
  | "mailchimp"
  | "klaviyo"
  | "rd_station_marketing"
  | "crm"
  | "youtube"
  | "mercado"
  | "shopee"
  | "x"
  | "spotify"
  | "globo"
  | "chatgpt";

export type FieldKind =
  | "metaAccount"
  | "metaBusiness"
  | "instagramAccount"
  | "facebookPage"
  | "googleCustomer"
  | "ga4Property"
  | "ga4Measurement"
  | "digits"
  | "text";

export type AccountField = {
  key: string;
  label: string;
  kind: FieldKind;
  placeholder: string;
  optional?: boolean;
  hint?: string;
};

export type Platform = {
  id: PlatformId;
  name: string;
  /** Sigla curta (selos e miniaturas). */
  short: string;
  /** social = orgânico (Instagram, Página do Facebook): vem pelo login do Meta. */
  kind: "ads" | "analytics" | "crm" | "social";
  /** Plano mínimo. Hoje todas as plataformas valem em todos os planos (Básico); o banco recebe o mesmo pelo db:catalog. */
  tier: Tier;
  /** Campo principal (o ID que identifica a conta). */
  fields: AccountField[];
};

export const PLATFORMS: Record<PlatformId, Platform> = {
  meta: {
    id: "meta",
    name: "Meta Ads",
    short: "Meta",
    kind: "ads",
    tier: "base",
    fields: [
      { key: "account", label: "Conta de anúncio", kind: "metaAccount", placeholder: "act_1234567890", hint: "Aceita só os dígitos; o act_ entra sozinho." },
      { key: "business", label: "ID do Business Manager", kind: "metaBusiness", placeholder: "123456789012345", optional: true },
    ],
  },
  instagram: {
    id: "instagram",
    name: "Instagram",
    short: "IG",
    kind: "social",
    tier: "base",
    fields: [{ key: "account", label: "ID do perfil do Instagram", kind: "instagramAccount", placeholder: "17841400000000000" }],
  },
  facebook: {
    id: "facebook",
    name: "Página do Facebook",
    short: "FB",
    kind: "social",
    tier: "base",
    fields: [{ key: "account", label: "ID da Página", kind: "facebookPage", placeholder: "100000000000000" }],
  },
  google: {
    id: "google",
    name: "Google Ads",
    short: "Google",
    kind: "ads",
    tier: "base",
    fields: [
      { key: "account", label: "Customer ID", kind: "googleCustomer", placeholder: "123-456-7890" },
      { key: "mcc", label: "MCC (conta de administrador)", kind: "googleCustomer", placeholder: "123-456-7890", optional: true },
    ],
  },
  ga4: {
    id: "ga4",
    name: "GA4",
    short: "GA4",
    kind: "analytics",
    tier: "base",
    fields: [
      { key: "account", label: "ID da propriedade", kind: "ga4Property", placeholder: "312345678" },
      { key: "measurement", label: "ID de medição", kind: "ga4Measurement", placeholder: "G-ABC1234567", optional: true },
    ],
  },
  search_console: {
    id: "search_console",
    name: "Google Search Console",
    short: "GSC",
    kind: "analytics",
    tier: "base",
    fields: [{ key: "account", label: "URL da propriedade (site)", kind: "text", placeholder: "https://seusite.com.br/ ou sc-domain:seusite.com.br" }],
  },
  tiktok: {
    id: "tiktok",
    name: "TikTok Ads",
    short: "TikTok",
    kind: "ads",
    tier: "base",
    fields: [{ key: "account", label: "Advertiser ID", kind: "digits", placeholder: "7012345678901234567" }],
  },
  linkedin: {
    id: "linkedin",
    name: "LinkedIn Ads",
    short: "LinkedIn",
    kind: "ads",
    tier: "base",
    fields: [{ key: "account", label: "ID da conta de anúncios", kind: "digits", placeholder: "512345678" }],
  },
  youtube: {
    id: "youtube",
    name: "YouTube (Google Ads)",
    short: "YouTube",
    kind: "ads",
    tier: "base",
    fields: [{ key: "account", label: "Customer ID do Google Ads", kind: "googleCustomer", placeholder: "123-456-7890" }],
  },
  mercado: {
    id: "mercado",
    name: "Mercado Ads",
    short: "Mercado",
    kind: "ads",
    tier: "base",
    fields: [{ key: "account", label: "ID do vendedor", kind: "digits", placeholder: "123456789" }],
  },
  shopee: {
    id: "shopee",
    name: "Shopee Ads",
    short: "Shopee",
    kind: "ads",
    tier: "base",
    fields: [{ key: "account", label: "ID da loja", kind: "digits", placeholder: "123456789" }],
  },
  crm: {
    id: "crm",
    name: "CRM",
    short: "CRM",
    kind: "crm",
    tier: "base",
    fields: [
      { key: "provider", label: "Qual CRM", kind: "text", placeholder: "RD Station, HubSpot, Pipedrive…" },
      { key: "account", label: "ID da conta ou do portal", kind: "text", placeholder: "Ex.: 4512345" },
    ],
  },
  rdstation: {
    id: "rdstation",
    name: "RD Station CRM",
    short: "RD",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "ID da conta", kind: "text", placeholder: "Ex.: 5f1a2b3c4d", hint: "Melhor conectar pelo login do RD Station. Nunca cole o token aqui." }],
  },
  hubspot: {
    id: "hubspot",
    name: "HubSpot",
    short: "HubSpot",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "ID do portal (Hub ID)", kind: "digits", placeholder: "4512345" }],
  },
  pipedrive: {
    id: "pipedrive",
    name: "Pipedrive",
    short: "Pipedrive",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "ID da empresa no Pipedrive", kind: "digits", placeholder: "1234567" }],
  },
  kommo: {
    id: "kommo",
    name: "Kommo",
    short: "Kommo",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "Subdomínio da conta", kind: "text", placeholder: "minhaempresa (de minhaempresa.kommo.com)" }],
  },
  salesforce: {
    id: "salesforce",
    name: "Salesforce",
    short: "Salesforce",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "ID da organização", kind: "text", placeholder: "00D5g000000XXXX", hint: "Melhor conectar pelo token do Salesforce, em Contas." }],
  },
  hotmart: {
    id: "hotmart",
    name: "Hotmart",
    short: "Hotmart",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "Client ID da Hotmart", kind: "text", placeholder: "Cole o Client ID das credenciais da API" }],
  },
  kiwify: {
    id: "kiwify",
    name: "Kiwify",
    short: "Kiwify",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "Account ID da Kiwify", kind: "text", placeholder: "Cole o Account ID da API da Kiwify" }],
  },
  woocommerce: {
    id: "woocommerce",
    name: "WooCommerce",
    short: "Woo",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "URL da loja WooCommerce", kind: "text", placeholder: "https://sualoja.com.br" }],
  },
  shopify: {
    id: "shopify",
    name: "Shopify",
    short: "Shopify",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "Domínio da loja Shopify", kind: "text", placeholder: "minhaloja.myshopify.com" }],
  },
  nuvemshop: {
    id: "nuvemshop",
    name: "Nuvemshop",
    short: "Nuvem",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "Store ID da Nuvemshop", kind: "digits", placeholder: "1234567" }],
  },
  eduzz: {
    id: "eduzz",
    name: "Eduzz",
    short: "Eduzz",
    kind: "crm",
    tier: "base",
    fields: [{ key: "account", label: "Identificador da conta Eduzz", kind: "text", placeholder: "Conecte pelo token da API MyEduzz" }],
  },
  activecampaign: {
    id: "activecampaign",
    name: "ActiveCampaign",
    short: "Active",
    kind: "analytics",
    tier: "base",
    fields: [{ key: "account", label: "URL da conta ActiveCampaign", kind: "text", placeholder: "https://suaconta.api-us1.com" }],
  },
  mailchimp: {
    id: "mailchimp",
    name: "Mailchimp",
    short: "Mailchimp",
    kind: "analytics",
    tier: "base",
    fields: [{ key: "account", label: "ID da conta Mailchimp", kind: "text", placeholder: "Conecte pela API Key do Mailchimp" }],
  },
  klaviyo: {
    id: "klaviyo",
    name: "Klaviyo",
    short: "Klaviyo",
    kind: "analytics",
    tier: "base",
    fields: [{ key: "account", label: "ID da conta Klaviyo", kind: "text", placeholder: "Conecte pela Private API Key do Klaviyo" }],
  },
  google_business_profile: {
    id: "google_business_profile",
    name: "Google Meu Negócio",
    short: "GMN",
    kind: "analytics",
    tier: "base",
    fields: [{ key: "account", label: "ID do local no Google Meu Negócio", kind: "text", placeholder: "locations/1234567890" }],
  },
  rd_station_marketing: {
    id: "rd_station_marketing",
    name: "RD Station Marketing",
    short: "RD Mkt",
    kind: "analytics",
    tier: "base",
    fields: [{ key: "account", label: "ID da conta RD Station Marketing", kind: "text", placeholder: "Conecte pelo login ou Access Token" }],
  },
  x: {
    id: "x",
    name: "X Ads",
    short: "X",
    kind: "ads",
    tier: "base",
    fields: [{ key: "account", label: "ID da conta de anúncios", kind: "text", placeholder: "18ce54d4x5t" }],
  },
  spotify: {
    id: "spotify",
    name: "Spotify Ads",
    short: "Spotify",
    kind: "ads",
    tier: "base",
    fields: [{ key: "account", label: "ID da conta de anúncios", kind: "text", placeholder: "Ex.: a1b2c3d4" }],
  },
  globo: {
    id: "globo",
    name: "Globo Ads",
    short: "Globo",
    kind: "ads",
    tier: "base",
    fields: [{ key: "account", label: "ID do anunciante", kind: "text", placeholder: "Ex.: 123456" }],
  },
  chatgpt: {
    id: "chatgpt",
    name: "ChatGPT Ads",
    short: "ChatGPT",
    kind: "ads",
    tier: "base",
    fields: [{ key: "account", label: "ID da conta de anúncios", kind: "text", placeholder: "Ex.: acct_123456" }],
  },
};

export const PLATFORM_ORDER: PlatformId[] = [
  "meta",
  "instagram",
  "facebook",
  "google",
  "ga4",
  "search_console",
  "google_business_profile",
  "tiktok",
  "linkedin",
  "rdstation",
  "hubspot",
  "pipedrive",
  "kommo",
  "salesforce",
  "hotmart",
  "kiwify",
  "woocommerce",
  "shopify",
  "nuvemshop",
  "eduzz",
  "activecampaign",
  "mailchimp",
  "klaviyo",
  "rd_station_marketing",
  "crm",
  "youtube",
  "mercado",
  "shopee",
  "x",
  "spotify",
  "globo",
  "chatgpt",
];

/**
 * As que funcionam de ponta a ponta hoje (login, sincronização e dashboards), na ordem do site.
 * As outras estão em desenvolvimento e entram em todos os planos quando ficarem prontas.
 */
export const AVAILABLE_PLATFORMS = ["meta", "instagram", "facebook", "google", "youtube", "tiktok", "linkedin", "mercado", "ga4", "search_console", "google_business_profile", "rdstation", "hubspot", "pipedrive", "kommo", "salesforce", "hotmart", "kiwify", "woocommerce", "shopify", "nuvemshop", "eduzz", "activecampaign", "mailchimp", "klaviyo", "rd_station_marketing"] as const satisfies readonly PlatformId[];

/** Nome curto para listas e selos ("Facebook" em vez de "Página do Facebook"). */
export const AVAILABLE_PLATFORM_LABEL: Record<(typeof AVAILABLE_PLATFORMS)[number], string> = {
  meta: "Meta Ads",
  instagram: "Instagram",
  facebook: "Facebook",
  google: "Google Ads",
  youtube: "YouTube",
  tiktok: "TikTok Ads",
  linkedin: "LinkedIn Ads",
  ga4: "GA4",
  search_console: "Search Console",
  google_business_profile: "Google Meu Negócio",
  mercado: "Mercado Ads",
  rdstation: "RD Station",
  hubspot: "HubSpot",
  pipedrive: "Pipedrive",
  kommo: "Kommo",
  salesforce: "Salesforce",
  hotmart: "Hotmart",
  kiwify: "Kiwify",
  woocommerce: "WooCommerce",
  shopify: "Shopify",
  nuvemshop: "Nuvemshop",
  eduzz: "Eduzz",
  activecampaign: "ActiveCampaign",
  mailchimp: "Mailchimp",
  klaviyo: "Klaviyo",
  rd_station_marketing: "RD Station Marketing",
};

/** "Meta Ads, Instagram, Facebook, Google Ads, YouTube, …, Kommo e Salesforce". */
export const availablePlatformsText = () => joinPt(AVAILABLE_PLATFORMS.map((id) => AVAILABLE_PLATFORM_LABEL[id]));


export const isAdPlatform = (id: PlatformId) => PLATFORMS[id].kind === "ads";
/** Orgânico (Instagram, Página): sem investimento; números próprios em organic_daily e organic_posts. */
export const isOrganicPlatform = (id: string): id is "instagram" | "facebook" => id === "instagram" || id === "facebook";
