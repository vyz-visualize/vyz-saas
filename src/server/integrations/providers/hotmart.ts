import "server-only";

// Hotmart: conexão didática via credenciais da API (Client ID + Client Secret).
// Gera Bearer token via OAuth2 client_credentials e guarda client_id|client_secret
// como refresh_token no Vault para renovação automática antes de expirar.
// Docs: developers.hotmart.com/docs/pt-BR/start/app-auth/

import { TOKEN_SCOPE } from "@/features/integrations/token-connect";
import { fetchJson } from "./http";
import { account, bearer, toTokens, type TokenResponse } from "./oauth2";
import { ProviderError, type OAuthProvider, type OAuthTokens } from "./types";

export const HOTMART_TOKEN_URL = "https://api-sec-vlc.hotmart.com/security/oauth/token";
export const HOTMART_PAYMENTS_API = "https://developers.hotmart.com/payments/api/v1";

export function hotmartBasicHeader(clientId: string, clientSecret: string): string {
  const encoded = Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString("base64");
  return `Basic ${encoded}`;
}

export function packHotmartCredentials(clientId: string, clientSecret: string): string {
  return `${clientId}|${clientSecret}`;
}

export function unpackHotmartCredentials(packed: string): { clientId: string; clientSecret: string } {
  const i = packed.indexOf("|");
  if (i <= 0 || i === packed.length - 1) {
    throw new ProviderError("troca_falhou", "Hotmart: credenciais inválidas");
  }
  return { clientId: packed.slice(0, i), clientSecret: packed.slice(i + 1) };
}

export async function exchangeHotmartCredentials(clientId: string, clientSecret: string): Promise<OAuthTokens> {
  const url = new URL(HOTMART_TOKEN_URL);
  url.searchParams.set("grant_type", "client_credentials");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("client_secret", clientSecret);
  const res = await fetchJson<TokenResponse>(url, {
    method: "POST",
    headers: {
      Authorization: hotmartBasicHeader(clientId, clientSecret),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    label: "Hotmart: gerar token de acesso",
    rejectCode: "provedor_recusou",
  });
  const tokens = toTokens(res, ["sales.read", TOKEN_SCOPE]);
  return {
    ...tokens,
    refreshToken: packHotmartCredentials(clientId, clientSecret),
    scopes: [...new Set([...tokens.scopes, "sales.read", TOKEN_SCOPE])],
  };
}

type HotmartSummaryResponse = {
  items?: { total_items?: number; total_results?: { value?: number; currency_code?: string } }[];
};

export async function verifyHotmartSalesAccess(accessToken: string): Promise<{ currency: string }> {
  const now = Date.now();
  const weekAgo = now - 7 * 86_400_000;
  const url = new URL(`${HOTMART_PAYMENTS_API}/sales/summary`);
  url.searchParams.set("start_date", String(weekAgo));
  url.searchParams.set("end_date", String(now));
  const res = await fetchJson<HotmartSummaryResponse>(url, {
    headers: bearer(accessToken),
    label: "Hotmart: validar acesso de vendas",
    rejectCode: "provedor_recusou",
  });
  const currency = res.items?.[0]?.total_results?.currency_code ?? "BRL";
  return { currency };
}

export function hotmartProvider(): OAuthProvider {
  return {
    id: "hotmart",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "Hotmart: conecte usando Client ID e Client Secret da API");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "Hotmart: conecte usando Client ID e Client Secret da API");
    },
    async fetchProfile(accessToken) {
      await verifyHotmartSalesAccess(accessToken);
      return { id: "hotmart-api", name: "Hotmart (API)" };
    },
    async listAccounts(accessToken) {
      const { currency } = await verifyHotmartSalesAccess(accessToken);
      return [account("hotmart", "hotmart-main", "Hotmart · Vendas", { currency })];
    },
    async refresh(refreshToken) {
      const { clientId, clientSecret } = unpackHotmartCredentials(refreshToken);
      return exchangeHotmartCredentials(clientId, clientSecret);
    },
  };
}
