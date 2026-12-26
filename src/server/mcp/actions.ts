"use server";

import { revalidatePath } from "next/cache";
import { authorize } from "@/server/auth/workspace";
import { logActivity } from "@/server/history/log";
import { createServerSupabase } from "@/server/supabase/server";
import type { McpTokenDTO } from "./queries";
import { generateMcpToken } from "./tokens";

export type { McpTokenDTO };

export async function createMcpToken(input: { name: string }): Promise<{ ok: true; token: McpTokenDTO; rawToken: string } | { ok: false; error: string }> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) {
    return { ok: false, error: "Informe um nome entre 1 e 80 caracteres." };
  }

  const session = await authorize("admin", { access: false });
  const db = await createServerSupabase();
  const { rawToken, tokenPrefix, tokenHash } = generateMcpToken();

  const { data, error } = await db
    .from("workspace_mcp_tokens")
    .insert({
      workspace_id: session.workspace.id,
      name,
      token_prefix: tokenPrefix,
      token_hash: tokenHash,
      created_by: session.user.id,
    })
    .select("id, name, token_prefix, last_used_at, revoked_at, created_at")
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message ?? "Não foi possível criar o token MCP." };
  }

  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "mcp_token.created",
    entityType: "workspace_mcp_token",
    entityId: data.id,
    metadata: { name: data.name, tokenPrefix: data.token_prefix },
  });

  revalidatePath("/painel/configuracoes");
  return {
    ok: true,
    rawToken,
    token: {
      id: data.id,
      name: data.name,
      tokenPrefix: data.token_prefix,
      lastUsedAt: data.last_used_at,
      revokedAt: data.revoked_at,
      createdAt: data.created_at,
    },
  };
}

export async function revokeMcpToken(tokenId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await authorize("admin", { access: false });
  const db = await createServerSupabase();
  const { error } = await db
    .from("workspace_mcp_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", tokenId)
    .eq("workspace_id", session.workspace.id);

  if (error) return { ok: false, error: error.message };

  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "mcp_token.revoked",
    entityType: "workspace_mcp_token",
    entityId: tokenId,
  });

  revalidatePath("/painel/configuracoes");
  return { ok: true };
}
