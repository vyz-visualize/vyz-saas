// Conta de serviço do VYZ: a opção para conectar Google Ads e GA4 sem o login do Google.
// O cliente adiciona este e-mail como usuário só de leitura na conta dele e informa o ID;
// o VYZ lê com a chave dessa conta de serviço (guardada só no servidor, VYZ_GOOGLE_SA_KEY).
// Serve enquanto a verificação do Google (adwords e analytics.readonly) não sai, e para
// empresas que não podem autorizar apps de fora no login.

/** E-mail da conta de serviço do VYZ (projeto vyzualize-513214). */
export const VYZ_SA_EMAIL = "vyz-leitura@vyzualize-513214.iam.gserviceaccount.com";

/** Marca gravada nos escopos da conexão: lê pela conta de serviço do VYZ. */
export const VYZ_SA_SCOPE = "vyz:sa";

export const isVyzServiceAccountConnection = (scopes: readonly string[] | null | undefined) => !!scopes?.includes(VYZ_SA_SCOPE);

/** 123-456-7890, 1234567890 ou com espaços → 1234567890; null se não tiver 10 dígitos. */
export function googleCustomerId(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  return /^\d{10}$/.test(digits) ? digits : null;
}

/** ID da propriedade do GA4 (só números), aceitando "properties/123" ou o número sozinho. */
export function ga4PropertyId(raw: string): string | null {
  const digits = raw.trim().replace(/^properties\//i, "").replace(/\s+/g, "");
  return /^\d{5,20}$/.test(digits) ? digits : null;
}
