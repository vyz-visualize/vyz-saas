import "server-only";

// Google Search Console: login do Google só leitura (webmasters.readonly) com o mesmo cliente
// OAuth do Google Ads e GA4, listando sites verificados pela Search Console API v3.
// Docs: developers.google.com/webmaster-tools/v1/sites/list

import { fetchJson, fetchOk, form } from "./http";
import { account, bearer, clientCredentials, toTokens, type TokenResponse } from "./oauth2";
import { ProviderError, type DiscoveredAccount, type OAuthProvider } from "./types";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const SITES_URL = "https://searchconsole.googleapis.com/webmasters/v3/sites";

export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const SCOPES = ["openid", "email", "profile", GSC_SCOPE];

type SitesResponse = {
  siteEntry?: { siteUrl?: string; permissionLevel?: string }[];
};

const creds = () => clientCredentials("search_console", "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET");

export function formatSearchConsoleSiteName(siteUrl: string): string {
  const trimmed = siteUrl.trim();
  if (trimmed.startsWith("sc-domain:")) {
    return `${trimmed.slice("sc-domain:".length)} (Domínio)`;
  }
  return trimmed.replace(/^https?:\/\//, "").replace(/\/$/, "") || trimmed;
}

export function searchConsoleProvider(): OAuthProvider {
  return {
    id: "search_console",
    isMock: false,
    usesPkce: true,
    authorizeUrl({ state, codeChallenge, redirectUri }) {
      const { clientId } = creds();
      if (!codeChallenge) throw new ProviderError("indisponivel", "Search Console: PKCE ausente");
      const url = new URL(AUTH_URL);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: SCOPES.join(" "),
        access_type: "offline",
        prompt: "consent",
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      }).toString();
      return url.toString();
    },
    async exchangeCode({ code, codeVerifier, redirectUri }) {
      const { clientId, clientSecret } = creds();
      if (!codeVerifier) throw new ProviderError("troca_falhou", "Search Console: code_verifier ausente");
      const res = await fetchJson<TokenResponse>(TOKEN_URL, {
        ...form({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: codeVerifier,
        }),
        label: "Search Console: troca do código",
      });
      const tokens = toTokens(res);
      if (!tokens.scopes.includes(GSC_SCOPE)) {
        throw new ProviderError("permissoes_negadas", "Search Console: webmasters.readonly não concedido");
      }
      return tokens;
    },
    async fetchProfile(accessToken) {
      const me = await fetchJson<{ sub: string; name?: string; email?: string }>(USERINFO_URL, {
        headers: bearer(accessToken),
        label: "Search Console: perfil",
      });
      return { id: me.sub, name: me.name?.trim() || me.email || "Conta do Google", email: me.email };
    },
    async listAccounts(accessToken) {
      const res = await fetchJson<SitesResponse>(SITES_URL, {
        headers: bearer(accessToken),
        label: "Search Console: propriedades",
      });
      const out: DiscoveredAccount[] = [];
      for (const entry of res.siteEntry ?? []) {
        const siteUrl = entry.siteUrl?.trim();
        if (!siteUrl || entry.permissionLevel === "siteUnverifiedUser") continue;
        out.push(
          account("search_console", siteUrl, formatSearchConsoleSiteName(siteUrl), {
            metadata: {
              site_url: siteUrl,
              permission_level: entry.permissionLevel ?? null,
            },
          }),
        );
      }
      return out;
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
        label: "Search Console: renovar token",
      });
      return toTokens({ ...res, refresh_token: res.refresh_token ?? refreshToken });
    },
    async revoke({ accessToken, refreshToken }) {
      const token = refreshToken ?? accessToken;
      await fetchOk(REVOKE_URL, { ...form({ token }), label: "Search Console: revogar" });
    },
  };
}
