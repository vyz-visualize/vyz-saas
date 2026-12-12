// Código de abertura do dashboard no app (/app/d/<código>). O app pede o código à
// API com a sessão da pessoa e abre a página do visual escolhido dentro dele; o
// código diz quem é a pessoa e qual dashboard, vale poucas horas e é assinado
// pelo servidor (HMAC-SHA256). Não guarda nada no banco: a cada abertura o
// servidor confere a assinatura, a validade e, de novo, se a pessoa ainda pode
// ver o dashboard. Só caracteres de URL (base64url e ponto).

import { createHmac, timingSafeEqual } from "node:crypto";

/** Validade do código: o app pede outro a cada vez que abre o dashboard. */
export const APP_VIEW_TTL_MS = 8 * 60 * 60 * 1000;

export type AppViewClaims = { userId: string; dashboardId: string; expiresAt: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sign = (key: Buffer, body: string) => createHmac("sha256", key).update(body).digest("base64url");

export function signAppView(key: Buffer, userId: string, dashboardId: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: userId, d: dashboardId, e: now + APP_VIEW_TTL_MS })).toString("base64url");
  return `${body}.${sign(key, body)}`;
}

export type AppViewCheck = { kind: "ok"; claims: AppViewClaims } | { kind: "invalid" | "expired" };

export function verifyAppView(key: Buffer, token: string, now = Date.now()): AppViewCheck {
  if (typeof token !== "string" || token.length > 400 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return { kind: "invalid" };
  const [body, mac] = token.split(".");
  const expected = Buffer.from(sign(key, body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { kind: "invalid" };
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { kind: "invalid" };
  }
  const { u, d, e } = (raw ?? {}) as { u?: unknown; d?: unknown; e?: unknown };
  if (typeof u !== "string" || typeof d !== "string" || typeof e !== "number" || !UUID.test(u) || !UUID.test(d)) return { kind: "invalid" };
  if (e <= now) return { kind: "expired" };
  return { kind: "ok", claims: { userId: u, dashboardId: d, expiresAt: e } };
}
