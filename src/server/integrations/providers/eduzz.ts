import "server-only";

// Eduzz: conexão via Personal Token / Access Token da API MyEduzz v1 (Authorization: Bearer).
// Docs: developers.eduzz.com/reference/api/get-myeduzz-v1-sales

import { fetchJson } from "./http";
import { account, bearer } from "./oauth2";
import { ProviderError, type OAuthProvider } from "./types";

export const EDUZZ_API_BASE = "https://api.eduzz.com/myeduzz/v1";

type EduzzSalesCheck = {
  totalItems?: number;
  items?: { grossGain?: { currency?: string } }[];
};

export async function verifyEduzzSalesAccess(token: string): Promise<{ currency: string }> {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const url = new URL(`${EDUZZ_API_BASE}/sales`);
  url.searchParams.set("startDate", weekAgo.toISOString());
  url.searchParams.set("endDate", now.toISOString());
  url.searchParams.set("page", "1");
  url.searchParams.set("itemsPerPage", "1");
  const res = await fetchJson<EduzzSalesCheck>(url, {
    headers: bearer(token),
    label: "Eduzz: validar acesso de vendas",
    rejectCode: "provedor_recusou",
  });
  return { currency: res.items?.[0]?.grossGain?.currency || "BRL" };
}

export function eduzzProvider(): OAuthProvider {
  return {
    id: "eduzz",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "Eduzz: conecte usando o Personal Token da API MyEduzz");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "Eduzz: conecte usando o Personal Token da API MyEduzz");
    },
    async fetchProfile(token) {
      await verifyEduzzSalesAccess(token);
      return { id: "eduzz-api", name: "Eduzz (MyEduzz)" };
    },
    async listAccounts(token) {
      const { currency } = await verifyEduzzSalesAccess(token);
      return [account("eduzz", "eduzz-main", "Eduzz · Vendas", { currency })];
    },
  };
}
