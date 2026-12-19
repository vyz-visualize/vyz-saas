import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { AgentAnswer, AgentContext } from "@/features/agent/engine/types";
import { claude, CLAUDE_MODEL } from "@/server/ai/claude";
import type { HistoryTurn } from "./history";
import { AGENT_SYSTEM_PROMPT, buildSessionContextMessage } from "./prompt";
import { anthropicTools, executeAgentTool } from "./tools/registry";
import type { ToolContext } from "./tools/types";

/** Limite de rodadas de ferramentas por pergunta para manter boa latência no app e no site. */
export const MAX_TOOL_ROUNDS = 4;

const LlmReplySchema = z.object({
  text: z.string().trim().min(1).max(6000),
  card: z
    .object({
      label: z.string().trim().min(1).max(80),
      value: z.string().trim().min(1).max(80),
      delta: z
        .object({
          text: z.string().trim().min(1).max(80),
          good: z.boolean().nullable(),
        })
        .nullish(),
      note: z.string().trim().max(160).nullish(),
      hint: z.string().trim().max(120).nullish(),
    })
    .nullish(),
  chart: z
    .object({
      title: z.string().trim().min(1).max(100),
      items: z
        .array(
          z.object({
            label: z.string().trim().min(1).max(80),
            value: z.number(),
            display: z.string().trim().min(1).max(60),
          }),
        )
        .min(1)
        .max(6),
    })
    .nullish(),
  dashboardId: z.string().uuid().nullish(),
  suggestions: z.array(z.string().trim().min(1).max(120)).max(4).nullish(),
  understood: z.boolean().default(true),
});

export type LlmRunResult = {
  answer: AgentAnswer;
  model: string;
  toolsUsed: string[];
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  latencyMs: number;
};

const stripMarkdown = (s: string) => s.replace(/\*\*/g, "");

/** Extrai JSON mesmo quando o modelo envolve em bloco markdown ou texto curto. */
export function parseLlmAnswer(rawText: string, validDashboardIds: Set<string>): AgentAnswer {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed)?.[1] ?? trimmed;
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  const candidate = start >= 0 && end > start ? fenced.slice(start, end + 1) : fenced;

  try {
    const parsed = LlmReplySchema.safeParse(JSON.parse(candidate));
    if (parsed.success) {
      const d = parsed.data;
      const validDash = d.dashboardId && validDashboardIds.has(d.dashboardId) ? d.dashboardId : undefined;
      return {
        text: d.text,
        spoken: stripMarkdown(d.text),
        card: d.card
          ? {
              label: d.card.label,
              value: d.card.value,
              delta: d.card.delta ?? undefined,
              note: d.card.note ?? undefined,
              hint: d.card.hint ?? undefined,
            }
          : undefined,
        chart: d.chart ? { title: d.chart.title, items: d.chart.items } : undefined,
        target: validDash ? { dashboardId: validDash, metric: "spend" } : undefined,
        suggestions: d.suggestions?.length ? d.suggestions : undefined,
        understood: d.understood,
      };
    }
  } catch {
    // cai no texto simples abaixo
  }

  const fallbackText = trimmed || "Não consegui montar a análise agora. Tente reformular a pergunta.";
  return {
    text: fallbackText,
    spoken: stripMarkdown(fallbackText),
    understood: !!trimmed,
  };
}

export type RunLlmOptions = {
  question: string;
  ctx: AgentContext;
  toolCtx: ToolContext;
  history?: HistoryTurn[];
  client?: Anthropic | null;
  model?: string;
};

/** Executa o loop de ferramentas no Claude e devolve a resposta validada + telemetria. */
export async function runLlmEngine(opts: RunLlmOptions): Promise<LlmRunResult> {
  const ai = opts.client !== undefined ? opts.client : claude();
  if (!ai) throw new Error("CLAUDE_API_KEY ausente");

  const t0 = Date.now();
  const tools = anthropicTools();
  const model = opts.model ?? CLAUDE_MODEL;
  const sessionNote = buildSessionContextMessage(opts.ctx, {
    timezone: opts.toolCtx.timezone,
    hideSpend: opts.toolCtx.hideSpend,
    openDashboardId: opts.toolCtx.dashboardId,
  });

  const messages: Anthropic.MessageParam[] = [
    ...(opts.history ?? []).slice(-8).map((h) => ({ role: h.role, content: h.content }) satisfies Anthropic.MessageParam),
    {
      role: "user",
      content: `<contexto_sessao>\n${sessionNote}\n</contexto_sessao>\n\n<pergunta_usuario>\n${opts.question}\n</pergunta_usuario>`,
    },
  ];

  const toolsUsed: string[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let usedModel = model;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const isLastRound = round === MAX_TOOL_ROUNDS;
    const response = await ai.messages.create({
      model,
      max_tokens: 1800,
      system: [{ type: "text", text: AGENT_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      tools: isLastRound ? undefined : tools,
      messages,
    });

    usedModel = response.model || model;
    inputTokens += response.usage?.input_tokens ?? 0;
    outputTokens += response.usage?.output_tokens ?? 0;
    cacheReadTokens += response.usage?.cache_read_input_tokens ?? 0;

    const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (response.stop_reason !== "tool_use" || toolUses.length === 0 || isLastRound) {
      const text = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n");
      const validIds = new Set(opts.ctx.dashboards.map((d) => d.dashboardId));
      return {
        answer: parseLlmAnswer(text, validIds),
        model: usedModel,
        toolsUsed,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        latencyMs: Date.now() - t0,
      };
    }

    messages.push({ role: "assistant", content: response.content });

    const results: Anthropic.ToolResultBlockParam[] = await Promise.all(
      toolUses.map(async (tu) => {
        toolsUsed.push(tu.name);
        const res = await executeAgentTool(tu.name, tu.input, opts.toolCtx);
        return {
          type: "tool_result",
          tool_use_id: tu.id,
          is_error: !res.ok,
          content: JSON.stringify(res.ok ? res.data : { error: res.error }).slice(0, 24000),
        };
      }),
    );

    messages.push({ role: "user", content: results });
  }

  throw new Error("Limite de rodadas do agente excedido");
}
