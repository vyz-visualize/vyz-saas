import { describe, expect, it } from "vitest";
import { APP_VIEW_TTL_MS, signAppView, verifyAppView } from "./app-view-token";

const KEY = Buffer.from("chave-de-teste-chave-de-teste-32");
const USER = "11111111-2222-4333-8444-555555555555";
const DASH = "66666666-7777-4888-9999-aaaaaaaaaaaa";
const NOW = 1_800_000_000_000;

describe("código do dashboard no app", () => {
  it("abre com a mesma chave, dentro da validade", () => {
    const token = signAppView(KEY, USER, DASH, NOW);
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(verifyAppView(KEY, token, NOW + 1000)).toEqual({ kind: "ok", claims: { userId: USER, dashboardId: DASH, expiresAt: NOW + APP_VIEW_TTL_MS } });
  });

  it("vence depois da validade", () => {
    const token = signAppView(KEY, USER, DASH, NOW);
    expect(verifyAppView(KEY, token, NOW + APP_VIEW_TTL_MS)).toEqual({ kind: "expired" });
  });

  it("recusa outra chave, assinatura trocada e corpo adulterado", () => {
    const token = signAppView(KEY, USER, DASH, NOW);
    expect(verifyAppView(Buffer.from("outra-chave-outra-chave-outra-ch"), token, NOW).kind).toBe("invalid");
    const [body, mac] = token.split(".");
    expect(verifyAppView(KEY, `${body}.${mac.slice(0, -2)}xx`, NOW).kind).toBe("invalid");
    const forged = Buffer.from(JSON.stringify({ u: USER, d: "00000000-0000-4000-8000-000000000000", e: NOW + 9e9 })).toString("base64url");
    expect(verifyAppView(KEY, `${forged}.${mac}`, NOW).kind).toBe("invalid");
  });

  it("recusa lixo", () => {
    for (const t of ["", "abc", "a.b.c", "../x.y", "x".repeat(500) + ".y"]) expect(verifyAppView(KEY, t, NOW).kind).toBe("invalid");
  });
});
