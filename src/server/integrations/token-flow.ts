import "server-only";

// Conexão por token (opção secundária ao login): confere o que o cliente colou e devolve o
// que a conexão grava (saveConnection, o mesmo caminho do login). As mensagens de erro vão
// para a tela, então dizem o que fazer e em que passo do tutorial; nunca levam o token.
// O perfil leva o prefixo "token:" para não substituir um login da mesma pessoa.

import type { ProviderId } from "@/features/integrations/providers";
import { cleanToken, jwtExpiry, metaTokenProblem, tiktokAuthCode, TOKEN_SCOPE } from "@/features/integrations/token-connect";
import { AppError, appError } from "@/server/supabase/errors";
import { markOwnAppToken } from "./meta-auth";
import { GA4_SCOPE, ga4Provider } from "./providers/ga4";
import { googleCustomerId, ga4PropertyId, VYZ_SA_EMAIL, VYZ_SA_SCOPE } from "@/features/integrations/vyz-service-account";
import { packServiceAccount, parseServiceAccountKey, serviceAccountTokens, vyzServiceAccountTokens } from "./providers/google-service-account";
import { ADWORDS_SCOPE, googleAccountsUnder } from "./providers/google";
import { fetchJson } from "./providers/http";
import { kommoDomain, kommoProvider } from "./providers/kommo";
import { linkedinProvider } from "./providers/linkedin";
import { graph, metaProvider } from "./providers/meta";
import { account, bearer } from "./providers/oauth2";
import { PIPEDRIVE_API_TOKEN, pipedriveProvider } from "./providers/pipedrive";
import { salesforceInstance, salesforceProvider } from "./providers/salesforce";
import { exchangeHotmartCredentials, verifyHotmartSalesAccess } from "./providers/hotmart";
import { exchangeKiwifyCredentials, verifyKiwifySalesAccess } from "./providers/kiwify";
import { normalizeWooCommerceUrl, packWooCommerceAccess, verifyWooCommerceAccess } from "./providers/woocommerce";
import { normalizeShopifyDomain, packShopifyAccess, verifyShopifyAccess } from "./providers/shopify";
import { normalizeNuvemshopStoreId, packNuvemshopAccess, verifyNuvemshopAccess } from "./providers/nuvemshop";
import { verifyEduzzSalesAccess } from "./providers/eduzz";
import { normalizeActiveCampaignUrl, packActiveCampaignAccess, verifyActiveCampaignAccess } from "./providers/activecampaign";
import { parseMailchimpApiKey, verifyMailchimpAccess } from "./providers/mailchimp";
import { validateKlaviyoApiKey, verifyKlaviyoAccess } from "./providers/klaviyo";
import { discoverMercadoAccounts, mercadoProvider } from "./providers/mercado";
import { verifyRdStationMarketingAccess } from "./providers/rd-station-marketing";
import { TIKTOK_API, tiktokData, tiktokProvider, type TiktokEnvelope } from "./providers/tiktok";
import { ProviderError, type DiscoveredAccount, type OAuthTokens, type ProviderProfile } from "./providers/types";

export type TokenCheck = { tokens: OAuthTokens; profile: ProviderProfile; accounts: DiscoveredAccount[] };

/** Confere o token e lista as contas. Lança AppError com a mensagem para a tela (no campo certo, quando é de um campo). */
export async function checkToken(provider: ProviderId, fields: Record<string, string>): Promise<TokenCheck> {
  switch (provider) {
    case "meta":
      return checkMetaToken(fields.token ?? "");
    case "google":
      return checkGoogleVyz(fields.customer_id ?? "");
    case "ga4":
      // Com a chave colada, usa a conta de serviço do cliente; sem ela, a do VYZ e o ID da propriedade.
      return (fields.json ?? "").trim() ? checkGa4Key(fields.json ?? "") : checkGa4Vyz(fields.property ?? "");
    case "tiktok":
      return checkTiktok(fields);
    case "linkedin":
      return checkLinkedin(fields.token ?? "");
    case "hubspot":
      return checkHubspot(fields.token ?? "");
    case "pipedrive":
      return checkPipedrive(fields.token ?? "");
    case "kommo":
      return checkKommo(fields);
    case "salesforce":
      return checkSalesforce(fields);
    case "hotmart":
      return checkHotmart(fields);
    case "kiwify":
      return checkKiwify(fields);
    case "woocommerce":
      return checkWooCommerce(fields);
    case "shopify":
      return checkShopify(fields);
    case "nuvemshop":
      return checkNuvemshop(fields);
    case "eduzz":
      return checkEduzz(fields);
    case "activecampaign":
      return checkActiveCampaign(fields);
    case "mailchimp":
      return checkMailchimp(fields);
    case "klaviyo":
      return checkKlaviyo(fields);
    case "mercado":
      return checkMercado(fields);
    case "rd_station_marketing":
      return checkRdStationMarketing(fields);
    default:
      throw appError("validation", "Esta plataforma ainda não aceita conexão por token.");
  }
}

const fieldError = (message: string, field = "token") => appError("validation", message, { [field]: message });
const asToken = (profile: ProviderProfile): ProviderProfile => ({ ...profile, id: `token:${profile.id}`.slice(0, 200), name: `${profile.name} · token`.slice(0, 200) });
const required = (value: string, field: string, message: string) => {
  if (!value) throw fieldError(message, field);
  return value;
};

/** Erro de API (fora do Meta) em linguagem de quem está seguindo o tutorial. */
function platformError(err: unknown, platform: string, hints: { forbidden?: string; field?: string } = {}): AppError {
  if (err instanceof AppError) return err;
  if (!(err instanceof ProviderError)) return appError("unknown", "Não foi possível conferir agora. Tente de novo em instantes.");
  if (err.code === "provedor_indisponivel") return appError("unavailable", `O ${platform} não respondeu agora. Tente de novo em instantes.`);
  if (err.status === 403 && hints.forbidden) return fieldError(hints.forbidden, hints.field);
  return fieldError(`O ${platform} recusou: confira se copiou inteiro e se ainda vale. Se continuar, gere de novo seguindo os passos.`, hints.field);
}

// ---- Meta ------------------------------------------------------------------------------------

/** Código de erro da Graph API que o ProviderError traz no diagnóstico ("code=190"). */
const graphCode = (err: ProviderError) => Number(/\bcode=(\d+)/.exec(err.message)?.[1] ?? NaN);

/** Erro do Meta em linguagem de quem está seguindo o tutorial. */
export function metaTokenError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (!(err instanceof ProviderError)) return appError("unknown", "Não foi possível conferir o token agora. Tente de novo em instantes.");
  const code = graphCode(err);
  if (err.code === "provedor_indisponivel" || [4, 17, 32, 613].includes(code)) return appError("unavailable", "O Meta não respondeu agora. Tente de novo em instantes.");
  if (code === 190) return fieldError("O Meta recusou o token: ele está incompleto, expirou ou foi revogado. Gere um novo (passo 5) e cole de novo.");
  if (code === 10 || (code >= 200 && code < 300)) return fieldError("Falta permissão no token. Gere de novo marcando as permissões do passo 5.");
  if (code === 100) return fieldError("O Meta recusou a leitura. Confira se \"Exigir segredo do app\" está desligado (passo 2) e se o token tem as permissões do passo 5.");
  return fieldError("O Meta recusou o token. Confira os passos e gere um novo.");
}

/** Permissões concedidas ao token (vazio quando o Meta não informa: a conexão segue pelas contas que vierem). */
async function metaGrantedScopes(token: string): Promise<string[]> {
  try {
    const res = await graph<{ data?: { permission?: string; status?: string }[] }>("/me/permissions", {}, token, "Meta: permissões do token");
    return (res.data ?? []).filter((p) => p.status === "granted" && p.permission).map((p) => p.permission as string);
  } catch {
    return [];
  }
}

/** Validade do token (o token de usuário do sistema com "Nunca" não expira: sem data). */
async function metaExpiry(token: string): Promise<string | undefined> {
  try {
    const res = await graph<{ data?: { expires_at?: number } }>("/debug_token", { input_token: token }, token, "Meta: validade do token");
    const at = res.data?.expires_at;
    return at ? new Date(at * 1000).toISOString() : undefined;
  } catch {
    return undefined;
  }
}

async function checkMetaToken(raw: string): Promise<TokenCheck> {
  const token = cleanToken(raw);
  const problem = metaTokenProblem(token);
  if (problem) throw fieldError(problem);
  // gerado no app do cliente: as chamadas vão sem a prova do segredo do app do VYZ
  markOwnAppToken(token);
  const meta = metaProvider();
  try {
    const profile = await meta.fetchProfile(token);
    const [scopes, accounts, expiresAt] = await Promise.all([metaGrantedScopes(token), meta.listAccounts(token), metaExpiry(token)]);
    const ads = scopes.includes("ads_read") || scopes.includes("ads_management");
    const organic = scopes.includes("pages_show_list") || scopes.includes("instagram_basic");
    if (scopes.length && !ads && !organic) throw fieldError("O token não tem as permissões de anúncios nem de Páginas. Gere de novo marcando as permissões do passo 5.");
    if (!accounts.length) {
      throw fieldError("O token funciona, mas não enxerga nenhuma conta de anúncio nem Página. Atribua os ativos ao usuário do sistema (passo 4) e tente de novo.");
    }
    return {
      tokens: { accessToken: token, expiresAt, scopes: [...scopes, TOKEN_SCOPE] },
      profile: { id: profile.id, name: `${profile.name} · token`.slice(0, 200) },
      accounts,
    };
  } catch (err) {
    throw metaTokenError(err);
  }
}

// ---- GA4 (conta de serviço) -----------------------------------------------------------------

async function checkGa4Key(raw: string): Promise<TokenCheck> {
  const key = parseServiceAccountKey(raw);
  if (!key) throw fieldError("Isso não parece a chave JSON de uma conta de serviço do Google. Cole o conteúdo inteiro do arquivo JSON baixado (como fazer, no fim do tutorial).", "json");
  const packed = packServiceAccount(key);
  let tokens: OAuthTokens;
  try {
    tokens = await serviceAccountTokens(packed, GA4_SCOPE);
  } catch (err) {
    throw platformError(err, "Google", { field: "json" });
  }
  try {
    const accounts = await ga4Provider().listAccounts(tokens.accessToken);
    if (!accounts.length) throw fieldError(`A conta de serviço não enxerga nenhuma propriedade. Adicione ${key.client_email} como Leitor no GA4 e tente de novo.`, "json");
    return {
      tokens: { ...tokens, scopes: [GA4_SCOPE, TOKEN_SCOPE] },
      profile: asToken({ id: key.client_email, name: key.client_email, email: key.client_email }),
      accounts,
    };
  } catch (err) {
    throw platformError(err, "Google", { field: "json", forbidden: "O Google recusou a leitura: confira se a Google Analytics Admin API e a Data API estão ativas no projeto da conta de serviço." });
  }
}

// ---- Google Ads e GA4 pela conta de serviço do VYZ ---------------------------------------------
// O cliente adiciona VYZ_SA_EMAIL como usuário de leitura e informa o ID. Só entram as contas
// desse ID (a conta de serviço é uma só para todos os clientes); actions.ts ainda confere que
// nenhum outro workspace já conectou o mesmo ID por este caminho.

const vyzProfile = (kind: string, id: string, label: string): ProviderProfile => ({ id: `vyzsa:${kind}:${id}`, name: `Acesso de leitura VYZ · ${label}`, email: VYZ_SA_EMAIL });

async function checkGoogleVyz(raw: string): Promise<TokenCheck> {
  const id = googleCustomerId(raw);
  if (!id) throw fieldError("O ID da conta do Google Ads tem 10 números, como 123-456-7890 (aparece no topo do Google Ads).", "customer_id");
  const dashedId = `${id.slice(0, 3)}-${id.slice(3, 6)}-${id.slice(6)}`;
  let tokens: OAuthTokens;
  try {
    tokens = await vyzServiceAccountTokens(ADWORDS_SCOPE);
  } catch (err) {
    throw platformError(err, "Google", { field: "customer_id" });
  }
  let accounts: DiscoveredAccount[];
  try {
    accounts = await googleAccountsUnder(tokens.accessToken, id);
  } catch (err) {
    throw platformError(err, "Google Ads", { field: "customer_id" });
  }
  if (!accounts.length) {
    throw fieldError(`O VYZ ainda não enxerga a conta ${dashedId}. Confira o passo 2 (${VYZ_SA_EMAIL} como Somente leitura nessa conta) e tente de novo em 1 minuto.`, "customer_id");
  }
  return { tokens: { ...tokens, scopes: [ADWORDS_SCOPE, TOKEN_SCOPE, VYZ_SA_SCOPE] }, profile: vyzProfile("google", id, dashedId), accounts };
}

async function checkGa4Vyz(raw: string): Promise<TokenCheck> {
  const id = ga4PropertyId(raw);
  if (!id) throw fieldError("O ID da propriedade do GA4 só tem números (Administrador > Detalhes da propriedade). Ou cole a chave JSON da sua conta de serviço.", "property");
  let tokens: OAuthTokens;
  try {
    tokens = await vyzServiceAccountTokens(GA4_SCOPE);
  } catch (err) {
    throw platformError(err, "Google", { field: "property" });
  }
  let accounts: DiscoveredAccount[];
  try {
    accounts = (await ga4Provider().listAccounts(tokens.accessToken)).filter((a) => a.external_id === id);
  } catch (err) {
    throw platformError(err, "GA4", { field: "property" });
  }
  if (!accounts.length) throw fieldError(`O VYZ ainda não enxerga a propriedade ${id}. Confira o passo 2 (${VYZ_SA_EMAIL} como Leitor nessa propriedade) e tente de novo em 1 minuto.`, "property");
  return { tokens: { ...tokens, scopes: [GA4_SCOPE, TOKEN_SCOPE, VYZ_SA_SCOPE] }, profile: vyzProfile("ga4", id, `propriedade ${id}`), accounts };
}

// ---- TikTok (app do cliente) ----------------------------------------------------------------

async function checkTiktok(fields: Record<string, string>): Promise<TokenCheck> {
  const appId = required((fields.app_id ?? "").trim(), "app_id", "Cole o App ID do seu app (passo 1).");
  if (!/^\d{6,30}$/.test(appId)) throw fieldError("O App ID do TikTok só tem números.", "app_id");
  const secret = required((fields.secret ?? "").trim(), "secret", "Cole o Secret do seu app (passo 1).");
  const code = required(tiktokAuthCode(fields.auth_code ?? ""), "auth_code", "Cole o endereço do retorno ou o auth_code (passo 2).");

  let accessToken: string;
  let scopes: string[];
  try {
    const res = await fetchJson<TiktokEnvelope<{ access_token: string; scope?: number[] }>>(`${TIKTOK_API}/oauth2/access_token/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id: appId, secret, auth_code: code }),
      label: "TikTok: troca do código (token)",
    });
    const d = tiktokData(res, "TikTok: troca do código (token)");
    accessToken = d.access_token;
    scopes = (d.scope ?? []).map(String);
  } catch (err) {
    if (err instanceof ProviderError && err.code !== "provedor_indisponivel") {
      throw fieldError("O TikTok recusou o código: ele vale 1 hora e só uma vez, e o App ID e o Secret precisam ser do mesmo app. Autorize de novo (passo 2).", "auth_code");
    }
    throw platformError(err, "TikTok", { field: "auth_code" });
  }

  try {
    const url = new URL(`${TIKTOK_API}/oauth2/advertiser/get/`);
    url.search = new URLSearchParams({ app_id: appId, secret }).toString();
    const res = await fetchJson<TiktokEnvelope<{ list?: { advertiser_id: string | number; advertiser_name?: string }[] }>>(url, {
      headers: { "Access-Token": accessToken },
      label: "TikTok: contas de anúncio (token)",
    });
    const accounts = (tiktokData(res, "TikTok: contas de anúncio (token)").list ?? []).map((a) => account("tiktok", a.advertiser_id, a.advertiser_name));
    if (!accounts.length) throw fieldError("A autorização não trouxe nenhuma conta de anúncios. Autorize de novo marcando as contas (passo 2).", "auth_code");
    const profile = await tiktokProvider().fetchProfile(accessToken);
    return { tokens: { accessToken, scopes: [...scopes, TOKEN_SCOPE] }, profile: asToken(profile), accounts };
  } catch (err) {
    throw platformError(err, "TikTok", { field: "auth_code" });
  }
}

// ---- LinkedIn (app do cliente) --------------------------------------------------------------

const LINKEDIN_TOKEN_DAYS = 60;

async function checkLinkedin(raw: string): Promise<TokenCheck> {
  const token = cleanToken(raw);
  if (!/^[A-Za-z0-9_.\-~+/=]{40,2048}$/.test(token)) throw fieldError("Esse não parece um token do LinkedIn. Copie de novo, inteiro (passo 2).");
  const linkedin = linkedinProvider();
  try {
    const accounts = await linkedin.listAccounts(token);
    if (!accounts.length) throw fieldError("O token funciona, mas não enxerga nenhuma conta de anúncio. Gere de novo com a pessoa que acessa as contas (passo 2).");
    // o token do gerador do LinkedIn pode vir sem openid: sem o perfil, a conexão se identifica pela primeira conta
    const profile = await linkedin.fetchProfile(token).catch(() => ({ id: `ads-${accounts[0].external_id}`, name: "LinkedIn" }));
    return {
      tokens: { accessToken: token, expiresAt: new Date(Date.now() + LINKEDIN_TOKEN_DAYS * 86_400_000).toISOString(), scopes: ["r_ads", "r_ads_reporting", TOKEN_SCOPE] },
      profile: asToken(profile),
      accounts,
    };
  } catch (err) {
    throw platformError(err, "LinkedIn", { forbidden: "O LinkedIn recusou: o token precisa de r_ads e r_ads_reporting, e o app precisa do Advertising API aprovado (passos 1 e 2)." });
  }
}

// ---- HubSpot (app privado) ------------------------------------------------------------------

const HUBSPOT = "https://api.hubapi.com";

async function checkHubspot(raw: string): Promise<TokenCheck> {
  const token = cleanToken(raw);
  if (!/^pat-[A-Za-z0-9-]{20,200}$/.test(token)) throw fieldError("O token do app privado do HubSpot começa com pat-. Copie de novo na aba Autenticação (passo 3).");
  try {
    const info = await fetchJson<{ portalId: number; uiDomain?: string; companyCurrency?: string; timeZone?: string }>(`${HUBSPOT}/account-info/v3/details`, {
      headers: bearer(token),
      label: "HubSpot: conta (token)",
    });
    // confere o escopo de negócios, que a sincronização lê
    await fetchJson(`${HUBSPOT}/crm/v3/objects/deals?limit=1`, { headers: bearer(token), label: "HubSpot: negócios (token)" });
    return {
      tokens: { accessToken: token, scopes: ["crm.objects.contacts.read", "crm.objects.deals.read", "crm.schemas.deals.read", TOKEN_SCOPE] },
      profile: asToken({ id: String(info.portalId), name: info.uiDomain || `Portal ${info.portalId}` }),
      accounts: [account("hubspot", info.portalId, info.uiDomain, { currency: info.companyCurrency, timezone: info.timeZone, metadata: { hub_domain: info.uiDomain ?? null } })],
    };
  } catch (err) {
    throw platformError(err, "HubSpot", { forbidden: "O HubSpot recusou: faltam escopos no app privado. Marque os três do passo 2 e copie o token de novo." });
  }
}

// ---- Pipedrive (token pessoal) --------------------------------------------------------------

async function checkPipedrive(raw: string): Promise<TokenCheck> {
  const token = cleanToken(raw);
  if (!/^[A-Za-z0-9]{20,100}$/.test(token)) throw fieldError("Esse não parece o token de API do Pipedrive. Copie de novo na página da API (passo 1).");
  const packed = `${PIPEDRIVE_API_TOKEN}${token}`;
  const pipedrive = pipedriveProvider();
  try {
    const [profile, accounts] = await Promise.all([pipedrive.fetchProfile(packed), pipedrive.listAccounts(packed)]);
    return { tokens: { accessToken: packed, scopes: [TOKEN_SCOPE] }, profile: asToken(profile), accounts };
  } catch (err) {
    throw platformError(err, "Pipedrive");
  }
}

// ---- Kommo (integração privada) -------------------------------------------------------------

async function checkKommo(fields: Record<string, string>): Promise<TokenCheck> {
  const typed = (fields.domain ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  required(typed, "domain", "Cole o endereço da conta, como suaempresa.kommo.com.");
  let domain: string;
  try {
    domain = kommoDomain(typed.includes(".") ? typed : `${typed}.kommo.com`);
  } catch {
    throw fieldError("O endereço precisa ser o da sua conta do Kommo, como suaempresa.kommo.com.", "domain");
  }
  const token = cleanToken(fields.token ?? "");
  if (token.split(".").length !== 3 || token.length < 100) throw fieldError("Esse não parece o token de longa duração do Kommo. Copie de novo, inteiro (passo 2).");
  const packed = `${domain}|${token}`;
  const kommo = kommoProvider();
  try {
    const [profile, accounts] = await Promise.all([kommo.fetchProfile(packed), kommo.listAccounts(packed)]);
    return { tokens: { accessToken: packed, expiresAt: jwtExpiry(token), scopes: ["crm", TOKEN_SCOPE] }, profile: asToken(profile), accounts };
  } catch (err) {
    throw platformError(err, "Kommo");
  }
}

// ---- Salesforce ------------------------------------------------------------------------------

async function checkSalesforce(fields: Record<string, string>): Promise<TokenCheck> {
  const typed = (fields.domain ?? "").trim();
  required(typed, "domain", "Cole o endereço da organização (Instance Url), como https://suaempresa.my.salesforce.com.");
  let instance: string;
  try {
    instance = salesforceInstance(typed);
  } catch {
    throw fieldError("O endereço precisa ser o da sua organização no Salesforce, como https://suaempresa.my.salesforce.com.", "domain");
  }
  const token = cleanToken(fields.token ?? "");
  if (token.length < 40 || !token.includes("!")) throw fieldError("Esse não parece o Access Token do Salesforce (começa com 00D e tem um ! no meio). Copie de novo, inteiro (passo 2).");
  const packed = `${instance}|${token}`;
  const sf = salesforceProvider();
  try {
    const [profile, accounts] = await Promise.all([sf.fetchProfile(packed), sf.listAccounts(packed)]);
    return { tokens: { accessToken: packed, scopes: ["api", TOKEN_SCOPE] }, profile: asToken(profile), accounts };
  } catch (err) {
    if (err instanceof ProviderError && err.status === 401) throw fieldError("O Salesforce recusou o token: ele venceu ou a sessão foi encerrada. Rode sf org display de novo e cole o token novo.");
    throw platformError(err, "Salesforce");
  }
}

// ---- Hotmart (credenciais de API) ------------------------------------------------------------

async function checkHotmart(fields: Record<string, string>): Promise<TokenCheck> {
  const clientId = cleanToken(fields.client_id ?? "");
  required(clientId, "client_id", "Cole o Client ID das credenciais da Hotmart (passo 3).");
  const clientSecret = cleanToken(fields.client_secret ?? "");
  required(clientSecret, "client_secret", "Cole o Client Secret das credenciais da Hotmart (passo 3).");
  try {
    const tokens = await exchangeHotmartCredentials(clientId, clientSecret);
    const { currency } = await verifyHotmartSalesAccess(tokens.accessToken);
    const shortId = clientId.slice(0, 16);
    return {
      tokens,
      profile: asToken({ id: clientId.slice(0, 64), name: `Hotmart (${shortId})` }),
      accounts: [account("hotmart", clientId.slice(0, 64), `Hotmart · ${shortId}`, { currency, metadata: { client_id_prefix: shortId } })],
    };
  } catch (err) {
    throw platformError(err, "Hotmart", {
      field: "client_secret",
      forbidden: "A Hotmart recusou: confira se a credencial tem permissão de leitura na API de Vendas.",
    });
  }
}

// ---- Kiwify (API pública) --------------------------------------------------------------------

async function checkKiwify(fields: Record<string, string>): Promise<TokenCheck> {
  const accountId = cleanToken(fields.account_id ?? "");
  required(accountId, "account_id", "Cole o Account ID exibido em Apps > API na Kiwify (passo 2).");
  const clientId = cleanToken(fields.client_id ?? "");
  required(clientId, "client_id", "Cole o Client ID gerado na Kiwify (passo 2).");
  const clientSecret = cleanToken(fields.client_secret ?? "");
  required(clientSecret, "client_secret", "Cole o Client Secret gerado na Kiwify (passo 2).");
  try {
    const tokens = await exchangeKiwifyCredentials({ accountId, clientId, clientSecret });
    await verifyKiwifySalesAccess(tokens.accessToken);
    const shortId = accountId.slice(0, 16);
    return {
      tokens,
      profile: asToken({ id: accountId.slice(0, 64), name: `Kiwify (${shortId})` }),
      accounts: [account("kiwify", accountId.slice(0, 64), `Kiwify · ${shortId}`, { metadata: { account_id: accountId } })],
    };
  } catch (err) {
    throw platformError(err, "Kiwify", {
      field: "client_secret",
      forbidden: "A Kiwify recusou: confira se o Account ID está certo e se a chave tem permissão de leitura de vendas.",
    });
  }
}

// ---- WooCommerce (REST API v3) ---------------------------------------------------------------

async function checkWooCommerce(fields: Record<string, string>): Promise<TokenCheck> {
  const rawUrl = (fields.store_url ?? "").trim();
  required(rawUrl, "store_url", "Informe a URL HTTPS da loja, como https://sualoja.com.br.");
  let storeUrl: string;
  try {
    storeUrl = normalizeWooCommerceUrl(rawUrl);
  } catch (err) {
    throw fieldError(err instanceof Error ? err.message : "URL da loja WooCommerce inválida.", "store_url");
  }
  const consumerKey = cleanToken(fields.consumer_key ?? "");
  required(consumerKey, "consumer_key", "Cole a Consumer Key (começa com ck_).");
  const consumerSecret = cleanToken(fields.consumer_secret ?? "");
  required(consumerSecret, "consumer_secret", "Cole a Consumer Secret (começa com cs_).");
  const packed = packWooCommerceAccess(storeUrl, consumerKey, consumerSecret);
  try {
    const { host } = await verifyWooCommerceAccess(packed);
    return {
      tokens: { accessToken: packed, scopes: ["read", TOKEN_SCOPE] },
      profile: asToken({ id: host, name: `WooCommerce (${host})` }),
      accounts: [account("woocommerce", host, `WooCommerce · ${host}`, { metadata: { store_url: storeUrl } })],
    };
  } catch (err) {
    throw platformError(err, "WooCommerce", {
      field: "consumer_secret",
      forbidden: "O WooCommerce recusou: confira se a chave tem permissão de Leitura e se a REST API está ativa.",
    });
  }
}

// ---- Shopify (Admin API) ---------------------------------------------------------------------

async function checkShopify(fields: Record<string, string>): Promise<TokenCheck> {
  const rawDomain = (fields.domain ?? "").trim();
  required(rawDomain, "domain", "Informe o domínio da loja, como minhaloja.myshopify.com.");
  let domain: string;
  try {
    domain = normalizeShopifyDomain(rawDomain);
  } catch (err) {
    throw fieldError(err instanceof Error ? err.message : "Domínio Shopify inválido.", "domain");
  }
  const token = cleanToken(fields.token ?? "");
  required(token, "token", "Cole o Admin API Access Token (começa com shpat_).");
  const packed = packShopifyAccess(domain, token);
  try {
    const shop = await verifyShopifyAccess(packed);
    return {
      tokens: { accessToken: packed, scopes: ["read_orders", TOKEN_SCOPE] },
      profile: asToken({ id: shop.id, name: shop.name }),
      accounts: [
        account("shopify", shop.domain, `Shopify · ${shop.name}`, {
          currency: shop.currency,
          timezone: shop.timezone,
          metadata: { shop_id: shop.id, myshopify_domain: shop.domain },
        }),
      ],
    };
  } catch (err) {
    throw platformError(err, "Shopify", {
      forbidden: "O Shopify recusou: marque a permissão read_orders na Admin API e reinstale o app.",
    });
  }
}

// ---- Nuvemshop (API v1) ----------------------------------------------------------------------

async function checkNuvemshop(fields: Record<string, string>): Promise<TokenCheck> {
  const rawStoreId = (fields.store_id ?? "").trim();
  required(rawStoreId, "store_id", "Informe o Store ID numérico da loja Nuvemshop.");
  let storeId: string;
  try {
    storeId = normalizeNuvemshopStoreId(rawStoreId);
  } catch (err) {
    throw fieldError(err instanceof Error ? err.message : "Store ID inválido.", "store_id");
  }
  const token = cleanToken(fields.token ?? "");
  required(token, "token", "Cole o Access Token da loja Nuvemshop.");
  const packed = packNuvemshopAccess(storeId, token);
  try {
    const store = await verifyNuvemshopAccess(packed);
    return {
      tokens: { accessToken: packed, scopes: ["read_orders", TOKEN_SCOPE] },
      profile: asToken({ id: store.storeId, name: store.name }),
      accounts: [account("nuvemshop", store.storeId, `Nuvemshop · ${store.name}`, { currency: store.currency, metadata: { store_id: store.storeId } })],
    };
  } catch (err) {
    throw platformError(err, "Nuvemshop", {
      forbidden: "A Nuvemshop recusou: confira se o Store ID está correto e se o token tem permissão read_orders.",
    });
  }
}

// ---- Eduzz (MyEduzz API v1) ------------------------------------------------------------------

async function checkEduzz(fields: Record<string, string>): Promise<TokenCheck> {
  const token = cleanToken(fields.token ?? "");
  if (token.length < 20) throw fieldError("Cole o Personal Token / Access Token completo gerado no Console Eduzz.");
  try {
    const { currency } = await verifyEduzzSalesAccess(token);
    const idSuffix = token.slice(-8);
    return {
      tokens: { accessToken: token, scopes: ["myeduzz_sales_read", TOKEN_SCOPE] },
      profile: asToken({ id: `eduzz-${idSuffix}`, name: "Eduzz (MyEduzz)" }),
      accounts: [account("eduzz", `eduzz-${idSuffix}`, "Eduzz · Vendas", { currency })],
    };
  } catch (err) {
    throw platformError(err, "Eduzz", {
      forbidden: "A Eduzz recusou: confira se o token possui o escopo myeduzz_sales_read.",
    });
  }
}

// ---- ActiveCampaign (API v3) ----------------------------------------------------------------

async function checkActiveCampaign(fields: Record<string, string>): Promise<TokenCheck> {
  const rawUrl = required((fields.api_url ?? "").trim(), "api_url", "Informe a URL da API do ActiveCampaign (ex.: https://suaconta.api-us1.com).");
  let apiUrl: string;
  try {
    apiUrl = normalizeActiveCampaignUrl(rawUrl);
  } catch (err) {
    throw fieldError(err instanceof Error ? err.message : "URL da API do ActiveCampaign inválida.", "api_url");
  }
  const apiKey = cleanToken(fields.api_key ?? "");
  required(apiKey, "api_key", "Cole a Chave da API (Key) copiada em Configurações > Desenvolvedor.");
  const packed = packActiveCampaignAccess(apiUrl, apiKey);
  try {
    const { host } = await verifyActiveCampaignAccess(packed);
    return {
      tokens: { accessToken: packed, scopes: ["api.read", TOKEN_SCOPE] },
      profile: asToken({ id: host, name: `ActiveCampaign (${host})` }),
      accounts: [account("activecampaign", host, `ActiveCampaign · ${host}`, { metadata: { api_host: host } })],
    };
  } catch (err) {
    throw platformError(err, "ActiveCampaign", {
      forbidden: "O ActiveCampaign recusou: confira se a URL da API e a Chave (Key) foram copiadas completas em Configurações > Desenvolvedor.",
      field: "api_key",
    });
  }
}

// ---- Mailchimp (Marketing API 3.0) ----------------------------------------------------------

async function checkMailchimp(fields: Record<string, string>): Promise<TokenCheck> {
  const rawKey = cleanToken(fields.api_key ?? "");
  required(rawKey, "api_key", "Cole a API Key do Mailchimp (ela termina com o servidor, ex.: -us21).");
  try {
    parseMailchimpApiKey(rawKey);
  } catch (err) {
    throw fieldError(err instanceof Error ? err.message : "API Key do Mailchimp inválida.", "api_key");
  }
  try {
    const info = await verifyMailchimpAccess(rawKey);
    return {
      tokens: { accessToken: rawKey, scopes: ["api.read", TOKEN_SCOPE] },
      profile: asToken({ id: info.accountId, name: info.accountName }),
      accounts: [
        account("mailchimp", info.accountId, `Mailchimp · ${info.accountName}`, {
          metadata: { dc: info.dc, total_subscribers: info.totalSubscribers },
        }),
      ],
    };
  } catch (err) {
    throw platformError(err, "Mailchimp", {
      forbidden: "O Mailchimp recusou a chave: confira se a API Key está ativa em Extras > API keys.",
      field: "api_key",
    });
  }
}

// ---- Klaviyo (API 2024-10-15) ---------------------------------------------------------------

async function checkKlaviyo(fields: Record<string, string>): Promise<TokenCheck> {
  const rawKey = cleanToken(fields.api_key ?? "");
  required(rawKey, "api_key", "Cole a Private API Key do Klaviyo (começa com pk_).");
  try {
    validateKlaviyoApiKey(rawKey);
  } catch (err) {
    throw fieldError(err instanceof Error ? err.message : "Private API Key do Klaviyo inválida.", "api_key");
  }
  try {
    const { accountId, orgName } = await verifyKlaviyoAccess(rawKey);
    return {
      tokens: { accessToken: rawKey, scopes: ["read_only", TOKEN_SCOPE] },
      profile: asToken({ id: accountId, name: orgName }),
      accounts: [account("klaviyo", accountId, `Klaviyo · ${orgName}`, { metadata: { org_name: orgName } })],
    };
  } catch (err) {
    throw platformError(err, "Klaviyo", {
      forbidden: "O Klaviyo recusou a chave: confira se a Private API Key (pk_...) está ativa e com permissão Read-Only.",
      field: "api_key",
    });
  }
}

// ---- Mercado Ads (Product Ads v2) -----------------------------------------------------------

async function checkMercado(fields: Record<string, string>): Promise<TokenCheck> {
  const token = cleanToken(fields.token ?? "");
  required(token, "token", "Cole o Access Token do Mercado Livre (ex.: APP_USR-...).");
  const userIdOverride = (fields.user_id ?? "").trim() || undefined;
  try {
    const provider = mercadoProvider();
    const [profile, accounts] = await Promise.all([
      provider.fetchProfile(token),
      discoverMercadoAccounts(token, userIdOverride),
    ]);
    return {
      tokens: { accessToken: token, scopes: ["read", TOKEN_SCOPE] },
      profile: asToken(profile),
      accounts,
    };
  } catch (err) {
    throw platformError(err, "Mercado Ads", {
      forbidden: "O Mercado Livre recusou o token: confira se o Access Token não expirou e possui permissão de leitura em Product Ads.",
      field: "token",
    });
  }
}

// ---- RD Station Marketing (Analytics API) ---------------------------------------------------

async function checkRdStationMarketing(fields: Record<string, string>): Promise<TokenCheck> {
  const token = cleanToken(fields.token ?? "");
  required(token, "token", "Cole o Access Token do RD Station Marketing.");
  try {
    const info = await verifyRdStationMarketingAccess(token);
    return {
      tokens: { accessToken: token, scopes: ["marketing.analytics", TOKEN_SCOPE] },
      profile: asToken({ id: info.accountId, name: info.accountName, email: info.email }),
      accounts: [account("rd_station_marketing", info.accountId, `RD Station Marketing · ${info.accountName}`)],
    };
  } catch (err) {
    throw platformError(err, "RD Station Marketing", {
      forbidden: "O RD Station Marketing recusou o token: confira se ele está válido e com permissão de leitura em Analytics.",
      field: "token",
    });
  }
}
