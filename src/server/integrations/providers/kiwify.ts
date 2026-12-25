import "server-only";

// Kiwify: conexão didática via credenciais da API pública (Account ID, Client ID e Client Secret).
// Guarda "<accountId>|<bearerToken>" como accessToken (pois toda chamada exige o header
// x-kiwify-account-id) e "<accountId>|<clientId>|<clientSecret>" como refreshToken no Vault
// para renovação automática do Bearer token.
// Docs: docs.kiwify.com.br/api-reference/authentication

import { TOKEN_SCOPE } from "@/features/integrations/token-connect";
import { fetchJson, form } from "./http";
import { account, bearer, toTokens, type TokenResponse } from "./oauth2";
import { ProviderError, type OAuthProvider, type OAuthTokens } from "./types";

export const KIWIFY_TOKEN_URL = "https://public-api.kiwify.com/v1/oauth/token";
export const KIWIFY_API_BASE = "https://public-api.kiwify.com/v1";

export function packKiwifyAccess(accountId: string, token: string): string {
  return `${accountId}|${token}`;
}

export function kiwifyAuth(packed: string): { accountId: string; token: string } {
  const i = packed.indexOf("|");
  if (i <= 0 || i === packed.length - 1) {
    throw new ProviderError("troca_falhou", "Kiwify: token sem Account ID");
  }
  return { accountId: packed.slice(0, i), token: packed.slice(i + 1) };
}

export function packKiwifyRefresh(accountId: string, clientId: string, clientSecret: string): string {
  return `${accountId}|${clientId}|${clientSecret}`;
}

export function unpackKiwifyRefresh(packed: string): { accountId: string; clientId: string; clientSecret: string } {
  const parts = packed.split("|");
  if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new ProviderError("troca_falhou", "Kiwify: credenciais de renovação inválidas");
  }
  return { accountId: parts[0], clientId: parts[1], clientSecret: parts.slice(2).join("|") };
}

export async function exchangeKiwifyCredentials(input: {
  accountId: string;
  clientId: string;
  clientSecret: string;
}): Promise<OAuthTokens> {
  const res = await fetchJson<TokenResponse>(KIWIFY_TOKEN_URL, {
    ...form({
      client_id: input.clientId,
      client_secret: input.clientSecret,
    }),
    label: "Kiwify: gerar token de acesso",
    rejectCode: "provedor_recusou",
  });
  const tokens = toTokens(res, ["sales.read", TOKEN_SCOPE]);
  return {
    accessToken: packKiwifyAccess(input.accountId, tokens.accessToken),
    refreshToken: packKiwifyRefresh(input.accountId, input.clientId, input.clientSecret),
    expiresAt: tokens.expiresAt,
    scopes: [...new Set([...tokens.scopes, "sales.read", TOKEN_SCOPE])],
  };
}

export async function verifyKiwifySalesAccess(packedAccess: string): Promise<void> {
  const { accountId, token } = kiwifyAuth(packedAccess);
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const url = new URL(`${KIWIFY_API_BASE}/sales`);
  url.searchParams.set("start_date", weekAgo.toISOString().slice(0, 10));
  url.searchParams.set("end_date", now.toISOString().slice(0, 10));
  url.searchParams.set("page_size", "1");
  url.searchParams.set("page_number", "1");
  await fetchJson(url, {
    headers: bearer(token, { "x-kiwify-account-id": accountId }),
    label: "Kiwify: validar acesso de vendas",
    rejectCode: "provedor_recusou",
  });
}

export function kiwifyProvider(): OAuthProvider {
  return {
    id: "kiwify",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "Kiwify: conecte usando Account ID, Client ID e Client Secret da API");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "Kiwify: conecte usando Account ID, Client ID e Client Secret da API");
    },
    async fetchProfile(packedAccess) {
      const { accountId } = kiwifyAuth(packedAccess);
      await verifyKiwifySalesAccess(packedAccess);
      return { id: accountId, name: `Kiwify (${accountId.slice(0, 12)})` };
    },
    async listAccounts(packedAccess) {
      const { accountId } = kiwifyAuth(packedAccess);
      await verifyKiwifySalesAccess(packedAccess);
      return [account("kiwify", accountId, `Kiwify · ${accountId.slice(0, 16)}`, { metadata: { account_id: accountId } })];
    },
    async refresh(refreshToken) {
      return exchangeKiwifyCredentials(unpackKiwifyRefresh(refreshToken));
    },
  };
}
