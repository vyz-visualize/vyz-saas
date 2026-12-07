import "server-only";

// Salesforce: só conexão por token (sem login OAuth por enquanto). O cliente cola o endereço
// da instância (https://suaempresa.my.salesforce.com) e o token de acesso (o "Access Token"
// do Salesforce CLI ou o Session ID do Workbench). O token é guardado (no Vault) como
// "<instancia>|<token>", porque toda chamada precisa da instância.
//
// O token de sessão do Salesforce vence (padrão de 2 horas, até 24 conforme a configuração da
// organização) e não tem renovação sem um aplicativo conectado: quando vencer, a sincronização
// recusa e a pessoa cola um token novo (Trocar token). Ligar o login de verdade depois é criar
// um External Client App e preencher SALESFORCE_CLIENT_ID e SALESFORCE_CLIENT_SECRET.
//
// Docs: developer.salesforce.com/docs/atlas.en-us.api_rest.meta (query, userinfo) e
// developer.salesforce.com/docs/atlas.en-us.object_reference.meta (Opportunity, Lead, OpportunityStage).

import { fetchJson } from "./http";
import { account, bearer } from "./oauth2";
import { ProviderError, type OAuthProvider } from "./types";

export const SALESFORCE_API_VERSION = "v60.0";

/** Só aceita hosts do Salesforce: o token nunca vai para um endereço qualquer. */
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.(salesforce\.com|force\.com)$/;

export function salesforceInstance(raw: string | null | undefined): string {
  const host = (raw ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "");
  if (!HOST.test(host)) throw new ProviderError("troca_falhou", "Salesforce: endereço da instância inválido");
  return host;
}

/** "<instancia>|<token>" → a base da API e o token. */
export function salesforceAuth(packed: string): { base: string; token: string } {
  const i = packed.indexOf("|");
  if (i < 0) throw new ProviderError("troca_falhou", "Salesforce: token sem instância");
  return { base: `https://${salesforceInstance(packed.slice(0, i))}`, token: packed.slice(i + 1) };
}

type UserInfo = { user_id?: string; organization_id?: string; name?: string; preferred_username?: string; email?: string };
type Org = { records?: { Id?: string; Name?: string; DefaultLocaleSidKey?: string; TimeZoneSidKey?: string }[] };

async function userInfo(packed: string): Promise<UserInfo> {
  const { base, token } = salesforceAuth(packed);
  return fetchJson<UserInfo>(`${base}/services/oauth2/userinfo`, { headers: bearer(token), label: "Salesforce: perfil", rejectCode: "provedor_recusou" });
}

/** Uma consulta SOQL (primeira página). */
export async function salesforceQuery<T>(packed: string, soql: string, label: string): Promise<{ records?: T[]; nextRecordsUrl?: string; done?: boolean }> {
  const { base, token } = salesforceAuth(packed);
  const url = new URL(`${base}/services/data/${SALESFORCE_API_VERSION}/query`);
  url.searchParams.set("q", soql);
  return fetchJson(url, { headers: bearer(token), label, rejectCode: "provedor_recusou", timeoutMs: 30_000 });
}

export function salesforceProvider(): OAuthProvider {
  return {
    id: "salesforce",
    isMock: false,
    usesPkce: false,
    authorizeUrl() {
      throw new ProviderError("troca_falhou", "Salesforce: login ainda não disponível, conecte por token");
    },
    async exchangeCode() {
      throw new ProviderError("troca_falhou", "Salesforce: login ainda não disponível, conecte por token");
    },
    async fetchProfile(packed) {
      const u = await userInfo(packed);
      if (!u.user_id) throw new ProviderError("troca_falhou", "Salesforce: perfil vazio");
      return { id: u.user_id, name: u.name?.trim() || u.preferred_username || "Usuário do Salesforce", email: u.email };
    },
    async listAccounts(packed) {
      const u = await userInfo(packed);
      const org = await salesforceQuery<NonNullable<Org["records"]>[number]>(packed, "SELECT Id, Name, TimeZoneSidKey FROM Organization LIMIT 1", "Salesforce: organização").catch(() => ({ records: [] }));
      const o = org.records?.[0];
      const id = o?.Id || u.organization_id;
      if (!id) throw new ProviderError("troca_falhou", "Salesforce: organização não encontrada");
      return [account("salesforce", id, o?.Name, { timezone: o?.TimeZoneSidKey || undefined, metadata: { instance: salesforceAuth(packed).base } })];
    },
  };
}
