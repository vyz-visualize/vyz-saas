// Domínio próprio no White-Label (ex.: painel.suaagencia.com.br):
// validação do hostname, instruções DNS (CNAME + TXT), avaliação da
// verificação DNS e roteamento seguro no proxy (sem afetar domínios da VYZ).

export const CUSTOM_DOMAIN_CNAME_TARGET = "cname.vercel-dns.com";
export const CUSTOM_DOMAIN_TXT_PREFIX = "vyz-verify=";

export type CustomDomainStatus = "pending" | "verified" | "failed";

export type CustomDomainDTO = {
  hostname: string;
  verificationToken: string;
  status: CustomDomainStatus;
  verifiedAt: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
};

const HOSTNAME_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

const RESERVED_SUFFIXES = [
  "vyzualize.com.br",
  "vercel.app",
  "vercel.sh",
  "vercel-dns.com",
  "localhost",
  "local",
  "internal",
  "example.com",
];

/** Normaliza o valor digitado ou recebido no header Host (remove protocolo, porta, caminho e ponto final). */
export function normalizeHostname(raw: string | null | undefined): string {
  if (!raw) return "";
  let s = raw.trim().toLowerCase();
  s = s.replace(/^https?:\/\//, "");
  s = s.split("/")[0] ?? "";
  s = s.split(":")[0] ?? "";
  s = s.replace(/\.+$/, "");
  return s;
}

/** Valida um hostname para White-Label (ex.: painel.suaagencia.com.br). */
export function validateCustomDomainHostname(raw: string | null | undefined): { ok: true; hostname: string } | { ok: false; error: string } {
  const hostname = normalizeHostname(raw);
  if (!hostname) return { ok: false, error: "Informe um domínio (ex.: painel.suaagencia.com.br)." };
  if (hostname.length < 4 || hostname.length > 253) return { ok: false, error: "O domínio deve ter entre 4 e 253 caracteres." };
  if (IPV4_RE.test(hostname)) return { ok: false, error: "Use um domínio válido, não um endereço IP." };
  if (!HOSTNAME_RE.test(hostname)) return { ok: false, error: "Formato inválido. Use apenas letras, números, hífen e pontos (ex.: painel.suaagencia.com.br)." };
  if (RESERVED_SUFFIXES.some((sfx) => hostname === sfx || hostname.endsWith(`.${sfx}`))) {
    return { ok: false, error: "Este domínio é reservado pela plataforma. Informe o domínio da sua agência." };
  }
  return { ok: true, hostname };
}

/**
 * Verdadeiro para qualquer host oficial da Vyzualize, Vercel ou desenvolvimento local.
 * O proxy nunca aplica resolução de domínio próprio sobre estes hosts.
 */
export function isPlatformHost(hostHeader: string | null | undefined): boolean {
  const host = normalizeHostname(hostHeader);
  if (!host) return true;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
  if (host === "vyzualize.com.br" || host.endsWith(".vyzualize.com.br")) return true;
  if (host.endsWith(".vercel.app") || host.endsWith(".vercel.sh")) return true;
  return false;
}

export type DnsInstructions = {
  cname: { type: "CNAME"; host: string; value: string };
  txt: { type: "TXT"; host: string; altHost: string; value: string };
};

export function dnsInstructionsFor(hostname: string, token: string): DnsInstructions {
  return {
    cname: { type: "CNAME", host: hostname, value: CUSTOM_DOMAIN_CNAME_TARGET },
    txt: { type: "TXT", host: `_vyz-verify.${hostname}`, altHost: hostname, value: `${CUSTOM_DOMAIN_TXT_PREFIX}${token}` },
  };
}

/** Avalia registros DNS retornados por node:dns/promises (CNAME + TXT). */
export function evaluateDnsVerification(input: {
  cnameRecords: readonly string[];
  txtRecords: readonly (readonly string[] | string)[];
  expectedToken: string;
}): { verified: boolean; cnameOk: boolean; txtOk: boolean; error: string | null } {
  const cnameOk = input.cnameRecords.some((rec) => normalizeHostname(rec) === CUSTOM_DOMAIN_CNAME_TARGET);
  const expectedTxt = `${CUSTOM_DOMAIN_TXT_PREFIX}${input.expectedToken}`;
  const flatTxt = input.txtRecords.map((entry) => (Array.isArray(entry) ? entry.join("") : String(entry)).trim());
  const txtOk = flatTxt.some((v) => v === expectedTxt);

  if (cnameOk && txtOk) return { verified: true, cnameOk: true, txtOk: true, error: null };
  if (!cnameOk && !txtOk) {
    return {
      verified: false,
      cnameOk: false,
      txtOk: false,
      error: `Registros CNAME (${CUSTOM_DOMAIN_CNAME_TARGET}) e TXT (${expectedTxt}) ainda não encontrados no DNS.`,
    };
  }
  if (!cnameOk) {
    return {
      verified: false,
      cnameOk: false,
      txtOk: true,
      error: `Registro TXT validado, mas o CNAME ainda não aponta para ${CUSTOM_DOMAIN_CNAME_TARGET}.`,
    };
  }
  return {
    verified: false,
    cnameOk: true,
    txtOk: false,
    error: `Registro CNAME validado, mas o TXT (${expectedTxt}) ainda não foi encontrado.`,
  };
}

const RESERVED_CUSTOM_PATHS = new Set(["r", "p", "api", "_next", "painel", "entrar", "criar-conta", "recuperar-senha", "redefinir-senha", "auth", "comecar", "assinar", "integracoes", "convite", "favicon.ico", "robots.txt", "sitemap.xml"]);

/**
 * Decide como um host verificado de White-Label roteia um pathname:
 * - /r/<token> segue direto (allow)
 * - /<token> (segmento único não reservado) reescreve para /r/<token>
 * - demais rotas internas retornam null (sem reescrita).
 */
export function resolveCustomDomainPath(pathname: string): { action: "allow" | "rewrite"; target: string } | null {
  if (pathname.startsWith("/r/")) return { action: "allow", target: pathname };
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 1 && !RESERVED_CUSTOM_PATHS.has(parts[0].toLowerCase()) && /^[A-Za-z0-9_-]{8,128}$/.test(parts[0])) {
    return { action: "rewrite", target: `/r/${parts[0]}` };
  }
  return null;
}
