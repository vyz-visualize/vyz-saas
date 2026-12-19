import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import {
  alertasRastreamentoTool,
  anunciosCriativosTool,
  campanhasRankingTool,
  insightsAutomaticosTool,
  listarDashboardsEContasTool,
  metasDoDashboardTool,
  segmentacoesTool,
  serieDiariaTool,
  termosDeBuscaTool,
  totaisPeriodoTool,
} from "./queries";
import type { AgentTool, ToolContext } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const AGENT_TOOLS: readonly AgentTool<any>[] = [
  listarDashboardsEContasTool,
  totaisPeriodoTool,
  campanhasRankingTool,
  serieDiariaTool,
  anunciosCriativosTool,
  segmentacoesTool,
  termosDeBuscaTool,
  alertasRastreamentoTool,
  insightsAutomaticosTool,
  metasDoDashboardTool,
];

const TOOL_MAP = new Map(AGENT_TOOLS.map((t) => [t.name, t]));

/** Definições no formato esperado pela API de mensagens da Anthropic. */
export function anthropicTools(): Anthropic.Tool[] {
  return AGENT_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.jsonSchema,
  }));
}

export type ToolExecutionResult = { ok: true; data: unknown } | { ok: false; error: string };

/** Valida entrada com zod e executa a ferramenta usando o contexto confiável (RLS + workspaceId). */
export async function executeAgentTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolExecutionResult> {
  const tool = TOOL_MAP.get(name);
  if (!tool) return { ok: false, error: `Ferramenta desconhecida: ${name}` };
  const parsed = tool.inputSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return { ok: false, error: `Parâmetros inválidos para ${name}: ${parsed.error.issues.map((i) => i.message).join("; ")}` };
  }
  try {
    const data = await tool.run(parsed.data, ctx);
    return { ok: true, data };
  } catch (err) {
    console.warn(`[vyz] ferramenta ${name} falhou:`, err instanceof Error ? err.message : err);
    return { ok: false, error: "Não foi possível consultar esses dados agora." };
  }
}
