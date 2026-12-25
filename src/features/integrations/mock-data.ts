// Login simulado (INTEGRATIONS_MODE=mock): perfil fictício e as contas que ele
// "enxerga". Fixo e determinístico: o mesmo login devolve sempre as mesmas
// contas, e o gerador de dados (área sync) parte do id externo de cada uma.
// IDs no formato do cadastro manual (Meta: act_<dígitos>; Google: 123-456-7890).

import type { ProviderId } from "./providers";

export type MockProfile = { id: string; name: string; email: string };

export type MockAccount = {
  externalId: string;
  name: string;
  currency: string;
  timezone: string;
  /** Meta: Business Manager dono da conta. */
  business?: { id: string; name: string };
  /** Google Ads: conta de administrador (MCC) que dá acesso. Instagram: a Página a que ele está ligado. */
  manager?: { id: string; name: string };
  /** Plataforma, quando não é a do próprio login (Meta: Página do Facebook e Instagram, orgânico). */
  platform?: "facebook" | "instagram";
};

/** O que falta para a conexão real (texto do selo "Modo de teste"). */
const NOTICE_OTHER = "Login e contas simulados. A conexão real precisa do app aprovado na plataforma e das credenciais no servidor.";

export const MOCK_NOTICE: Record<ProviderId, string> = {
  ga4: NOTICE_OTHER,
  tiktok: NOTICE_OTHER,
  linkedin: NOTICE_OTHER,
  mercado: NOTICE_OTHER,
  rdstation: NOTICE_OTHER,
  hubspot: NOTICE_OTHER,
  pipedrive: NOTICE_OTHER,
  kommo: NOTICE_OTHER,
  search_console: NOTICE_OTHER,
  salesforce: NOTICE_OTHER,
  hotmart: NOTICE_OTHER,
  kiwify: NOTICE_OTHER,
  woocommerce: NOTICE_OTHER,
  shopify: NOTICE_OTHER,
  nuvemshop: NOTICE_OTHER,
  eduzz: NOTICE_OTHER,
  activecampaign: NOTICE_OTHER,
  mailchimp: NOTICE_OTHER,
  klaviyo: NOTICE_OTHER,
  google_business_profile: NOTICE_OTHER,
  rd_station_marketing: NOTICE_OTHER,
  meta: "Login e contas simulados. A conexão real com o Meta precisa do app aprovado (ads_read e business_management), da configuração do Login for Business e das credenciais no servidor.",
  google:
    "Login e contas simulados. A conexão real com o Google precisa do cliente OAuth com a tela de consentimento verificada para o Google Ads, do developer token e das credenciais no servidor.",
};

const ANA = { name: "Ana Gestora (perfil fictício)", email: "ana.gestora@exemplo.com.br" };

export const MOCK_PROFILES: Record<ProviderId, MockProfile> = {
  ga4: { id: "mock-ga4-2093847561", ...ANA },
  tiktok: { id: "mock-tiktok-7712093847", ...ANA },
  linkedin: { id: "mock-linkedin-4820193", ...ANA },
  mercado: { id: "mock-mercado-182736", ...ANA },
  rdstation: { id: "mock-rdstation-55120", ...ANA },
  hubspot: { id: "mock-hubspot-4512345", ...ANA },
  pipedrive: { id: "mock-pipedrive-991203", ...ANA },
  kommo: { id: "mock-kommo-3041122", ...ANA },
  search_console: { id: "mock-gsc-981726355", ...ANA },
  salesforce: { id: "mock-salesforce-0055g00000", ...ANA },
  hotmart: { id: "mock-hotmart-771234", ...ANA },
  kiwify: { id: "mock-kiwify-881234", ...ANA },
  woocommerce: { id: "mock-woo-991234", ...ANA },
  shopify: { id: "mock-shopify-991235", ...ANA },
  nuvemshop: { id: "mock-nuvem-991236", ...ANA },
  eduzz: { id: "mock-eduzz-991237", ...ANA },
  activecampaign: { id: "mock-ac-991238", ...ANA },
  mailchimp: { id: "mock-mc-991239", ...ANA },
  klaviyo: { id: "mock-kl-991240", ...ANA },
  google_business_profile: { id: "mock-gbp-991241", ...ANA },
  rd_station_marketing: { id: "mock-rdmkt-991242", ...ANA },
  meta: { id: "mock-meta-1029384756", name: "Ana Gestora (perfil fictício)", email: "ana.gestora@exemplo.com.br" },
  google: { id: "mock-google-2093847561", name: "Ana Gestora (perfil fictício)", email: "ana.gestora@exemplo.com.br" },
};

const LOJA_BM = { id: "184736291045832", name: "Loja Exemplo" };
const MARCA_BM = { id: "297364810563927", name: "Marca Dois" };
const MCC = { id: "987-654-3210", name: "Agência Exemplo · MCC" };

const one = (externalId: string, name: string): MockAccount[] => [{ externalId, name, currency: "BRL", timezone: "America/Sao_Paulo" }];

export const MOCK_ACCOUNTS: Record<ProviderId, MockAccount[]> = {
  ga4: one("312345678", "Loja Exemplo · Site"),
  search_console: one("https://lojaexemplo.com.br/", "lojaexemplo.com.br (SEO)"),
  tiktok: one("7012345678901234567", "Loja Exemplo · TikTok"),
  linkedin: one("512345678", "Loja Exemplo · LinkedIn"),
  mercado: one("123456789", "Loja Exemplo · Mercado Livre"),
  rdstation: one("5f1a2b3c4d", "Loja Exemplo · RD Station CRM"),
  hubspot: one("4512345", "Loja Exemplo · HubSpot"),
  pipedrive: one("1234567", "Loja Exemplo · Pipedrive"),
  kommo: one("lojaexemplo", "Loja Exemplo · Kommo"),
  salesforce: one("00D5g000000LOJA", "Loja Exemplo · Salesforce"),
  hotmart: one("hotmart-loja-exemplo", "Loja Exemplo · Hotmart"),
  kiwify: one("kiwify-loja-exemplo", "Loja Exemplo · Kiwify"),
  woocommerce: one("lojaexemplo.com.br", "Loja Exemplo · WooCommerce"),
  shopify: one("lojaexemplo.myshopify.com", "Loja Exemplo · Shopify"),
  nuvemshop: one("1234567", "Loja Exemplo · Nuvemshop"),
  eduzz: one("eduzz-loja-exemplo", "Loja Exemplo · Eduzz"),
  activecampaign: one("lojaexemplo.api-us1.com", "Loja Exemplo · ActiveCampaign"),
  mailchimp: one("mc-loja-exemplo", "Loja Exemplo · Mailchimp"),
  klaviyo: one("kl-loja-exemplo", "Loja Exemplo · Klaviyo"),
  google_business_profile: one("locations/1029384756", "Loja Exemplo · Salvador"),
  rd_station_marketing: one("rdmkt-loja-exemplo", "Loja Exemplo · RD Station Marketing"),
  meta: [
    { externalId: "act_1029384756", name: "Loja Exemplo · Vendas", currency: "BRL", timezone: "America/Sao_Paulo", business: LOJA_BM },
    { externalId: "act_5647382910", name: "Loja Exemplo · Remarketing", currency: "BRL", timezone: "America/Sao_Paulo", business: LOJA_BM },
    { externalId: "act_8473629105", name: "Marca Dois · Brasil", currency: "BRL", timezone: "America/Sao_Paulo", business: MARCA_BM },
    // orgânico: a Página e o Instagram ligado a ela
    { externalId: "104857392016483", name: "Loja Exemplo", currency: "BRL", timezone: "America/Sao_Paulo", platform: "facebook" },
    { externalId: "17841400123456789", name: "@lojaexemplo", currency: "BRL", timezone: "America/Sao_Paulo", platform: "instagram", manager: { id: "104857392016483", name: "Loja Exemplo" } },
  ],
  google: [
    { externalId: "123-456-7890", name: "Loja Exemplo · Brasil", currency: "BRL", timezone: "America/Sao_Paulo", manager: MCC },
    { externalId: "234-567-8901", name: "Loja Exemplo · Shopping", currency: "BRL", timezone: "America/Sao_Paulo", manager: MCC },
  ],
};

export type MockAccountGroup = { id: string; name: string; accounts: MockAccount[] };

/** Contas agrupadas como o provedor mostra (BM no Meta, MCC no Google). */
export function mockAccountGroups(provider: ProviderId): MockAccountGroup[] {
  const groups = new Map<string, MockAccountGroup>();
  for (const a of MOCK_ACCOUNTS[provider]) {
    const owner = a.platform ? { id: "organico", name: "Páginas e Instagram" } : (a.business ?? a.manager ?? { id: a.externalId, name: a.name });
    const group = groups.get(owner.id) ?? { id: owner.id, name: owner.name, accounts: [] };
    group.accounts.push(a);
    groups.set(owner.id, group);
  }
  return [...groups.values()];
}
