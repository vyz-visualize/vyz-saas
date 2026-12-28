import "server-only";

// Cifragem AES-256-GCM no servidor para guardar o token do share_link do
// Portal do Cliente em whatsapp_recipients.portal_token_enc sem expor em claro.
// Usa WHATSAPP_PORTAL_TOKEN_SECRET se configurado, com fallback seguro derivado
// da SUPABASE_SERVICE_ROLE_KEY (já obrigatória no servidor).

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { serverEnv } from "@/server/env";

const PREFIX = "v1";

function deriveKey(secretOverride?: string): Buffer {
  const base = secretOverride ?? process.env.WHATSAPP_PORTAL_TOKEN_SECRET ?? serverEnv().SUPABASE_SERVICE_ROLE_KEY;
  return createHash("sha256").update(`vyz:whatsapp:portal-token:v1:${base}`).digest();
}

export function encryptPortalToken(token: string, secretOverride?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(secretOverride), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(":");
}

export function decryptPortalToken(encoded: string | null | undefined, secretOverride?: string): string | null {
  if (!encoded) return null;
  const parts = encoded.split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  try {
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");
    const decipher = createDecipheriv("aes-256-gcm", deriveKey(secretOverride), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
