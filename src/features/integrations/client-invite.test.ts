import { describe, expect, it } from "vitest";
import { buildClientInviteMessage, clientInviteStatus, isClientInviteToken } from "./client-invite";

describe("regras do link de conexão para o cliente", () => {
  it("valida formato seguro de token base64url", () => {
    expect(isClientInviteToken("a".repeat(43))).toBe(true);
    expect(isClientInviteToken("abc-123_XYZ".repeat(4))).toBe(true);
    expect(isClientInviteToken("curto")).toBe(false);
    expect(isClientInviteToken("../etc/passwd".repeat(4))).toBe(false);
    expect(isClientInviteToken(null)).toBe(false);
  });

  it("classifica corretamente convite ativo, expirado e revogado", () => {
    const now = new Date("2026-12-25T18:00:00Z");
    expect(clientInviteStatus({ revokedAt: null, expiresAt: "2027-01-01T18:00:00Z" }, now)).toBe("active");
    expect(clientInviteStatus({ revokedAt: null, expiresAt: "2026-12-25T17:59:59Z" }, now)).toBe("expired");
    expect(clientInviteStatus({ revokedAt: "2026-12-25T10:00:00Z", expiresAt: "2027-01-01T18:00:00Z" }, now)).toBe("revoked");
  });

  it("gera mensagem didática pronta para WhatsApp", () => {
    const msg = buildClientInviteMessage({
      clientName: "Loja Exemplo",
      agencyName: "Agência Alpha",
      url: "https://vyzualize.com.br/conectar/token123",
      providerNames: ["Meta Ads", "Google Ads"],
    });
    expect(msg).toContain("Loja Exemplo");
    expect(msg).toContain("Meta Ads, Google Ads");
    expect(msg).toContain("somente leitura");
    expect(msg).toContain("https://vyzualize.com.br/conectar/token123");
  });
});
