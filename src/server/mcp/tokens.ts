import { createHash, randomBytes } from "node:crypto";

export const MCP_TOKEN_PREFIX = "vyz_mcp_";

/** Gera um token Bearer criptograficamente aleatório com prefixo vyz_mcp_. */
export function generateMcpToken(): { rawToken: string; tokenPrefix: string; tokenHash: string } {
  const secret = randomBytes(32).toString("base64url");
  const rawToken = `${MCP_TOKEN_PREFIX}${secret}`;
  return {
    rawToken,
    tokenPrefix: prefixOfMcpToken(rawToken),
    tokenHash: hashMcpToken(rawToken),
  };
}

/** SHA-256 hex do token bruto (é o que vai para workspace_mcp_tokens.token_hash). */
export function hashMcpToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/** Prefixo visível para identificação na tabela sem expor o segredo. */
export function prefixOfMcpToken(rawToken: string): string {
  return rawToken.slice(0, 16);
}

/** Extrai o token Bearer do cabeçalho Authorization; retorna null se ausente ou inválido. */
export function parseMcpBearer(authHeader: string | null | undefined): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) return null;
  const token = match[1];
  if (!token.startsWith(MCP_TOKEN_PREFIX) || token.length < MCP_TOKEN_PREFIX.length + 16) return null;
  return token;
}

export type VerifiedMcpToken = {
  tokenId: string;
  workspaceId: string;
  name: string;
};

/** Autentica o cabeçalho Authorization consultando o lookup injetado pelo hash SHA-256. */
export async function authenticateMcpBearer(
  authHeader: string | null | undefined,
  lookupByHash: (tokenHash: string) => Promise<(VerifiedMcpToken & { revokedAt: string | null }) | null>,
): Promise<{ ok: true; auth: VerifiedMcpToken } | { ok: false; reason: "missing" | "invalid" | "revoked" }> {
  const raw = parseMcpBearer(authHeader);
  if (!raw) return { ok: false, reason: authHeader ? "invalid" : "missing" };
  const hash = hashMcpToken(raw);
  const record = await lookupByHash(hash);
  if (!record) return { ok: false, reason: "invalid" };
  if (record.revokedAt) return { ok: false, reason: "revoked" };
  return {
    ok: true,
    auth: { tokenId: record.tokenId, workspaceId: record.workspaceId, name: record.name },
  };
}
