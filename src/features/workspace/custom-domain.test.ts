import { describe, expect, it } from "vitest";
import {
  CUSTOM_DOMAIN_CNAME_TARGET,
  dnsInstructionsFor,
  evaluateDnsVerification,
  isPlatformHost,
  normalizeHostname,
  resolveCustomDomainPath,
  validateCustomDomainHostname,
} from "./custom-domain";

describe("Domínio próprio no White-Label", () => {
  it("normaliza e valida hostnames válidos e rejeita reservados/inválidos", () => {
    expect(normalizeHostname("HTTPS://Painel.SuaAgencia.com.br:443/")).toBe("painel.suaagencia.com.br");
    expect(validateCustomDomainHostname("painel.suaagencia.com.br")).toEqual({ ok: true, hostname: "painel.suaagencia.com.br" });
    expect(validateCustomDomainHostname("https://bi.agencia-x.com/r/abc")).toEqual({ ok: true, hostname: "bi.agencia-x.com" });

    expect(validateCustomDomainHostname("").ok).toBe(false);
    expect(validateCustomDomainHostname("192.168.0.1").ok).toBe(false);
    expect(validateCustomDomainHostname("dash.vyzualize.com.br").ok).toBe(false);
    expect(validateCustomDomainHostname("vyzualize.com.br").ok).toBe(false);
    expect(validateCustomDomainHostname("meuapp.vercel.app").ok).toBe(false);
    expect(validateCustomDomainHostname("localhost").ok).toBe(false);
  });

  it("nunca intercepta hosts oficiais da Vyzualize, Vercel ou localhost", () => {
    expect(isPlatformHost("vyzualize.com.br")).toBe(true);
    expect(isPlatformHost("www.vyzualize.com.br")).toBe(true);
    expect(isPlatformHost("dash.vyzualize.com.br")).toBe(true);
    expect(isPlatformHost("lps.vyzualize.com.br")).toBe(true);
    expect(isPlatformHost("vyz-saas-preview.vercel.app")).toBe(true);
    expect(isPlatformHost("localhost:3000")).toBe(true);

    expect(isPlatformHost("painel.suaagencia.com.br")).toBe(false);
    expect(isPlatformHost("relatorios.cliente.com")).toBe(false);
  });

  it("gera instruções CNAME + TXT e avalia verificação DNS corretamente", () => {
    const inst = dnsInstructionsFor("painel.suaagencia.com.br", "tok123");
    expect(inst.cname).toEqual({ type: "CNAME", host: "painel.suaagencia.com.br", value: CUSTOM_DOMAIN_CNAME_TARGET });
    expect(inst.txt).toMatchObject({ type: "TXT", host: "_vyz-verify.painel.suaagencia.com.br", value: "vyz-verify=tok123" });

    expect(
      evaluateDnsVerification({
        cnameRecords: ["cname.vercel-dns.com."],
        txtRecords: [["vyz-verify=tok123"]],
        expectedToken: "tok123",
      }),
    ).toEqual({ verified: true, cnameOk: true, txtOk: true, error: null });

    expect(
      evaluateDnsVerification({
        cnameRecords: ["cname.vercel-dns.com"],
        txtRecords: [],
        expectedToken: "tok123",
      }),
    ).toMatchObject({ verified: false, cnameOk: true, txtOk: false });

    expect(
      evaluateDnsVerification({
        cnameRecords: [],
        txtRecords: [["vyz-verify=tok123"]],
        expectedToken: "tok123",
      }),
    ).toMatchObject({ verified: false, cnameOk: false, txtOk: true });
  });

  it("roteia links públicos (/r/... e /<token>) com segurança sem expor rotas internas", () => {
    expect(resolveCustomDomainPath("/r/abc1234567")).toEqual({ action: "allow", target: "/r/abc1234567" });
    expect(resolveCustomDomainPath("/abc1234567")).toEqual({ action: "rewrite", target: "/r/abc1234567" });
    expect(resolveCustomDomainPath("/painel")).toBeNull();
    expect(resolveCustomDomainPath("/entrar")).toBeNull();
    expect(resolveCustomDomainPath("/")).toBeNull();
  });
});
