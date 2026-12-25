import "server-only";

// WooCommerce: conexão via REST API v3 (URL HTTPS da loja + Consumer Key + Consumer Secret).
// Proteção contra SSRF: exige HTTPS, rejeita IPs/localhost/hosts internos/credenciais/portas customizadas.
// Docs: woocommerce.github.io/woocommerce-rest-api-docs/#orders

import { fetchJson } from "./http";
import { account } from "./oauth2";
import { ProviderError, type OAuthProvider } from "./types";

const PUBLIC_HOSTNAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?.)+[a-z]{2,63}$/;
const IPV4_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const FORBIDDEN_SUFFIXES = [".local", ".localhost", ".internal", ".lan", ".home", ".corp", ".localdomain"];

/** Normaliza e valida a URL pública HTTPS de uma loja WooCommerce, bloqueando alvos SSRF. */
export function normalizeWooCommerceUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) throw new ProviderError("troca_falhou", "WooCommerce: informe a URL da loja");
  if (/^http:\/\//i.test(trimmed)) {
    throw new ProviderError("troca_falhou", "WooCommerce: a URL da loja precisa usar HTTPS");
  }
  const withScheme = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new ProviderError("troca_falhou", "WooCommerce: URL da loja inválida");
  }
  if (url.protocol !== "https:") {
    throw new ProviderError("troca_falhou", "WooCommerce: apenas HTTPS é permitido");
  }
  if (url.username || url.password) {
    throw new ProviderError("troca_falhou", "WooCommerce: não inclua usuário ou senha na URL");
  }
  if (url.port && url.port !== "443") {
    throw new ProviderError("troca_falhou", "WooCommerce: portas personalizadas não são permitidas");
  }
  const host = url.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.includes(":") ||
    IPV4_LITERAL.test(host) ||
    FORBIDDEN_SUFFIXES.some((s) => host.endsWith(s)) ||
    !PUBLIC_HOSTNAME.test(host)
  ) {
    throw new ProviderError("troca_falhou", "WooCommerce: use o domínio público HTTPS da loja (IPs e endereços internos são bloqueados)");
  }
  const cleanPath = url.pathname.replace(/\/wp-json.*$/i, "").replace(/\/+$/, "");
  return `https://${host}${cleanPath}`;
}

export function packWooCommerceAccess(storeUrl: string, consumerKey: string, consumerSecret: string): string {
  return `${normalizeWooCommerceUrl(storeUrl)}|${consumerKey}|${consumerSecret}`;
}

export function woocommerceAuth(packed: string): { baseUrl: string; host: string; authHeader: string } {
  const parts = packed.split("|");
  if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new ProviderError("troca_falhou", "WooCommerce: credenciais incompletas");
  }
  const baseUrl = normalizeWooCommerceUrl(parts[0]);
  const consumerKey = parts[1];
  const consumerSecret = parts.slice(2).join("|");
  const encoded = Buffer.from(`${consumerKey}:${consumerSecret}`, "utf8").toString("base64");
  return {
    baseUrl,
    host: new URL(baseUrl).hostname,
    authHeader: `Basic ${encoded}`,
  };
}

export async function verifyWooCommerceAccess(packed: string): Promise<{ host: string }> {
  const { baseUrl, host, authHeader } = woocommerceAuth(packed);
  const url = new URL(`${baseUrl}/wp-json/wc/v3/orders`);
  url.searchParams.set("per_page", "1");
  await fetchJson<unknown[]>(url, {
    headers: { Authorization: authHeader },
    label: "WooCommerce: validar acesso de pedidos",
    rejectCode: "provedor_recusou",
  });
  return { host };
}

export function woocommerceProvider(): OAuthProvider {
  return {
    id: "woocommerce",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "WooCommerce: conecte usando a URL da loja, Consumer Key e Consumer Secret");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "WooCommerce: conecte usando a URL da loja, Consumer Key e Consumer Secret");
    },
    async fetchProfile(packed) {
      const { host } = await verifyWooCommerceAccess(packed);
      return { id: host, name: `WooCommerce (${host})` };
    },
    async listAccounts(packed) {
      const { host } = await verifyWooCommerceAccess(packed);
      return [account("woocommerce", host, `WooCommerce · ${host}`, { metadata: { store_host: host } })];
    },
  };
}
