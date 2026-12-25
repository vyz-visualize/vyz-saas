import "server-only";

// Nuvemshop / Tiendanube: conexão via API v1 (Store ID + Access Token).
// A API exige os headers "Authentication: bearer <token>" e "User-Agent".
// Docs: tiendanube.github.io/api-documentation/resources/order

import { fetchJson } from "./http";
import { account } from "./oauth2";
import { ProviderError, type OAuthProvider } from "./types";

export const NUVEMSHOP_API_BASE = "https://api.tiendanube.com/v1";
export const NUVEMSHOP_USER_AGENT = "Vyzualize (suporte@vyzualize.com.br)";

export function normalizeNuvemshopStoreId(raw: string | null | undefined): string {
  const digits = (raw ?? "").trim();
  if (!/^\d{1,20}$/.test(digits)) {
    throw new ProviderError("troca_falhou", "Nuvemshop: Store ID deve conter apenas números");
  }
  return digits;
}

export function packNuvemshopAccess(storeId: string, token: string): string {
  return `${normalizeNuvemshopStoreId(storeId)}|${token}`;
}

export function nuvemshopAuth(packed: string): { storeId: string; baseUrl: string; headers: Record<string, string> } {
  const i = packed.indexOf("|");
  if (i <= 0 || i === packed.length - 1) {
    throw new ProviderError("troca_falhou", "Nuvemshop: credenciais incompletas");
  }
  const storeId = normalizeNuvemshopStoreId(packed.slice(0, i));
  const token = packed.slice(i + 1);
  return {
    storeId,
    baseUrl: `${NUVEMSHOP_API_BASE}/${storeId}`,
    headers: {
      Authentication: `bearer ${token}`,
      "User-Agent": NUVEMSHOP_USER_AGENT,
    },
  };
}

type NuvemStoreResponse = {
  id?: number | string;
  name?: string | Record<string, string>;
  main_currency?: string;
};

function storeDisplayName(name: NuvemStoreResponse["name"], fallback: string): string {
  if (typeof name === "string" && name.trim()) return name.trim();
  if (name && typeof name === "object") {
    const first = name.pt || name.pt_BR || name.es || name.en || Object.values(name).find((v) => typeof v === "string" && v.trim());
    if (first?.trim()) return first.trim();
  }
  return fallback;
}

export async function verifyNuvemshopAccess(packed: string): Promise<{ storeId: string; name: string; currency: string }> {
  const { storeId, baseUrl, headers } = nuvemshopAuth(packed);
  const res = await fetchJson<NuvemStoreResponse>(`${baseUrl}/store`, {
    headers,
    label: "Nuvemshop: validar loja",
    rejectCode: "provedor_recusou",
  });
  return {
    storeId,
    name: storeDisplayName(res.name, `Loja ${storeId}`),
    currency: res.main_currency || "BRL",
  };
}

export function nuvemshopProvider(): OAuthProvider {
  return {
    id: "nuvemshop",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "Nuvemshop: conecte usando o Store ID e o Access Token");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "Nuvemshop: conecte usando o Store ID e o Access Token");
    },
    async fetchProfile(packed) {
      const store = await verifyNuvemshopAccess(packed);
      return { id: store.storeId, name: store.name };
    },
    async listAccounts(packed) {
      const store = await verifyNuvemshopAccess(packed);
      return [
        account("nuvemshop", store.storeId, `Nuvemshop · ${store.name}`, {
          currency: store.currency,
          metadata: { store_id: store.storeId },
        }),
      ];
    },
  };
}
