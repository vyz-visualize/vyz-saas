import "server-only";

// Shopify: conexão via Admin REST API (domínio *.myshopify.com + Admin API Access Token).
// Proteção contra SSRF: restringe o host estritamente a *.myshopify.com sobre HTTPS.
// Docs: shopify.dev/docs/api/admin-rest/2025-01/resources/order

import { fetchJson } from "./http";
import { account } from "./oauth2";
import { ProviderError, type OAuthProvider } from "./types";

export const SHOPIFY_API_VERSION = "2025-01";
const MYSHOPIFY_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/;
const STORE_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Valida e normaliza o domínio oficial *.myshopify.com da loja, bloqueando alvos SSRF. */
export function normalizeShopifyDomain(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim().toLowerCase();
  if (!trimmed) throw new ProviderError("troca_falhou", "Shopify: informe o domínio da loja");
  if (/^http:\/\//i.test(trimmed)) {
    throw new ProviderError("troca_falhou", "Shopify: use apenas HTTPS");
  }
  if (STORE_SLUG.test(trimmed)) return `${trimmed}.myshopify.com`;
  const withScheme = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new ProviderError("troca_falhou", "Shopify: domínio da loja inválido");
  }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new ProviderError("troca_falhou", "Shopify: informe apenas o domínio minhaloja.myshopify.com");
  }
  const host = url.hostname.toLowerCase();
  if (!MYSHOPIFY_HOST.test(host)) {
    throw new ProviderError("troca_falhou", "Shopify: informe o domínio oficial terminando em .myshopify.com");
  }
  return host;
}

export function packShopifyAccess(domain: string, token: string): string {
  return `${normalizeShopifyDomain(domain)}|${token}`;
}

export function shopifyAuth(packed: string): { domain: string; baseUrl: string; headers: Record<string, string> } {
  const i = packed.indexOf("|");
  if (i <= 0 || i === packed.length - 1) {
    throw new ProviderError("troca_falhou", "Shopify: credenciais incompletas");
  }
  const domain = normalizeShopifyDomain(packed.slice(0, i));
  const token = packed.slice(i + 1);
  return {
    domain,
    baseUrl: `https://${domain}/admin/api/${SHOPIFY_API_VERSION}`,
    headers: { "X-Shopify-Access-Token": token },
  };
}

type ShopResponse = {
  shop?: { id?: number | string; name?: string; currency?: string; iana_timezone?: string; myshopify_domain?: string };
};

export async function verifyShopifyAccess(packed: string): Promise<{ id: string; name: string; currency: string; timezone: string; domain: string }> {
  const { domain, baseUrl, headers } = shopifyAuth(packed);
  const res = await fetchJson<ShopResponse>(`${baseUrl}/shop.json`, {
    headers,
    label: "Shopify: validar loja",
    rejectCode: "provedor_recusou",
  });
  const shop = res.shop;
  return {
    id: String(shop?.id ?? domain),
    name: shop?.name?.trim() || domain,
    currency: shop?.currency || "BRL",
    timezone: shop?.iana_timezone || "America/Sao_Paulo",
    domain,
  };
}

export function shopifyProvider(): OAuthProvider {
  return {
    id: "shopify",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "Shopify: conecte usando o domínio .myshopify.com e o Admin API Access Token");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "Shopify: conecte usando o domínio .myshopify.com e o Admin API Access Token");
    },
    async fetchProfile(packed) {
      const shop = await verifyShopifyAccess(packed);
      return { id: shop.id, name: shop.name };
    },
    async listAccounts(packed) {
      const shop = await verifyShopifyAccess(packed);
      return [
        account("shopify", shop.domain, `Shopify · ${shop.name}`, {
          currency: shop.currency,
          timezone: shop.timezone,
          metadata: { shop_id: shop.id, myshopify_domain: shop.domain },
        }),
      ];
    },
  };
}
