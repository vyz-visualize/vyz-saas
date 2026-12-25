// Como cada plataforma entra no VYZ. Puro: serve à tela de contas, ao A Fazer
// e à documentação (docs/PLATAFORMAS.md, que segue esta mesma tabela).
//
//   oauth_write  login (OAuth) com leitura e escrita. Sem uso hoje: o VYZ não
//                altera as contas (OPTIMIZE_WRITES), só sugere;
//   oauth_read   login (OAuth) só leitura: dados entram, mudanças são manuais
//                (o VYZ sugere e a pessoa faz no gerenciador);
//   import       sem API aberta: os dados entram por planilha (CSV ou Google
//                Sheets) ou relatório agendado; mudanças são manuais.
//
// status = em que pé está no VYZ:
//   live        login pronto no código (falta a credencial e/ou a aprovação da plataforma);
//   planned     login a construir assim que a plataforma aprovar o app;
//   restricted  API existe, mas o acesso depende de aprovação difícil;
//   no_api      sem API para anunciantes hoje.

import { PLATFORM_ORDER, PLATFORMS, type PlatformId } from "./platforms";

export type ConnectMode = "oauth_write" | "oauth_read" | "import";
export type ConnectStatus = "live" | "planned" | "restricted" | "no_api";

export type PlatformConnection = {
  mode: ConnectMode;
  status: ConnectStatus;
  /** O que o VYZ consegue mudar pela API (vazio = nada). */
  writes: string[];
  /** Frase curta para a tela de contas. */
  note: string;
};

export const CONNECTIONS: Record<PlatformId, PlatformConnection> = {
  meta: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do Meta: dados das contas de anúncio, só leitura. Otimizações são sugeridas e feitas por você no Gerenciador.",
  },
  instagram: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Vem pelo login do Meta: seguidores, visualizações, interações e posts.",
  },
  facebook: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Vem pelo login do Meta: seguidores, visualizações, interações e posts.",
  },
  google: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do Google: dados das contas do Google Ads, só leitura. Otimizações são sugeridas e feitas por você no Google Ads.",
  },
  youtube: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Entra pelo login do Google Ads (as campanhas de vídeo estão lá).",
  },
  ga4: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do Google, só leitura (propriedades do GA4).",
  },
  search_console: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do Google, só leitura (sites verificados no Search Console).",
  },
  tiktok: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do TikTok: dados das contas de anúncio, só leitura.",
  },
  linkedin: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do LinkedIn: dados das contas de anúncio (leitura).",
  },
  rdstation: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do RD Station: leitura do CRM.",
  },
  hubspot: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do HubSpot: leitura do CRM.",
  },
  pipedrive: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do Pipedrive: leitura do CRM.",
  },
  kommo: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do Kommo: leitura do CRM.",
  },
  salesforce: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Token do Salesforce: leitura do CRM (oportunidades e leads).",
  },
  hotmart: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "API da Hotmart (Client ID e Secret): leitura de vendas, receita líquida, reembolsos e ticket médio.",
  },
  kiwify: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "API da Kiwify (Account ID, Client ID e Secret): leitura de vendas pagas, receita, reembolsos e ticket médio.",
  },
  woocommerce: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "REST API v3 do WooCommerce: leitura de pedidos pagos, receita, reembolsos e ticket médio.",
  },
  shopify: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Admin API do Shopify: leitura de pedidos pagos, receita, reembolsos e ticket médio.",
  },
  nuvemshop: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "API da Nuvemshop: leitura de pedidos pagos, receita, cancelamentos e ticket médio.",
  },
  eduzz: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "API MyEduzz v1: leitura de vendas pagas, ganho líquido, reembolsos e ticket médio.",
  },
  activecampaign: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "API v3 do ActiveCampaign: leitura de campanhas de e-mail, aberturas, cliques e contatos ativos.",
  },
  mailchimp: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Marketing API 3.0 do Mailchimp: leitura de campanhas enviadas, taxa de abertura, cliques, inscritos e receita.",
  },
  klaviyo: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "API do Klaviyo (Read-Only Key): leitura de campanhas de e-mail e listas.",
  },
  google_business_profile: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do Google (Business Profile): leitura de visualizações na Busca/Maps, cliques no site, rotas e ligações.",
  },
  rd_station_marketing: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login ou token do RD Station Marketing: leitura de analytics de e-mails, conversões e funil.",
  },
  crm: {
    mode: "import",
    status: "no_api",
    writes: [],
    note: "Outros CRMs: os dados entram por planilha (CSV ou Google Sheets).",
  },
  mercado: {
    mode: "oauth_read",
    status: "live",
    writes: [],
    note: "Login do Mercado Livre ou Access Token: leitura de campanhas e métricas do Product Ads.",
  },
  x: {
    mode: "oauth_read",
    status: "restricted",
    writes: [],
    note: "A API de anúncios do X depende de aprovação do X. Em desenvolvimento.",
  },
  shopee: {
    mode: "import",
    status: "restricted",
    writes: [],
    note: "A API da Shopee é só para parceiros aprovados. Os dados entram por planilha.",
  },
  spotify: {
    mode: "import",
    status: "no_api",
    writes: [],
    note: "O Spotify não abre API de anúncios. Os dados entram por planilha.",
  },
  globo: {
    mode: "import",
    status: "no_api",
    writes: [],
    note: "A Globo não tem API pública. Os dados entram por planilha ou relatório.",
  },
  chatgpt: {
    mode: "import",
    status: "no_api",
    writes: [],
    note: "O ChatGPT Ads ainda não tem API para anunciantes. Os dados entram por planilha.",
  },
};

export const MODE_LABEL: Record<ConnectMode, string> = {
  oauth_write: "Login com otimização",
  oauth_read: "Login, só leitura",
  import: "Importação por planilha",
};

/** Plataformas de mídia que entram por planilha (CSV ou Google Sheets). O CRM genérico não entra: não é mídia. */
export const IMPORT_PLATFORMS: PlatformId[] = PLATFORM_ORDER.filter((p) => CONNECTIONS[p].mode === "import" && PLATFORMS[p].kind === "ads");

export const isImportPlatform = (id: string): id is PlatformId => (IMPORT_PLATFORMS as string[]).includes(id);

/** Mídia com API própria que o VYZ sincroniza e lê como as planilhas (mesmas colunas de anúncio). */
export const API_AD_PLATFORMS: PlatformId[] = ["tiktok", "linkedin", "mercado"];

/** Mídia além de Meta e Google nos dashboards: planilha ou API (TikTok, LinkedIn). */
export const isGenericAdPlatform = (id: string): id is PlatformId => isImportPlatform(id) || (API_AD_PLATFORMS as string[]).includes(id);
