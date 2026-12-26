import "server-only";

import { authorize } from "@/server/auth/workspace";
import { createServerSupabase } from "@/server/supabase/server";

export type McpTokenDTO = {
  id: string;
  name: string;
  tokenPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export async function listMcpTokens(): Promise<McpTokenDTO[]> {
  const session = await authorize("admin", { access: false });
  const db = await createServerSupabase();
  const { data, error } = await db
    .from("workspace_mcp_tokens")
    .select("id, name, token_prefix, last_used_at, revoked_at, created_at")
    .eq("workspace_id", session.workspace.id)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    tokenPrefix: r.token_prefix,
    lastUsedAt: r.last_used_at,
    revokedAt: r.revoked_at,
    createdAt: r.created_at,
  }));
}
