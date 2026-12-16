import { describe, expect, it } from "vitest";
import { appPathOf, appUrlOf, firstName, shareMessage } from "./message";

const url = "https://vyzualize.com.br/r/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde";

describe("mensagem pronta do compartilhar", () => {
  it("abre com o primeiro nome, traz o link do navegador e, com o app publicado, o do app", () => {
    const text = shareMessage({ dashboard: "Lavanda · Gerar leads", recipient: "maria, diretora de marketing", url, expiresAt: "2027-01-04T15:00:00Z", withApp: true });
    expect(text.startsWith("Olá, Maria! 👋")).toBe(true);
    expect(text).toContain('O dashboard "Lavanda · Gerar leads"');
    expect(text).toContain(`\n${url}\n`);
    expect(text).toContain(`\n${url}/app\n`);
    expect(text).toContain("Google, Apple ou e-mail");
    expect(text).toMatch(/O acesso vale até \d{2}\/01\/2027\./);
  });

  it("sem o app nas lojas: nada de app na mensagem", () => {
    const text = shareMessage({ dashboard: "Vendas", recipient: "Ana", url, expiresAt: null });
    expect(text).toContain(`\n${url}\n`);
    expect(text).not.toContain("/app");
    expect(text).not.toMatch(/app Vyzualize|Prefere o app/);
    expect(text).not.toMatch(/\n\n\n/);
  });

  it("sem nome e sem validade: saudação neutra e nada de data", () => {
    const text = shareMessage({ dashboard: "Vendas", recipient: "", url, expiresAt: null });
    expect(text.startsWith("Olá! 👋")).toBe(true);
    expect(text).not.toContain("vale até");
  });

  it("não tem travessão nem cita lojas pelo nome", () => {
    const text = shareMessage({ dashboard: "Vendas", recipient: "João", url, withApp: true });
    expect(text).not.toContain("—");
    expect(text).not.toMatch(/App Store|Google Play|Play Store/);
  });

  it("primeiro nome só quando parece nome", () => {
    expect(firstName("João Pedro")).toBe("João");
    expect(firstName("ana")).toBe("Ana");
    expect(firstName("D'Ávila, sócio")).toBe("D'Ávila");
    expect(firstName("3 sócios")).toBe("");
    expect(firstName("diretoria@empresa.com")).toBe("");
    expect(firstName(null)).toBe("");
  });

  it("endereço e caminho da página do app", () => {
    expect(appUrlOf(`${url}/`)).toBe(`${url}/app`);
    expect(appPathOf("tok")).toBe("/r/tok/app");
  });
});
