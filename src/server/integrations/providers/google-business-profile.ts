import "server-only";

// Google Meu Negócio (Google Business Profile): OAuth 2.0 com PKCE reutilizando
// o cliente Google do VYZ (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET).
// Escopo: https://www.googleapis.com/auth/business.manage
// Callback: <site>/api/integrations/google_business_profile/callback
// Descoberta:
//   1) GET https://mybusinessaccountmanagement.googleapis.com/v1/accounts
//   2) GET https://mybusinessbusinessinformation.googleapis.com/v1/{account}/locations?readMask=name,title,storefrontAddress,websiteUri
// Docs: developers.google.com/my-business/reference/accountmanagement/rest
//       developers.google.com/my-business/reference/businessinformation/rest

import { fetchJson, form } from "./http";
import { account, bearer, clientCredentials, toTokens, type TokenResponse } from "./oauth2";
import { ProviderError, type DiscoveredAccount, type OAuthProvider } from "./types";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";
const ACCOUNT_MGMT_API = "https://mybusinessaccountmanagement.googleapis.com/v1";
const BUSINESS_INFO_API = "https://mybusinessbusinessinformation.googleapis.com/v1";
export const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";
const SCOPES = ["openid", "email", "profile", GBP_SCOPE];
const MAX_PAGES = 10;

const creds = () => clientCredentials("google_business_profile", "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET");

export type GbpAccount = {
  name?: string;
  accountName?: string;
  type?: string;
};

export type GbpLocation = {
  name?: string;
  title?: string;
  websiteUri?: string;
  storefrontAddress?: {
    locality?: string;
    administrativeArea?: string;
    regionCode?: string;
  };
};

/** Normaliza o identificador de local do Google Business Profile para "locations/{id}". */
export function normalizeGbpLocationId(raw: string): string {
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, "");
  const match = trimmed.match(/(?:^|\/)locations\/([^/]+)$/);
  if (match) return `locations/${match[1]}`;
  return `locations/${trimmed}`;
}

/** Nome amigável do local para exibir no seletor de contas. */
export function formatGbpLocationName(loc: GbpLocation, fallbackAccountName?: string): string {
  const base = loc.title?.trim() || fallbackAccountName?.trim() || "Perfil no Google Meu Negócio";
  const city = loc.storefrontAddress?.locality?.trim();
  if (city && !base.toLowerCase().includes(city.toLowerCase())) {
    return `${base} · ${city}`;
  }
  return base;
}

async function listGbpAccounts(accessToken: string): Promise<GbpAccount[]> {
  const accounts: GbpAccount[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const qs = new URLSearchParams({ pageSize: "20" });
    if (pageToken) qs.set("pageToken", pageToken);
    const res = await fetchJson<{ accounts?: GbpAccount[]; nextPageToken?: string }>(
      `${ACCOUNT_MGMT_API}/accounts?${qs.toString()}`,
      { headers: bearer(accessToken), label: "Google Meu Negócio: contas" },
    );
    accounts.push(...(res.accounts ?? []));
    if (!res.nextPageToken) break;
    pageToken = res.nextPageToken;
  }
  return accounts;
}

async function listGbpLocations(accessToken: string, accountResource: string): Promise<GbpLocation[]> {
  const locations: GbpLocation[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const qs = new URLSearchParams({
      readMask: "name,title,storefrontAddress,websiteUri",
      pageSize: "100",
    });
    if (pageToken) qs.set("pageToken", pageToken);
    const res = await fetchJson<{ locations?: GbpLocation[]; nextPageToken?: string }>(
      `${BUSINESS_INFO_API}/${accountResource}/locations?${qs.toString()}`,
      { headers: bearer(accessToken), label: "Google Meu Negócio: locais" },
    );
    locations.push(...(res.locations ?? []));
    if (!res.nextPageToken) break;
    pageToken = res.nextPageToken;
  }
  return locations;
}

export function googleBusinessProfileProvider(): OAuthProvider {
  return {
    id: "google_business_profile",
    isMock: false,
    usesPkce: true,
    authorizeUrl({ state, codeChallenge, redirectUri }) {
      const { clientId } = creds();
      if (!codeChallenge) throw new ProviderError("indisponivel", "Google Meu Negócio: PKCE ausente");
      const url = new URL(AUTH_URL);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: SCOPES.join(" "),
        access_type: "offline",
        prompt: "consent",
        include_granted_scopes: "true",
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      }).toString();
      return url.toString();
    },
    async exchangeCode({ code, codeVerifier, redirectUri }) {
      const { clientId, clientSecret } = creds();
      const res = await fetchJson<TokenResponse>(TOKEN_URL, {
        ...form({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: codeVerifier ?? "",
        }),
        label: "Google Meu Negócio: troca do código",
      });
      return toTokens(res, SCOPES);
    },
    async fetchProfile(accessToken) {
      const me = await fetchJson<{ sub: string; name?: string; email?: string }>(USERINFO_URL, {
        headers: bearer(accessToken),
        label: "Google Meu Negócio: perfil",
      });
      return { id: me.sub, name: me.name?.trim() || me.email || "Conta do Google", email: me.email };
    },
    async listAccounts(accessToken) {
      const gbpAccounts = await listGbpAccounts(accessToken);
      const discovered: DiscoveredAccount[] = [];
      for (const acc of gbpAccounts) {
        if (!acc.name) continue;
        try {
          const locs = await listGbpLocations(accessToken, acc.name);
          for (const loc of locs) {
            if (!loc.name) continue;
            const externalId = normalizeGbpLocationId(loc.name);
            discovered.push(
              account("google_business_profile", externalId, formatGbpLocationName(loc, acc.accountName), {
                metadata: {
                  account_name: acc.name,
                  account_title: acc.accountName ?? null,
                  website_uri: loc.websiteUri ?? null,
                  locality: loc.storefrontAddress?.locality ?? null,
                },
              }),
            );
          }
        } catch (err) {
          if (err instanceof ProviderError && err.code === "provedor_indisponivel") throw err;
          // Conta sem permissão ou sem locais continua para as próximas contas.
        }
      }
      return discovered;
    },
    async refresh(refreshToken) {
      const { clientId, clientSecret } = creds();
      const res = await fetchJson<TokenResponse>(TOKEN_URL, {
        ...form({
          refresh_token: refreshToken,
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: "refresh_token",
        }),
        label: "Google Meu Negócio: renovação do token",
      });
      return toTokens(res);
    },
  };
}
