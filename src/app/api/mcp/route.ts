import { NextResponse } from "next/server";
import { createMcpToolHandlers } from "@/server/mcp/executors";
import { handleMcpRequest, MCP_PROTOCOL_VERSION, MCP_SERVER_INFO, MCP_TOOLS } from "@/server/mcp/protocol";
import { authenticateMcpBearer } from "@/server/mcp/tokens";
import { createAdminSupabase } from "@/server/supabase/admin";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      server: MCP_SERVER_INFO,
      protocolVersion: MCP_PROTOCOL_VERSION,
      transport: "streamable-http",
      authentication: "Bearer vyz_mcp_<token>",
      tools: MCP_TOOLS.map((t) => t.name),
    },
    { headers: CORS_HEADERS },
  );
}

export async function POST(req: Request) {
  const db = createAdminSupabase();
  const authResult = await authenticateMcpBearer(req.headers.get("authorization"), async (tokenHash) => {
    const { data, error } = await db
      .from("workspace_mcp_tokens")
      .select("id, workspace_id, name, revoked_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();
    if (error || !data) return null;
    return {
      tokenId: data.id,
      workspaceId: data.workspace_id,
      name: data.name,
      revokedAt: data.revoked_at,
    };
  });

  if (!authResult.ok) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32001,
          message:
            authResult.reason === "revoked"
              ? "Token MCP revogado."
              : "Não autorizado: envie Authorization: Bearer vyz_mcp_... válido.",
        },
      },
      { status: 401, headers: CORS_HEADERS },
    );
  }

  void db
    .from("workspace_mcp_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", authResult.auth.tokenId);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: JSON inválido." } },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const response = await handleMcpRequest(body, {
    workspaceId: authResult.auth.workspaceId,
    handlers: createMcpToolHandlers(),
  });

  if (response === null) {
    return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }

  return NextResponse.json(response, { headers: CORS_HEADERS });
}
