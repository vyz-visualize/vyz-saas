import { z } from "zod";

export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SERVER_INFO = {
  name: "vyzualize-mcp",
  version: "1.0.0",
} as const;

export type JsonRpcId = string | number | null;

export type JsonRpcRequest = {
  jsonrpc: "2.0";
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
};

export type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: JsonRpcId; result: unknown }
  | { jsonrpc: "2.0"; id: JsonRpcId; error: { code: number; message: string; data?: unknown } };

export type McpToolDefinition = {
  name: "list_dashboards" | "get_dashboard_kpis" | "list_creatives" | "list_alerts";
  description: string;
  inputSchema: Record<string, unknown>;
};

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "list_dashboards",
    description: "Lista todos os dashboards do workspace autenticado no Vyzualize (somente leitura).",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Quantidade máxima de dashboards (padrão: 50)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_dashboard_kpis",
    description: "Retorna os KPIs agregados (investimento, impressões, cliques, CTR, conversões, receita, CPA, ROAS) de um dashboard do workspace.",
    inputSchema: {
      type: "object",
      properties: {
        dashboard_id: { type: "string", format: "uuid", description: "ID (UUID) do dashboard." },
        days: { type: "integer", minimum: 1, maximum: 365, description: "Janela em dias (padrão: 30)." },
      },
      required: ["dashboard_id"],
      additionalProperties: false,
    },
  },
  {
    name: "list_creatives",
    description: "Lista criativos do workspace ou de um dashboard específico com Hook Rate, Hold Rate e status de Fadiga Criativa.",
    inputSchema: {
      type: "object",
      properties: {
        dashboard_id: { type: "string", format: "uuid", description: "ID opcional do dashboard para filtrar contas." },
        days: { type: "integer", minimum: 1, maximum: 90, description: "Janela em dias (padrão: 30)." },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "Máximo de criativos (padrão: 20)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "list_alerts",
    description: "Lista alertas ativos ou recentes de tracking e performance do workspace autenticado.",
    inputSchema: {
      type: "object",
      properties: {
        only_open: { type: "boolean", description: "Se true, retorna apenas alertas ainda abertos (padrão: true)." },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Máximo de alertas (padrão: 25)." },
      },
      additionalProperties: false,
    },
  },
] as const;

export type McpToolHandlers = {
  list_dashboards: (workspaceId: string, args: { limit: number }) => Promise<unknown>;
  get_dashboard_kpis: (workspaceId: string, args: { dashboard_id: string; days: number }) => Promise<unknown>;
  list_creatives: (workspaceId: string, args: { dashboard_id?: string; days: number; limit: number }) => Promise<unknown>;
  list_alerts: (workspaceId: string, args: { only_open: boolean; limit: number }) => Promise<unknown>;
};

const listDashboardsArgs = z.object({
  limit: z.number().int().min(1).max(100).default(50),
});

const getDashboardKpisArgs = z.object({
  dashboard_id: z.string().uuid("dashboard_id deve ser um UUID válido"),
  days: z.number().int().min(1).max(365).default(30),
});

const listCreativesArgs = z.object({
  dashboard_id: z.string().uuid("dashboard_id deve ser um UUID válido").optional(),
  days: z.number().int().min(1).max(90).default(30),
  limit: z.number().int().min(1).max(50).default(20),
});

const listAlertsArgs = z.object({
  only_open: z.boolean().default(true),
  limit: z.number().int().min(1).max(100).default(25),
});

function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: data !== undefined ? { code, message, data } : { code, message } };
}

export async function handleMcpRequest(
  rawBody: unknown,
  ctx: { workspaceId: string; handlers: McpToolHandlers },
): Promise<JsonRpcResponse | null> {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return rpcError(null, -32600, "Invalid Request: corpo JSON-RPC 2.0 esperado.");
  }

  const req = rawBody as Partial<JsonRpcRequest>;
  const id: JsonRpcId = req.id !== undefined ? req.id : null;

  if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return rpcError(id, -32600, "Invalid Request: jsonrpc='2.0' e method são obrigatórios.");
  }

  if (req.method === "notifications/initialized" || req.method.startsWith("notifications/")) {
    return null;
  }

  if (req.method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: MCP_SERVER_INFO,
        instructions:
          "Servidor MCP oficial do Vyzualize (somente leitura). Todas as consultas são restritas ao workspace autenticado pelo token Bearer.",
      },
    };
  }

  if (req.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (req.method === "tools/call") {
    const params = req.params ?? {};
    const name = typeof params.name === "string" ? params.name : "";
    const rawArgs = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Record<string, unknown>;

    try {
      let data: unknown;
      if (name === "list_dashboards") {
        const parsed = listDashboardsArgs.safeParse(rawArgs);
        if (!parsed.success) return rpcError(id, -32602, "Argumentos inválidos para list_dashboards", parsed.error.flatten());
        data = await ctx.handlers.list_dashboards(ctx.workspaceId, parsed.data);
      } else if (name === "get_dashboard_kpis") {
        const parsed = getDashboardKpisArgs.safeParse(rawArgs);
        if (!parsed.success) return rpcError(id, -32602, "Argumentos inválidos para get_dashboard_kpis", parsed.error.flatten());
        data = await ctx.handlers.get_dashboard_kpis(ctx.workspaceId, parsed.data);
      } else if (name === "list_creatives") {
        const parsed = listCreativesArgs.safeParse(rawArgs);
        if (!parsed.success) return rpcError(id, -32602, "Argumentos inválidos para list_creatives", parsed.error.flatten());
        data = await ctx.handlers.list_creatives(ctx.workspaceId, parsed.data);
      } else if (name === "list_alerts") {
        const parsed = listAlertsArgs.safeParse(rawArgs);
        if (!parsed.success) return rpcError(id, -32602, "Argumentos inválidos para list_alerts", parsed.error.flatten());
        data = await ctx.handlers.list_alerts(ctx.workspaceId, parsed.data);
      } else {
        return rpcError(id, -32601, `Ferramenta MCP não encontrada: ${name}`);
      }

      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          structuredContent: data,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro interno ao executar ferramenta MCP.";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: message }],
        },
      };
    }
  }

  return rpcError(id, -32601, `Método não suportado: ${req.method}`);
}
