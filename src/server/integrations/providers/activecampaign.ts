import "server-only";

// ActiveCampaign: conexão via API v3 (URL HTTPS da conta + Api-Token).
// Proteção contra SSRF: exige HTTPS, rejeita IPs/localhost/hosts internos/credenciais/portas customizadas.
// Docs: developers.activecampaign.com/reference/overview

import { fetchJson } from "./http";
import { account } from "./oauth2";
import { ProviderError, type OAuthProvider } from "./types";

const PUBLIC_HOSTNAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const IPV4_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const FORBIDDEN_SUFFIXES = [".local", ".localhost", ".internal", ".lan", ".home", ".corp", ".localdomain"];

/** Normaliza e valida a URL pública HTTPS do ActiveCampaign, bloqueando alvos SSRF. */
export function normalizeActiveCampaignUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) throw new ProviderError("troca_falhou", "ActiveCampaign: informe a URL da API");
  if (/^http:\/\//i.test(trimmed)) {
    throw new ProviderError("troca_falhou", "ActiveCampaign: a URL da API precisa usar HTTPS");
  }
  const withScheme = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new ProviderError("troca_falhou", "ActiveCampaign: URL da API inválida");
  }
  if (url.protocol !== "https:") {
    throw new ProviderError("troca_falhou", "ActiveCampaign: apenas HTTPS é permitido");
  }
  if (url.username || url.password) {
    throw new ProviderError("troca_falhou", "ActiveCampaign: não inclua usuário ou senha na URL");
  }
  if (url.port && url.port !== "443") {
    throw new ProviderError("troca_falhou", "ActiveCampaign: portas personalizadas não são permitidas");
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
    throw new ProviderError(
      "troca_falhou",
      "ActiveCampaign: use a URL pública HTTPS da sua conta (IPs e endereços internos são bloqueados)",
    );
  }
  const cleanPath = url.pathname.replace(/\/api\/3.*$/i, "").replace(/\/+$/, "");
  return `https://${host}${cleanPath}`;
}

export function packActiveCampaignAccess(apiUrl: string, apiKey: string): string {
  const key = apiKey.trim();
  if (!key) throw new ProviderError("troca_falhou", "ActiveCampaign: informe a Chave da API");
  return `${normalizeActiveCampaignUrl(apiUrl)}|${key}`;
}

export function activeCampaignAuth(packed: string): {
  baseUrl: string;
  host: string;
  headers: Record<string, string>;
} {
  const sep = packed.indexOf("|");
  if (sep <= 0 || sep === packed.length - 1) {
    throw new ProviderError("troca_falhou", "ActiveCampaign: credenciais incompletas");
  }
  const baseUrl = normalizeActiveCampaignUrl(packed.slice(0, sep));
  const apiKey = packed.slice(sep + 1).trim();
  if (!apiKey) throw new ProviderError("troca_falhou", "ActiveCampaign: Chave da API ausente");
  return {
    baseUrl,
    host: new URL(baseUrl).hostname,
    headers: {
      "Api-Token": apiKey,
      Accept: "application/json",
    },
  };
}

export async function verifyActiveCampaignAccess(packed: string): Promise<{ host: string }> {
  const { baseUrl, host, headers } = activeCampaignAuth(packed);
  const campaignsUrl = new URL(`${baseUrl}/api/3/campaigns`);
  campaignsUrl.searchParams.set("limit", "1");
  const listsUrl = new URL(`${baseUrl}/api/3/lists`);
  listsUrl.searchParams.set("limit", "1");

  await Promise.all([
    fetchJson<{ campaigns?: unknown[] }>(campaignsUrl, {
      headers,
      label: "ActiveCampaign: validar acesso de campanhas",
      rejectCode: "provedor_recusou",
    }),
    fetchJson<{ lists?: unknown[] }>(listsUrl, {
      headers,
      label: "ActiveCampaign: validar acesso de listas",
      rejectCode: "provedor_recusou",
    }),
  ]);
  return { host };
}

export function activeCampaignProvider(): OAuthProvider {
  return {
    id: "activecampaign",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "ActiveCampaign: conecte usando a URL da API e a Chave (Key)");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "ActiveCampaign: conecte usando a URL da API e a Chave (Key)");
    },
    async fetchProfile(packed) {
      const { host } = await verifyActiveCampaignAccess(packed);
      return { id: host, name: `ActiveCampaign (${host})` };
    },
    async listAccounts(packed) {
      const { host } = await verifyActiveCampaignAccess(packed);
      return [account("activecampaign", host, `ActiveCampaign · ${host}`, { metadata: { api_host: host } })];
    },
  };
}
