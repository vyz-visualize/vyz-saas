// POST /api/v1/agent: o VYZ no app. Usa o mesmo orquestrador do site
// (VYZ com IA nos planos elegíveis + teste grátis, com fallback seguro para o
// motor local e histórico salvo no banco com RLS). Mantém o contrato AgentReply
// para funcionar imediatamente no app já publicado nas lojas.

import { z } from "zod";
import type { AgentAnswer } from "@/features/agent/engine";
import { SUGGESTIONS } from "@/features/agent/engine/local";
import { answerAgent } from "@/server/agent/answer";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { bearerWorkspace } from "@/server/auth/bearer-workspace";

export const maxDuration = 60;

const Input = z.object({
  question: z.string().trim().max(500),
  workspaceId: z.uuid().nullish(),
  /** Pergunta feita dentro de um dashboard, com o recorte aberto (ex.: "campanha=123"). */
  dashboardId: z.uuid().nullish(),
  search: z.string().max(2000).nullish(),
  /** ID opcional da conversa para continuidade e histórico. */
  conversationId: z.uuid().nullish(),
});

/** Sugestões que fazem sentido no app (sem trocar tema). */
const APP_SUGGESTIONS = [...SUGGESTIONS.filter((s) => !/modo|tema/i.test(s)), "Qual cliente teve o melhor ROAS?", "Quantas vendas esse mês?"];

function forApp(a: AgentAnswer) {
  const suggestions = a.suggestions?.filter((s) => !/modo|tema/i.test(s));
  return {
    text: a.text,
    card: a.card ?? null,
    chart: a.chart ?? null,
    dashboardId: a.target?.dashboardId ?? null,
    suggestions: suggestions?.length ? suggestions : null,
    understood: a.understood,
  };
}

export async function GET(request: Request) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  return apiJson({ suggestions: APP_SUGGESTIONS });
}

export async function POST(request: Request) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const parsed = Input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("validation", "Pergunta inválida.", 400);
  const { question, workspaceId, dashboardId, search, conversationId } = parsed.data;
  try {
    const ws = await bearerWorkspace(session, workspaceId);
    if (!ws) return apiError("workspace:not_found", "Organização não encontrada.", 404);
    const focus = dashboardId ? { dashboardId, search: search ?? "" } : undefined;
    const result = await answerAgent({
      question,
      session: ws,
      db: session.db,
      focus,
      openDashboardId: dashboardId,
      conversationId,
    });
    return apiJson({ answer: forApp(result.answer), conversationId: result.conversationId });
  } catch (err) {
    console.error("[vyz] api v1 agent", err);
    return apiError("unknown", "O VYZ não conseguiu responder agora. Tente de novo.", 500);
  }
}
