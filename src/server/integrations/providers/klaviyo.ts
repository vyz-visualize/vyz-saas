import "server-only";

// Klaviyo API (revision 2024-10-15): autenticação via Private API Key (pk_...) Read-Only.
// Paginação protegida por assertKlaviyoNextUrl para manter sempre o host oficial a.klaviyo.com.
// Docs: developers.klaviyo.com/en/reference/api_overview

import { fetchJson } from "./http";
import { account } from "./oauth2";
import { ProviderError, type OAuthProvider } from "./types";

export const KLAVIYO_API_BASE = "https://a.klaviyo.com/api";
export const KLAVIYO_API_REVISION = "2024-10-15";

/** Valida formato da Private API Key do Klaviyo (começa com pk_). */
export function validateKlaviyoApiKey(raw: string | null | undefined): string {
  const apiKey = (raw ?? "").trim();
  if (!apiKey || /\s/.test(apiKey) || !apiKey.startsWith("pk_") || apiKey.length < 20) {
    throw new ProviderError(
      "troca_falhou",
      "Klaviyo: informe uma Private API Key válida (começa com pk_)",
    );
  }
  return apiKey;
}

export function klaviyoHeaders(apiKey: string): Record<string, string> {
  const valid = validateKlaviyoApiKey(apiKey);
  return {
    Authorization: `Klaviyo-API-Key ${valid}`,
    revision: KLAVIYO_API_REVISION,
    Accept: "application/json",
  };
}

/** Garante que links.next da paginação continue estritamente em https://a.klaviyo.com/api/. */
export function assertKlaviyoNextUrl(nextUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(nextUrl);
  } catch {
    throw new ProviderError("troca_falhou", "Klaviyo: URL de paginação inválida");
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname.toLowerCase() !== "a.klaviyo.com" ||
    (parsed.port && parsed.port !== "443") ||
    parsed.username ||
    parsed.password ||
    !parsed.pathname.startsWith("/api/")
  ) {
    throw new ProviderError("troca_falhou", "Klaviyo: URL de paginação fora do host oficial bloqueada");
  }
  return parsed;
}

type KlaviyoAccountsResponse = {
  data?: {
    id?: string;
    attributes?: {
      contact_information?: {
        organization_name?: string;
      };
    };
  }[];
};

export async function verifyKlaviyoAccess(apiKey: string): Promise<{ accountId: string; orgName: string }> {
  const res = await fetchJson<KlaviyoAccountsResponse>(`${KLAVIYO_API_BASE}/accounts/`, {
    headers: klaviyoHeaders(apiKey),
    label: "Klaviyo: validar conta",
    rejectCode: "provedor_recusou",
  });
  const first = res.data?.[0];
  const accountId = (first?.id ?? "").trim() || `klaviyo-${apiKey.slice(-8)}`;
  const orgName =
    (first?.attributes?.contact_information?.organization_name ?? "").trim() || "Klaviyo";
  return { accountId, orgName };
}

export function klaviyoProvider(): OAuthProvider {
  return {
    id: "klaviyo",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "Klaviyo: conecte usando uma Private API Key (Read-Only)");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "Klaviyo: conecte usando uma Private API Key (Read-Only)");
    },
    async fetchProfile(apiKey) {
      const { accountId, orgName } = await verifyKlaviyoAccess(apiKey);
      return { id: accountId, name: orgName };
    },
    async listAccounts(apiKey) {
      const { accountId, orgName } = await verifyKlaviyoAccess(apiKey);
      return [account("klaviyo", accountId, `Klaviyo · ${orgName}`, { metadata: { org_name: orgName } })];
    },
  };
}
