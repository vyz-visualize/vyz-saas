// Logins que conectam plataformas (OAuth) e o que cada um pede. Compartilhado
// entre o servidor (rotas de conexão, provedores) e a interface (botões, tela
// simulada). Só dados: pode ir para o navegador.

import type { PlatformId } from "@/features/accounts/platforms";

export const PROVIDER_IDS = ["meta", "google", "ga4", "search_console", "google_business_profile", "tiktok", "linkedin", "mercado", "rdstation", "hubspot", "pipedrive", "kommo", "salesforce", "hotmart", "kiwify", "woocommerce", "shopify", "nuvemshop", "eduzz", "activecampaign", "mailchimp", "klaviyo", "rd_station_marketing"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** Os dois logins principais: aparecem sempre (onboarding, início, tela de contas). */
export const CORE_PROVIDER_IDS = ["meta", "google"] as const satisfies readonly ProviderId[];

export const isProviderId = (v: unknown): v is ProviderId => typeof v === "string" && (PROVIDER_IDS as readonly string[]).includes(v);

export type ProviderPermission = { scope: string; label: string; detail: string };

/** Grupos da tela de contas, na ordem em que aparecem. */
export const PROVIDER_CATEGORIES = [
  { id: "midia", label: "Mídia paga", text: "Campanhas, investimento e resultados das plataformas de anúncio." },
  { id: "analytics", label: "Analytics", text: "Sessões, conversões e receita do site." },
  { id: "crm", label: "CRM", text: "Leads, negócios e vendas para cruzar com a mídia." },
  { id: "ecommerce", label: "E-commerce", text: "Vendas, receita líquida, reembolsos e ticket médio de checkouts e infoprodutos." },
  { id: "email_marketing", label: "E-mail Marketing", text: "Campanhas de e-mail, aberturas, cliques, listas e contatos ativos." },
] as const;
export type ProviderCategory = (typeof PROVIDER_CATEGORIES)[number]["id"];

/** Gênero gramatical, para montar "pelo/pela", "do/da", "nenhum/nenhuma". */
type Gender = "m" | "f";

export type ProviderInfo = {
  id: ProviderId;
  /** Plataforma de anúncios que a conexão alimenta (mesmo id). */
  platformId: PlatformId & ProviderId;
  name: string;
  /** Grupo na tela de contas. */
  category: ProviderCategory;
  /** Onde o usuário entra, em minúsculas e sem artigo ("conta do Google"). */
  loginName: string;
  loginGender: Gender;
  /** O que cada item conectado é ("conta de anúncio", "portal"), no singular. */
  accountNoun: string;
  accountGender: Gender;
  /** Como o item ocupa o plano (frase completa). */
  planRule: string;
  /** Como as contas se agrupam no provedor. */
  groupLabel: string;
  /** Escopos pedidos, em português (a tela simulada e a página de contas mostram). */
  permissions: ProviderPermission[];
};

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  meta: {
    id: "meta",
    platformId: "meta",
    name: "Meta Ads",
    category: "midia",
    loginName: "login do Facebook (Meta Business)",
    loginGender: "m",
    accountNoun: "conta de anúncio",
    accountGender: "f",
    planRule: "Cada Business Manager conta como 1 conta do plano; cada Instagram e cada Página, também 1.",
    groupLabel: "Business Manager",
    permissions: [
      { scope: "ads_read", label: "Ler os relatórios de anúncios", detail: "Campanhas, conjuntos, anúncios e métricas das contas que você escolher." },
      { scope: "business_management", label: "Ver os seus Business Managers", detail: "Para listar as contas de anúncio de cada BM." },
      { scope: "pages_show_list", label: "Ver as suas Páginas", detail: "Para listar as Páginas do Facebook e os Instagrams ligados a elas." },
      { scope: "read_insights", label: "Ler os números das Páginas", detail: "Seguidores, visualizações e interações das Páginas que você escolher." },
      { scope: "pages_read_engagement", label: "Ler os posts das Páginas", detail: "Posts e as interações deles, para o ranking de conteúdo." },
      { scope: "instagram_basic", label: "Ver o perfil do Instagram", detail: "Nome, seguidores e posts do perfil." },
      { scope: "instagram_manage_insights", label: "Ler os números do Instagram", detail: "Alcance, visualizações e interações do perfil, dos posts, reels e stories." },
    ],
  },
  google: {
    id: "google",
    platformId: "google",
    name: "Google Ads",
    category: "midia",
    loginName: "conta do Google",
    loginGender: "f",
    accountNoun: "conta de anúncio",
    accountGender: "f",
    planRule: "Cada conta de anúncio conta como 1 conta do plano.",
    groupLabel: "Conta de administrador (MCC)",
    permissions: [
      { scope: "https://www.googleapis.com/auth/adwords", label: "Acessar as suas contas do Google Ads", detail: "O VYZ lê campanhas, termos de pesquisa, produtos e métricas. O Google só tem esta permissão para a API do Google Ads, mas o VYZ não altera nada nas suas campanhas." },
      { scope: "openid email profile", label: "Ver seu nome e e-mail", detail: "Para mostrar qual login está conectado." },
    ],
  },
  ga4: {
    id: "ga4",
    platformId: "ga4",
    name: "GA4",
    category: "analytics",
    loginName: "conta do Google",
    loginGender: "f",
    accountNoun: "propriedade do GA4",
    accountGender: "f",
    planRule: "Cada propriedade do GA4 conta como 1 conta do plano.",
    groupLabel: "Conta do Analytics",
    permissions: [
      { scope: "https://www.googleapis.com/auth/analytics.readonly", label: "Ver os relatórios do Google Analytics", detail: "O VYZ lista as propriedades do GA4 e lê sessões, conversões e receita. Só leitura." },
      { scope: "openid email profile", label: "Ver seu nome e e-mail", detail: "Para mostrar qual login está conectado." },
    ],
  },
  tiktok: {
    id: "tiktok",
    platformId: "tiktok",
    name: "TikTok Ads",
    category: "midia",
    loginName: "TikTok for Business",
    loginGender: "m",
    accountNoun: "conta de anúncio",
    accountGender: "f",
    planRule: "Cada conta de anúncio conta como 1 conta do plano.",
    groupLabel: "Business Center",
    permissions: [{ scope: "ads_read", label: "Ler as contas e os relatórios de anúncios", detail: "Campanhas, grupos, anúncios e métricas das contas autorizadas." }],
  },
  linkedin: {
    id: "linkedin",
    platformId: "linkedin",
    name: "LinkedIn Ads",
    category: "midia",
    loginName: "login do LinkedIn",
    loginGender: "m",
    accountNoun: "conta de anúncio",
    accountGender: "f",
    planRule: "Cada conta de anúncio conta como 1 conta do plano.",
    groupLabel: "Contas de anúncios",
    permissions: [
      { scope: "r_ads r_ads_reporting", label: "Ler as contas e os relatórios de anúncios", detail: "Campanhas e métricas das contas de anúncios em que você tem acesso. Só leitura." },
      { scope: "openid profile email", label: "Ver seu nome e e-mail", detail: "Para mostrar qual login está conectado." },
    ],
  },
  mercado: {
    id: "mercado",
    platformId: "mercado",
    name: "Mercado Ads",
    category: "midia",
    loginName: "login do Mercado Livre",
    loginGender: "m",
    accountNoun: "conta de anunciante",
    accountGender: "f",
    planRule: "Cada conta de anunciante conta como 1 conta do plano.",
    groupLabel: "Anunciantes",
    permissions: [{ scope: "read offline_access", label: "Ler os relatórios do Product Ads", detail: "Campanhas, anúncios e métricas do Mercado Ads. Só leitura." }],
  },
  rdstation: {
    id: "rdstation",
    platformId: "rdstation",
    name: "RD Station CRM",
    category: "crm",
    loginName: "login do RD Station",
    loginGender: "m",
    accountNoun: "conta do CRM",
    accountGender: "f",
    planRule: "Cada conta do CRM conta como 1 conta do plano.",
    groupLabel: "Conta do CRM",
    permissions: [{ scope: "crm", label: "Ler contatos e negociações do CRM", detail: "Leads, negociações e valores ganhos para cruzar com a mídia. Só leitura." }],
  },
  hubspot: {
    id: "hubspot",
    platformId: "hubspot",
    name: "HubSpot",
    category: "crm",
    loginName: "login do HubSpot",
    loginGender: "m",
    accountNoun: "portal do HubSpot",
    accountGender: "m",
    planRule: "Cada portal do HubSpot conta como 1 conta do plano.",
    groupLabel: "Portal",
    permissions: [{ scope: "crm.objects.contacts.read crm.objects.deals.read crm.schemas.deals.read", label: "Ler contatos e negócios do CRM", detail: "Leads, negócios e valores ganhos para cruzar com a mídia. Só leitura." }],
  },
  pipedrive: {
    id: "pipedrive",
    platformId: "pipedrive",
    name: "Pipedrive",
    category: "crm",
    loginName: "login do Pipedrive",
    loginGender: "m",
    accountNoun: "empresa do Pipedrive",
    accountGender: "f",
    planRule: "Cada empresa do Pipedrive conta como 1 conta do plano.",
    groupLabel: "Empresa",
    permissions: [{ scope: "deals:read contacts:read", label: "Ler negócios e contatos", detail: "Leads, negócios e valores ganhos para cruzar com a mídia. Só leitura." }],
  },
  kommo: {
    id: "kommo",
    platformId: "kommo",
    name: "Kommo",
    category: "crm",
    loginName: "login do Kommo",
    loginGender: "m",
    accountNoun: "conta do Kommo",
    accountGender: "f",
    planRule: "Cada conta do Kommo conta como 1 conta do plano.",
    groupLabel: "Conta",
    permissions: [{ scope: "crm", label: "Ler leads e contatos", detail: "Leads, etapas do funil e valores ganhos para cruzar com a mídia. Só leitura." }],
  },
  search_console: {
    id: "search_console",
    platformId: "search_console",
    name: "Google Search Console",
    category: "analytics",
    loginName: "conta do Google",
    loginGender: "f",
    accountNoun: "propriedade do Search Console",
    accountGender: "f",
    planRule: "Cada site verificado no Search Console conta como 1 conta do plano.",
    groupLabel: "Propriedade",
    permissions: [
      { scope: "openid email profile", label: "Saber qual conta está conectada", detail: "Nome e e-mail, só para mostrar na sua tela de contas." },
      { scope: "https://www.googleapis.com/auth/webmasters.readonly", label: "Ler os relatórios de busca orgânica", detail: "Cliques, impressões, CTR e posição média dos sites verificados que você escolher. Só leitura." },
    ],
  },
  salesforce: {
    id: "salesforce",
    platformId: "salesforce",
    name: "Salesforce",
    category: "crm",
    loginName: "login do Salesforce",
    loginGender: "m",
    accountNoun: "organização do Salesforce",
    accountGender: "f",
    planRule: "Cada organização do Salesforce conta como 1 conta do plano.",
    groupLabel: "Organização",
    permissions: [{ scope: "api", label: "Ler oportunidades e leads", detail: "Oportunidades, etapas do funil e valores ganhos para cruzar com a mídia. Só leitura." }],
  },
  hotmart: {
    id: "hotmart",
    platformId: "hotmart",
    name: "Hotmart",
    category: "ecommerce",
    loginName: "API da Hotmart",
    loginGender: "f",
    accountNoun: "conta da Hotmart",
    accountGender: "f",
    planRule: "Cada conta da Hotmart conta como 1 conta do plano.",
    groupLabel: "Conta",
    permissions: [{ scope: "sales.read", label: "Ler histórico e resumo de vendas", detail: "Vendas aprovadas, receita líquida, reembolsos e ticket médio por dia. Só leitura." }],
  },
  kiwify: {
    id: "kiwify",
    platformId: "kiwify",
    name: "Kiwify",
    category: "ecommerce",
    loginName: "API da Kiwify",
    loginGender: "f",
    accountNoun: "conta da Kiwify",
    accountGender: "f",
    planRule: "Cada conta da Kiwify conta como 1 conta do plano.",
    groupLabel: "Conta",
    permissions: [{ scope: "sales.read", label: "Ler vendas e reembolsos", detail: "Vendas pagas, receita, reembolsos, chargebacks e ticket médio por dia. Só leitura." }],
  },
  woocommerce: {
    id: "woocommerce",
    platformId: "woocommerce",
    name: "WooCommerce",
    category: "ecommerce",
    loginName: "API REST do WooCommerce",
    loginGender: "f",
    accountNoun: "loja WooCommerce",
    accountGender: "f",
    planRule: "Cada loja WooCommerce conta como 1 conta do plano.",
    groupLabel: "Loja",
    permissions: [{ scope: "read", label: "Ler pedidos e vendas", detail: "Pedidos concluídos, receita, reembolsos, cancelamentos e ticket médio. Só leitura." }],
  },
  shopify: {
    id: "shopify",
    platformId: "shopify",
    name: "Shopify",
    category: "ecommerce",
    loginName: "Admin API do Shopify",
    loginGender: "f",
    accountNoun: "loja Shopify",
    accountGender: "f",
    planRule: "Cada loja Shopify conta como 1 conta do plano.",
    groupLabel: "Loja",
    permissions: [{ scope: "read_orders", label: "Ler pedidos e vendas", detail: "Pedidos pagos, receita líquida/bruta, reembolsos e ticket médio. Só leitura." }],
  },
  nuvemshop: {
    id: "nuvemshop",
    platformId: "nuvemshop",
    name: "Nuvemshop",
    category: "ecommerce",
    loginName: "API da Nuvemshop",
    loginGender: "f",
    accountNoun: "loja Nuvemshop",
    accountGender: "f",
    planRule: "Cada loja Nuvemshop conta como 1 conta do plano.",
    groupLabel: "Loja",
    permissions: [{ scope: "read_orders", label: "Ler pedidos e vendas", detail: "Pedidos pagos, faturamento, cancelamentos e ticket médio. Só leitura." }],
  },
  eduzz: {
    id: "eduzz",
    platformId: "eduzz",
    name: "Eduzz",
    category: "ecommerce",
    loginName: "API MyEduzz",
    loginGender: "f",
    accountNoun: "conta da Eduzz",
    accountGender: "f",
    planRule: "Cada conta da Eduzz conta como 1 conta do plano.",
    groupLabel: "Conta",
    permissions: [{ scope: "myeduzz_sales_read", label: "Ler vendas e ganhos", detail: "Vendas pagas, receita líquida/bruta, reembolsos e ticket médio. Só leitura." }],
  },
  activecampaign: {
    id: "activecampaign",
    platformId: "activecampaign",
    name: "ActiveCampaign",
    category: "email_marketing",
    loginName: "API v3 do ActiveCampaign",
    loginGender: "f",
    accountNoun: "conta ActiveCampaign",
    accountGender: "f",
    planRule: "Cada conta ActiveCampaign conta como 1 conta do plano.",
    groupLabel: "Conta",
    permissions: [{ scope: "api.read", label: "Ler campanhas e contatos", detail: "Envios, aberturas únicas, cliques únicos, bounces, descadastros e contatos ativos. Só leitura." }],
  },
  mailchimp: {
    id: "mailchimp",
    platformId: "mailchimp",
    name: "Mailchimp",
    category: "email_marketing",
    loginName: "API do Mailchimp",
    loginGender: "f",
    accountNoun: "conta Mailchimp",
    accountGender: "f",
    planRule: "Cada conta Mailchimp conta como 1 conta do plano.",
    groupLabel: "Conta",
    permissions: [{ scope: "api.read", label: "Ler campanhas e audiência", detail: "E-mails enviados, aberturas, cliques, inscritos e receita de e-commerce. Só leitura." }],
  },
  klaviyo: {
    id: "klaviyo",
    platformId: "klaviyo",
    name: "Klaviyo",
    category: "email_marketing",
    loginName: "API do Klaviyo",
    loginGender: "f",
    accountNoun: "conta Klaviyo",
    accountGender: "f",
    planRule: "Cada conta Klaviyo conta como 1 conta do plano.",
    groupLabel: "Conta",
    permissions: [{ scope: "read_only", label: "Ler campanhas e listas", detail: "Campanhas de e-mail e listas via Read-Only Key. Só leitura." }],
  },
  google_business_profile: {
    id: "google_business_profile",
    platformId: "google_business_profile",
    name: "Google Meu Negócio",
    category: "analytics",
    loginName: "conta do Google",
    loginGender: "f",
    accountNoun: "perfil do Google Meu Negócio",
    accountGender: "m",
    planRule: "Cada unidade/local do Google Meu Negócio conta como 1 conta do plano.",
    groupLabel: "Local",
    permissions: [
      { scope: "openid email profile", label: "Saber qual conta está conectada", detail: "Nome e e-mail, só para mostrar na sua tela de contas." },
      { scope: "https://www.googleapis.com/auth/business.manage", label: "Ler métricas do perfil da empresa", detail: "Visualizações na Busca e no Maps, cliques no site, rotas e ligações. Só leitura no VYZ." },
    ],
  },
  rd_station_marketing: {
    id: "rd_station_marketing",
    platformId: "rd_station_marketing",
    name: "RD Station Marketing",
    category: "email_marketing",
    loginName: "login do RD Station Marketing",
    loginGender: "m",
    accountNoun: "conta do RD Station Marketing",
    accountGender: "f",
    planRule: "Cada conta do RD Station Marketing conta como 1 conta do plano.",
    groupLabel: "Conta",
    permissions: [{ scope: "marketing.analytics", label: "Ler analytics de e-mails e conversões", detail: "E-mails entregues, aberturas, cliques, conversões e funil de marketing. Só leitura." }],
  },
};

const pelo = (g: Gender) => (g === "m" ? "pelo" : "pela");
const art = (g: Gender) => (g === "m" ? "o" : "a");
const de = (g: Gender) => (g === "m" ? "do" : "da");

/** "pelo login do Facebook (Meta Business)", "pela conta do Google". */
export const loginVia = (id: ProviderId) => `${pelo(PROVIDERS[id].loginGender)} ${PROVIDERS[id].loginName}`;
/** "o login do HubSpot", "a conta do Google". */
export const loginThe = (id: ProviderId) => `${art(PROVIDERS[id].loginGender)} ${PROVIDERS[id].loginName}`;
/** "do login do HubSpot", "da conta do Google". */
export const loginOf = (id: ProviderId) => `${de(PROVIDERS[id].loginGender)} ${PROVIDERS[id].loginName}`;
/** "nenhuma conta de anúncio", "nenhum portal do HubSpot". */
export const noAccount = (id: ProviderId) => `${PROVIDERS[id].accountGender === "m" ? "nenhum" : "nenhuma"} ${PROVIDERS[id].accountNoun}`;
/** Primeira letra maiúscula (para início de frase). */
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Escopos pedidos ao provedor (separados, como o provedor devolve). */
export const providerScopes = (id: ProviderId): string[] => PROVIDERS[id].permissions.flatMap((p) => p.scope.split(" "));

/** Caminho que começa a conexão (rota GET; o servidor confere papel e plano). */
export function connectHref(provider: ProviderId, next = "/painel/contas"): string {
  return `/api/integrations/${provider}/start?next=${encodeURIComponent(next)}`;
}
