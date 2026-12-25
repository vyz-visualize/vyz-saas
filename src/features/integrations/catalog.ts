// Catálogo unificado de conectores do VYZ: fonte única de metadados, categorias,
// modos de autenticação, busca/filtro e status de disponibilidade.
// Preparado para plugar novos conectores nativos (Search Console, Google Meu Negócio,
// Hotmart, Kiwify, Nuvemshop, Shopify, WooCommerce) sem espalhar if/switch pela UI.

import type { PlatformId } from "@/features/accounts/platforms";
import { PROVIDERS, type ProviderId } from "./providers";
import { tokenGuide } from "./token-connect";

export type ConnectorCategoryId =
  | "midia"
  | "organico"
  | "analytics_seo"
  | "negocio_local"
  | "crm"
  | "ecommerce"
  | "email_marketing";

export type ConnectorCategory = {
  id: ConnectorCategoryId;
  label: string;
  description: string;
};

export const CONNECTOR_CATEGORIES: readonly ConnectorCategory[] = [
  { id: "midia", label: "Mídia paga", description: "Campanhas, investimento e resultados das plataformas de anúncio." },
  { id: "organico", label: "Orgânico", description: "Redes sociais, alcance, seguidores e desempenho de posts." },
  { id: "analytics_seo", label: "Analytics & SEO", description: "Sessões, conversões, buscas orgânicas e receita do site." },
  { id: "negocio_local", label: "Negócio Local", description: "Visualizações, buscas, rotas e ligações no Google." },
  { id: "crm", label: "CRM", description: "Leads, negócios e vendas para cruzar com a mídia." },
  { id: "ecommerce", label: "E-commerce", description: "Vendas, pedidos, ticket médio e produtos de lojas e checkouts." },
  { id: "email_marketing", label: "E-mail Marketing", description: "Campanhas de e-mail, aberturas, cliques, automações e base de contatos." },
] as const;

export type AuthMode = "oauth" | "token" | "service_account" | "spreadsheet";

export type ConnectorAvailability = "live" | "token_only" | "coming_soon";

export type ConnectorDefinition = {
  id: string;
  name: string;
  shortDescription: string;
  category: ConnectorCategoryId;
  /** Provedor OAuth/Token correspondente no backend (quando já existe no código). */
  providerId?: ProviderId;
  /** Plataforma de conta (quando difere do providerId, ex.: instagram/facebook via meta). */
  platformId?: PlatformId;
  /** Modos de autenticação suportados por este conector. */
  authModes: readonly AuthMode[];
  /** Estado estrutural no produto. */
  availability: ConnectorAvailability;
  /** Palavras-chave para busca rápida no catálogo. */
  keywords: readonly string[];
  /** Nota curta quando o conector está planejado para a próxima onda. */
  roadmapNote?: string;
};

export const CONNECTOR_CATALOG: readonly ConnectorDefinition[] = [
  // Mídia paga
  {
    id: "meta",
    name: "Meta Ads",
    shortDescription: "Campanhas, conjuntos, anúncios, criativos e diagnóstico de tracking.",
    category: "midia",
    providerId: "meta",
    platformId: "meta",
    authModes: ["oauth", "token"],
    availability: "live",
    keywords: ["meta", "facebook ads", "instagram ads", "trafego", "anuncios", "bm"],
  },
  {
    id: "google",
    name: "Google Ads",
    shortDescription: "Campanhas de Pesquisa, Display, Performance Max e YouTube Ads.",
    category: "midia",
    providerId: "google",
    platformId: "google",
    authModes: ["oauth", "service_account"],
    availability: "live",
    keywords: ["google", "adwords", "youtube", "search", "pmax", "mcc"],
  },
  {
    id: "tiktok",
    name: "TikTok Ads",
    shortDescription: "Campanhas, investimento, visualizações e conversões no TikTok for Business.",
    category: "midia",
    providerId: "tiktok",
    platformId: "tiktok",
    authModes: ["oauth", "token"],
    availability: "live",
    keywords: ["tiktok", "video", "ads", "anuncios"],
  },
  {
    id: "linkedin",
    name: "LinkedIn Ads",
    shortDescription: "Campanhas B2B, geração de leads e métricas de anúncios no LinkedIn.",
    category: "midia",
    providerId: "linkedin",
    platformId: "linkedin",
    authModes: ["oauth", "token"],
    availability: "live",
    keywords: ["linkedin", "b2b", "ads", "leads"],
  },
  {
    id: "mercado",
    name: "Mercado Ads",
    shortDescription: "Campanhas Product Ads, impressões, cliques, investimento, vendas e ACOS no Mercado Livre.",
    category: "midia",
    providerId: "mercado",
    platformId: "mercado",
    authModes: ["oauth", "token"],
    availability: "live",
    keywords: ["mercado livre", "meli", "product ads", "marketplace", "acos"],
  },

  // Orgânico
  {
    id: "instagram",
    name: "Instagram",
    shortDescription: "Seguidores, alcance, visualizações, posts, reels e stories (pelo login do Meta).",
    category: "organico",
    providerId: "meta",
    platformId: "instagram",
    authModes: ["oauth", "token"],
    availability: "live",
    keywords: ["instagram", "ig", "organico", "reels", "stories", "social"],
  },
  {
    id: "facebook",
    name: "Página do Facebook",
    shortDescription: "Seguidores, alcance, engajamento e ranking de posts (pelo login do Meta).",
    category: "organico",
    providerId: "meta",
    platformId: "facebook",
    authModes: ["oauth", "token"],
    availability: "live",
    keywords: ["facebook", "pagina", "organico", "social"],
  },

  // Analytics & SEO
  {
    id: "ga4",
    name: "Google Analytics 4 (GA4)",
    shortDescription: "Sessões, usuários, eventos de conversão, canais e receita do site.",
    category: "analytics_seo",
    providerId: "ga4",
    platformId: "ga4",
    authModes: ["oauth", "service_account", "token"],
    availability: "live",
    keywords: ["ga4", "analytics", "google analytics", "site", "sessoes"],
  },
  {
    id: "google_search_console",
    name: "Google Search Console",
    shortDescription: "Cliques orgânicos, impressões, CTR e posição média dos sites verificados.",
    category: "analytics_seo",
    providerId: "search_console",
    platformId: "search_console",
    authModes: ["oauth"],
    availability: "live",
    keywords: ["seo", "search console", "gsc", "google", "palavras-chave", "organico"],
  },

  // Negócio Local
  {
    id: "google_business_profile",
    name: "Google Meu Negócio",
    shortDescription: "Visualizações na Busca e no Maps, cliques no site, solicitações de rota e ligações.",
    category: "negocio_local",
    providerId: "google_business_profile",
    platformId: "google_business_profile",
    authModes: ["oauth"],
    availability: "live",
    keywords: ["google meu negocio", "gmn", "gbp", "maps", "local", "rotas", "ligacoes"],
  },

  // CRM
  {
    id: "rdstation",
    name: "RD Station CRM",
    shortDescription: "Leads, negociações, etapas do funil e receita ganha no RD Station CRM v2.",
    category: "crm",
    providerId: "rdstation",
    platformId: "rdstation",
    authModes: ["oauth"],
    availability: "live",
    keywords: ["rd station", "rd", "crm", "leads", "vendas"],
  },
  {
    id: "hubspot",
    name: "HubSpot",
    shortDescription: "Contatos, negócios, pipelines e vendas atribuídas no HubSpot CRM.",
    category: "crm",
    providerId: "hubspot",
    platformId: "hubspot",
    authModes: ["oauth", "token"],
    availability: "live",
    keywords: ["hubspot", "crm", "deals", "negocios", "leads"],
  },
  {
    id: "pipedrive",
    name: "Pipedrive",
    shortDescription: "Negócios, funil comercial e receita ganha (conecta por token pessoal).",
    category: "crm",
    providerId: "pipedrive",
    platformId: "pipedrive",
    authModes: ["token", "oauth"],
    availability: "token_only",
    keywords: ["pipedrive", "crm", "vendas", "funil"],
  },
  {
    id: "kommo",
    name: "Kommo",
    shortDescription: "Leads, etapas do funil e vendas do Kommo CRM (conecta por token).",
    category: "crm",
    providerId: "kommo",
    platformId: "kommo",
    authModes: ["token", "oauth"],
    availability: "token_only",
    keywords: ["kommo", "amocrm", "crm", "whatsapp", "leads"],
  },
  {
    id: "salesforce",
    name: "Salesforce",
    shortDescription: "Oportunidades, etapas e leads via SOQL (token de sessão).",
    category: "crm",
    providerId: "salesforce",
    platformId: "salesforce",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["salesforce", "crm", "enterprise", "oportunidades"],
  },

  // E-commerce & Infoprodutos (preparado para Frente 3)
  {
    id: "hotmart",
    name: "Hotmart",
    shortDescription: "Vendas aprovadas, receita líquida, reembolsos, cancelamentos e ticket médio.",
    category: "ecommerce",
    providerId: "hotmart",
    platformId: "hotmart",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["hotmart", "infoproduto", "checkout", "vendas", "curso"],
  },
  {
    id: "kiwify",
    name: "Kiwify",
    shortDescription: "Vendas pagas, receita, reembolsos, chargebacks e ticket médio de produtos digitais.",
    category: "ecommerce",
    providerId: "kiwify",
    platformId: "kiwify",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["kiwify", "infoproduto", "checkout", "assinaturas", "vendas"],
  },
  {
    id: "woocommerce",
    name: "WooCommerce",
    shortDescription: "Pedidos concluídos, faturamento, reembolsos e ticket médio da loja WordPress.",
    category: "ecommerce",
    providerId: "woocommerce",
    platformId: "woocommerce",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["woocommerce", "wordpress", "ecommerce", "loja", "pedidos"],
  },
  {
    id: "shopify",
    name: "Shopify",
    shortDescription: "Pedidos pagos, receita líquida e bruta, reembolsos e ticket médio da loja Shopify.",
    category: "ecommerce",
    providerId: "shopify",
    platformId: "shopify",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["shopify", "ecommerce", "loja", "pedidos", "vendas"],
  },
  {
    id: "nuvemshop",
    name: "Nuvemshop",
    shortDescription: "Pedidos pagos, faturamento, cancelamentos e ticket médio na Nuvemshop.",
    category: "ecommerce",
    providerId: "nuvemshop",
    platformId: "nuvemshop",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["nuvemshop", "tiendanube", "ecommerce", "loja", "pedidos"],
  },
  {
    id: "eduzz",
    name: "Eduzz",
    shortDescription: "Vendas pagas, receita líquida, reembolsos e ticket médio no MyEduzz.",
    category: "ecommerce",
    providerId: "eduzz",
    platformId: "eduzz",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["eduzz", "myeduzz", "infoproduto", "checkout", "vendas", "curso"],
  },

  // E-mail Marketing & Automação
  {
    id: "activecampaign",
    name: "ActiveCampaign",
    shortDescription: "Campanhas de e-mail, aberturas, cliques, descadastros e contatos ativos.",
    category: "email_marketing",
    providerId: "activecampaign",
    platformId: "activecampaign",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["activecampaign", "active campaign", "email", "automacao", "newsletter", "disparo"],
  },
  {
    id: "mailchimp",
    name: "Mailchimp",
    shortDescription: "Campanhas enviadas, taxa de abertura, cliques, inscritos e receita.",
    category: "email_marketing",
    providerId: "mailchimp",
    platformId: "mailchimp",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["mailchimp", "email", "newsletter", "audiencia", "inscritos", "disparo"],
  },
  {
    id: "klaviyo",
    name: "Klaviyo",
    shortDescription: "Campanhas de e-mail e listas para e-commerce e retenção.",
    category: "email_marketing",
    providerId: "klaviyo",
    platformId: "klaviyo",
    authModes: ["token"],
    availability: "token_only",
    keywords: ["klaviyo", "email", "ecommerce", "retencao", "fluxos", "listas"],
  },
  {
    id: "rd_station_marketing",
    name: "RD Station Marketing",
    shortDescription: "Analytics de e-mail marketing, taxas de abertura/clique, conversões de LPs e funil.",
    category: "email_marketing",
    providerId: "rd_station_marketing",
    platformId: "rd_station_marketing",
    authModes: ["oauth", "token"],
    availability: "live",
    keywords: ["rd station", "rd marketing", "email", "automacao", "leads", "landing pages", "funil"],
  },
] as const;

export type ConnectorBadgeStatus = "connected" | "oauth_ready" | "token_ready" | "coming_soon";

/** Resolve o selo de status de um conector na interface do catálogo. */
export function resolveConnectorStatus(input: {
  connector: ConnectorDefinition;
  connected: boolean;
  loginReady: readonly ProviderId[];
}): ConnectorBadgeStatus {
  if (input.connected) return "connected";
  if (input.connector.availability === "coming_soon") return "coming_soon";
  const pid = input.connector.providerId;
  if (pid && input.loginReady.includes(pid)) return "oauth_ready";
  if (pid && Boolean(tokenGuide(pid))) return "token_ready";
  return "coming_soon";
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

/** Filtra o catálogo por termo de busca e/ou categoria. */
export function filterConnectors(opts: {
  query?: string;
  category?: ConnectorCategoryId | "all";
  items?: readonly ConnectorDefinition[];
}): ConnectorDefinition[] {
  const list = opts.items ?? CONNECTOR_CATALOG;
  const cat = opts.category && opts.category !== "all" ? opts.category : null;
  const q = normalize(opts.query ?? "");

  return list.filter((item) => {
    if (cat && item.category !== cat) return false;
    if (!q) return true;
    const haystack = normalize([item.name, item.shortDescription, ...item.keywords].join(" "));
    return haystack.includes(q);
  });
}

/** Devolve os conectores que aceitam OAuth ou Token hoje (para seleção no Link do Cliente). */
export function inviteableProviders(loginReady: readonly ProviderId[]): {
  id: ProviderId;
  name: string;
  category: ConnectorCategoryId;
  hasOAuth: boolean;
  hasToken: boolean;
}[] {
  const seen = new Set<ProviderId>();
  const out: { id: ProviderId; name: string; category: ConnectorCategoryId; hasOAuth: boolean; hasToken: boolean }[] = [];
  for (const c of CONNECTOR_CATALOG) {
    if (!c.providerId || c.availability === "coming_soon" || seen.has(c.providerId)) continue;
    const hasOAuth = loginReady.includes(c.providerId);
    const hasToken = Boolean(tokenGuide(c.providerId));
    if (!hasOAuth && !hasToken) continue;
    seen.add(c.providerId);
    out.push({
      id: c.providerId,
      name: PROVIDERS[c.providerId].name,
      category: c.category,
      hasOAuth,
      hasToken,
    });
  }
  return out;
}
