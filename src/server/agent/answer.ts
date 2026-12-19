import "server-only";

import { createEngine, type AgentAnswer, type AgentContext } from "@/features/agent/engine";
import type { Tier } from "@/features/pricing/entitlements";
import { localDate } from "@/features/sync/dates";
import type { WorkspaceSession } from "@/features/workspace/session";
import { AGENT_LLM } from "@/lib/flags";
import { claude } from "@/server/ai/claude";
import { logActivity } from "@/server/history/log";
import { hitRateLimit, type RateRule } from "@/server/security/rate-limit";
import type { DB } from "@/server/supabase/server";
import { loadAgentContext, type AgentFocus } from "./context";
import { ensureConversation, loadRecentHistory, recordExchange } from "./history";
import { runLlmEngine } from "./llm-engine";

const localEngine = createEngine();

/** Planos elegíveis ao VYZ com IA: Padrão (pro), Avançado, Personalizado ou teste grátis ativo. */
export function canUseAgentAi(tier: Tier | null | undefined, isTrial: boolean): boolean {
  if (isTrial) return true;
  return tier === "pro" || tier === "avancado" || tier === "personalizado";
}

/** Regras de cota (por hora e por dia) conforme o plano (teste grátis usa as cotas do Padrão/Pro). */
export function quotaRulesFor(tier: Tier | null | undefined, isTrial: boolean): { hour: RateRule; day: RateRule } | null {
  if (!canUseAgentAi(tier, isTrial)) return null;
  if (tier === "personalizado") return { hour: "agent_ai_personalizado_hour", day: "agent_ai_personalizado_day" };
  if (tier === "avancado") return { hour: "agent_ai_avancado_hour", day: "agent_ai_avancado_day" };
  return { hour: "agent_ai_pro_hour", day: "agent_ai_pro_day" };
}

export type QuotaChecker = (rule: RateRule, subject: string) => Promise<boolean>;

export async function checkAgentQuota(
  tier: Tier | null | undefined,
  isTrial: boolean,
  userId: string,
  check: QuotaChecker = hitRateLimit,
): Promise<{ allowed: boolean; reason?: "ineligible" | "hour" | "day" }> {
  const rules = quotaRulesFor(tier, isTrial);
  if (!rules) return { allowed: false, reason: "ineligible" };
  if (!(await check(rules.hour, userId))) return { allowed: false, reason: "hour" };
  if (!(await check(rules.day, userId))) return { allowed: false, reason: "day" };
  return { allowed: true };
}

const isLlmFlagEnabled = () => AGENT_LLM && process.env.AGENT_LLM !== "false";

export type AnswerAgentInput = {
  question: string;
  session: WorkspaceSession;
  db: DB;
  focus?: AgentFocus;
  openDashboardId?: string | null;
  conversationId?: string | null;
  hideSpend?: boolean;
  /** Permite sobrescrever em testes. */
  deps?: {
    checkQuota?: QuotaChecker;
    runLlm?: typeof runLlmEngine;
    loadContext?: typeof loadAgentContext;
    hasAiKey?: () => boolean;
    persistHistory?: boolean;
  };
};

export type AnswerAgentResult = {
  answer: AgentAnswer;
  conversationId: string | null;
  engine: "llm" | "local";
};

function withQuotaNotice(a: AgentAnswer, reason: "hour" | "day"): AgentAnswer {
  const note =
    reason === "hour"
      ? "Você atingiu o limite de perguntas com IA desta hora; respondi pelo modo rápido e a cota renova na próxima hora."
      : "Você atingiu o limite diário de perguntas com IA do seu plano; respondi pelo modo rápido e a cota renova amanhã.";
  const text = `${a.text}\n\n_${note}_`;
  return { ...a, text, spoken: `${a.spoken}. ${note}` };
}

/**
 * Orquestrador central do Assistente VYZ (usado pelo site e pelo app /api/v1/agent).
 * - Planos elegíveis (Pro+, ou teste grátis ativo) com flag ligada e cota disponível usam o Claude com ferramentas de leitura.
 * - Ações locais simples de interface (tema/navegação) respondem na hora sem custo de IA.
 * - Em qualquer erro, falta de chave, plano Básico ou cota esgotada, cai de forma segura no LocalEngine.
 * - Persiste a troca em agent_conversations / agent_messages (com RLS do usuário).
 */
export async function answerAgent(input: AnswerAgentInput): Promise<AnswerAgentResult> {
  const t0 = Date.now();
  const now = new Date();
  const { session, db, question } = input;
  const loadCtx = input.deps?.loadContext ?? loadAgentContext;
  const persist = input.deps?.persistHistory !== false;

  const ctx: AgentContext = await loadCtx(now, input.focus, { session, db }, input.openDashboardId);

  const conversationId = persist
    ? await ensureConversation(db, {
        conversationId: input.conversationId,
        workspaceId: session.workspace.id,
        projectId: session.currentProjectId,
        userId: session.user.id,
        title: question,
      })
    : (input.conversationId ?? null);

  // Comandos de tema (claro/escuro) resolvem instantaneamente sem custo de IA.
  const localCandidate = await localEngine.ask(question, ctx);
  if (localCandidate.action?.type === "theme") {
    if (persist) {
      await recordExchange(db, {
        conversationId,
        workspaceId: session.workspace.id,
        userId: session.user.id,
        question,
        answer: localCandidate,
        meta: { engine: "local", latencyMs: Date.now() - t0 },
      });
    }
    return { answer: localCandidate, conversationId, engine: "local" };
  }

  const hasKey = input.deps?.hasAiKey ? input.deps.hasAiKey() : !!claude();
  const eligible = isLlmFlagEnabled() && hasKey && canUseAgentAi(session.access.tier, Boolean(session.access.trial));

  let finalAnswer: AgentAnswer = localCandidate;
  let engine: "llm" | "local" = "local";
  let meta: {
    model?: string;
    toolsUsed?: string[];
    inputTokens?: number;
    outputTokens?: number;
    cacheReadTokens?: number;
    latencyMs: number;
  } = { latencyMs: Date.now() - t0 };

  if (eligible) {
    const quota = await checkAgentQuota(session.access.tier, Boolean(session.access.trial), session.user.id, input.deps?.checkQuota);
    if (!quota.allowed && (quota.reason === "hour" || quota.reason === "day")) {
      finalAnswer = withQuotaNotice(localCandidate, quota.reason);
    } else if (quota.allowed) {
      try {
        const history = persist ? await loadRecentHistory(db, conversationId, 8) : [];
        const runner = input.deps?.runLlm ?? runLlmEngine;
        const llmRes = await runner({
          question,
          ctx,
          history,
          toolCtx: {
            db,
            workspaceId: session.workspace.id,
            userId: session.user.id,
            timezone: session.workspace.timezone,
            today: localDate(now, session.workspace.timezone),
            projectId: session.currentProjectId,
            dashboardId: input.openDashboardId ?? input.focus?.dashboardId ?? null,
            hideSpend: input.hideSpend,
          },
        });
        finalAnswer = llmRes.answer;
        engine = "llm";
        meta = {
          model: llmRes.model,
          toolsUsed: llmRes.toolsUsed,
          inputTokens: llmRes.inputTokens,
          outputTokens: llmRes.outputTokens,
          cacheReadTokens: llmRes.cacheReadTokens,
          latencyMs: llmRes.latencyMs,
        };
      } catch (err) {
        console.warn("[vyz] llm-engine falhou, voltando ao LocalEngine:", err instanceof Error ? err.message : err);
        finalAnswer = localCandidate;
        engine = "local";
        meta = { latencyMs: Date.now() - t0 };
      }
    }
  }

  if (persist) {
    await recordExchange(db, {
      conversationId,
      workspaceId: session.workspace.id,
      userId: session.user.id,
      question,
      answer: finalAnswer,
      meta: { engine, ...meta },
    });
  }

  try {
    await logActivity({
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      event: "agent.consulted",
      metadata: {
        engine,
        ...(input.focus ? { focus: JSON.parse(JSON.stringify(input.focus)) } : {}),
      },
    });
  } catch {
    // registro de atividade não deve derrubar a resposta
  }

  return { answer: finalAnswer, conversationId, engine };
}
