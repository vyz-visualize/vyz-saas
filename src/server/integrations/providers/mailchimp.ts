import "server-only";

// Mailchimp Marketing API 3.0: autenticação HTTP Basic ("anystring:<api_key>") e host
// derivado estritamente do sufixo de datacenter validado (/^[a-z]{2,4}\d{1,3}$/) — zero SSRF.
// Docs: mailchimp.com/developer/marketing/api/root/

import { fetchJson } from "./http";
import { account } from "./oauth2";
import { ProviderError, type OAuthProvider } from "./types";

const MAILCHIMP_DC_RE = /^[a-z]{2,4}\d{1,3}$/;

export type MailchimpAuth = {
  apiKey: string;
  dc: string;
  baseUrl: string;
  authHeader: string;
};

/** Valida a API Key do Mailchimp (<chave>-<dc>) e monta a URL segura do datacenter. */
export function parseMailchimpApiKey(raw: string | null | undefined): MailchimpAuth {
  const apiKey = (raw ?? "").trim();
  if (!apiKey || /\s/.test(apiKey)) {
    throw new ProviderError("troca_falhou", "Mailchimp: informe uma API Key válida (ex.: chave-us21)");
  }
  const dash = apiKey.lastIndexOf("-");
  if (dash < 12 || dash === apiKey.length - 1) {
    throw new ProviderError("troca_falhou", "Mailchimp: a API Key deve terminar com o código do servidor (ex.: -us21)");
  }
  const secretPart = apiKey.slice(0, dash);
  const dc = apiKey.slice(dash + 1).toLowerCase();
  if (!/^[a-zA-Z0-9]+$/.test(secretPart) || !MAILCHIMP_DC_RE.test(dc)) {
    throw new ProviderError("troca_falhou", "Mailchimp: formato de API Key ou datacenter inválido (esperado ex.: -us21)");
  }
  const encoded = Buffer.from(`anystring:${apiKey}`, "utf8").toString("base64");
  return {
    apiKey,
    dc,
    baseUrl: `https://${dc}.api.mailchimp.com/3.0`,
    authHeader: `Basic ${encoded}`,
  };
}

export type MailchimpRootResponse = {
  account_id?: string;
  account_name?: string;
  total_subscribers?: number;
};

export async function verifyMailchimpAccess(apiKey: string): Promise<{
  accountId: string;
  accountName: string;
  totalSubscribers: number;
  dc: string;
}> {
  const { baseUrl, authHeader, dc } = parseMailchimpApiKey(apiKey);
  const root = await fetchJson<MailchimpRootResponse>(`${baseUrl}/`, {
    headers: { Authorization: authHeader, Accept: "application/json" },
    label: "Mailchimp: validar conta",
    rejectCode: "provedor_recusou",
  });
  const accountId = (root.account_id ?? "").trim() || `mc-${dc}`;
  const accountName = (root.account_name ?? "").trim() || `Mailchimp (${dc})`;
  const totalSubscribers = Math.max(0, Math.round(Number(root.total_subscribers ?? 0) || 0));
  return { accountId, accountName, totalSubscribers, dc };
}

export function mailchimpProvider(): OAuthProvider {
  return {
    id: "mailchimp",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "Mailchimp: conecte usando a API Key da sua conta");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "Mailchimp: conecte usando a API Key da sua conta");
    },
    async fetchProfile(apiKey) {
      const info = await verifyMailchimpAccess(apiKey);
      return { id: info.accountId, name: info.accountName };
    },
    async listAccounts(apiKey) {
      const info = await verifyMailchimpAccess(apiKey);
      return [
        account("mailchimp", info.accountId, `Mailchimp · ${info.accountName}`, {
          metadata: { dc: info.dc, total_subscribers: info.totalSubscribers },
        }),
      ];
    },
  };
}
