import "server-only";

// RD Station Marketing: OAuth 2.0 (reutilizando RDSTATION_CLIENT_ID / RDSTATION_CLIENT_SECRET)
// e também suporte a conexão por Access Token (sem quebrar o conector RD Station CRM v2).
// Endpoints oficiais RD Station Marketing:
//   autorização: https://api.rd.services/auth/dialog
//   token/refresh: POST https://api.rd.services/auth/token (JSON)
//   conta: GET https://api.rd.services/marketing/account_info
//   analytics: GET https://api.rd.services/platform/analytics/emails | conversions | funnel
// Docs: developers.rdstation.com/reference/autenticacao

import { fetchJson } from "./http";
import { account, bearer, clientCredentials, toTokens, type TokenResponse } from "./oauth2";
import type { OAuthProvider } from "./types";

const AUTH_URL = "https://api.rd.services/auth/dialog";
const TOKEN_URL = "https://api.rd.services/auth/token";
export const RD_MARKETING_API = "https://api.rd.services";

const creds = () => clientCredentials("rd_station_marketing", "RDSTATION_CLIENT_ID", "RDSTATION_CLIENT_SECRET");

type RdAccountInfo = {
  name?: string;
  id?: string | number;
  uuid?: string;
};

type RdJwtClaims = {
  sub?: string;
  account_id?: string | number;
  email?: string;
  name?: string;
};

function decodeJwtClaims(token: string): RdJwtClaims {
  const part = token.split(".")[1];
  if (!part) return {};
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as RdJwtClaims;
  } catch {
    return {};
  }
}

/** Valida o Access Token do RD Station Marketing e retorna nome/identificador da conta. */
export async function verifyRdStationMarketingAccess(accessToken: string): Promise<{ accountId: string; accountName: string; email?: string }> {
  const claims = decodeJwtClaims(accessToken);
  try {
    const info = await fetchJson<RdAccountInfo>(`${RD_MARKETING_API}/marketing/account_info`, {
      headers: bearer(accessToken),
      label: "RD Station Marketing: informações da conta",
    });
    const accountName = info.name?.trim() || claims.name?.trim() || "RD Station Marketing";
    const accountId = String(info.uuid ?? info.id ?? claims.account_id ?? claims.sub ?? `rdmkt-${accessToken.slice(-8)}`);
    return { accountId, accountName, email: claims.email };
  } catch {
    // Fallback: valida direto no endpoint de analytics de e-mails (últimos 7 dias).
    const today = new Date();
    const to = today.toISOString().slice(0, 10);
    const from = new Date(today.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
    await fetchJson<{ emails?: unknown[] }>(
      `${RD_MARKETING_API}/platform/analytics/emails?start_date=${from}&end_date=${to}`,
      { headers: bearer(accessToken), label: "RD Station Marketing: validação de analytics" },
    );
    const accountId = String(claims.account_id ?? claims.sub ?? `rdmkt-${accessToken.slice(-8)}`);
    const accountName = claims.name?.trim() || "RD Station Marketing";
    return { accountId, accountName, email: claims.email };
  }
}

export function rdStationMarketingProvider(): OAuthProvider {
  return {
    id: "rd_station_marketing",
    isMock: false,
    usesPkce: false,
    authorizeUrl({ state, redirectUri }) {
      const { clientId } = creds();
      const url = new URL(AUTH_URL);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_url: redirectUri,
        state,
      }).toString();
      return url.toString();
    },
    async exchangeCode({ code }) {
      const { clientId, clientSecret } = creds();
      const res = await fetchJson<TokenResponse>(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
        }),
        label: "RD Station Marketing: troca do código",
      });
      return toTokens(res, ["marketing.analytics"]);
    },
    async fetchProfile(accessToken) {
      const info = await verifyRdStationMarketingAccess(accessToken);
      return {
        id: info.accountId,
        name: info.accountName,
        email: info.email,
      };
    },
    async listAccounts(accessToken) {
      const info = await verifyRdStationMarketingAccess(accessToken);
      return [account("rd_station_marketing", info.accountId, `RD Station Marketing · ${info.accountName}`)];
    },
    async refresh(refreshToken) {
      const { clientId, clientSecret } = creds();
      const res = await fetchJson<TokenResponse>(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
        }),
        label: "RD Station Marketing: renovação do token",
      });
      return toTokens(res);
    },
  };
}
