import "server-only";

import type { AgentAnswer } from "@/features/agent/engine/types";
import type { Json } from "@/lib/supabase/database.types";
import type { DB } from "@/server/supabase/server";

export type HistoryTurn = { role: "user" | "assistant"; content: string };

export type ExchangeMeta = {
  engine: "llm" | "local";
  model?: string | null;
  toolsUsed?: string[];
  inputTokens?: number | null;
  outputTokens?: number | null;
  cacheReadTokens?: number | null;
  latencyMs?: number | null;
};

/** Garante uma conversa existente (do usuário/workspace, via RLS) ou cria uma nova. */
export async function ensureConversation(
  db: DB,
  opts: { conversationId?: string | null; workspaceId: string; projectId?: string | null; userId: string; title: string },
): Promise<string | null> {
  try {
    if (opts.conversationId) {
      const { data } = await db
        .from("agent_conversations")
        .select("id")
        .eq("id", opts.conversationId)
        .eq("workspace_id", opts.workspaceId)
        .eq("user_id", opts.userId)
        .maybeSingle();
      if (data?.id) return data.id;
    }
    const cleanTitle = opts.title.trim().slice(0, 140) || "Nova conversa";
    const { data, error } = await db
      .from("agent_conversations")
      .insert({
        workspace_id: opts.workspaceId,
        project_id: opts.projectId ?? null,
        user_id: opts.userId,
        title: cleanTitle,
      })
      .select("id")
      .single();
    if (error) {
      console.warn("[vyz] agent_conversations insert falhou:", error.message);
      return null;
    }
    return data.id;
  } catch (err) {
    console.warn("[vyz] ensureConversation erro:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** Carrega as últimas mensagens da conversa para dar continuidade ao agente. */
export async function loadRecentHistory(db: DB, conversationId: string | null, limit = 8): Promise<HistoryTurn[]> {
  if (!conversationId) return [];
  try {
    const { data } = await db
      .from("agent_messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(limit);
    return (data ?? [])
      .reverse()
      .filter((r): r is { role: "user" | "assistant"; content: string } => r.role === "user" || r.role === "assistant");
  } catch (err) {
    console.warn("[vyz] loadRecentHistory erro:", err instanceof Error ? err.message : err);
    return [];
  }
}

/** Registra a pergunta do usuário e a resposta do VYZ em agent_messages (sem quebrar o chat se falhar). */
export async function recordExchange(
  db: DB,
  opts: {
    conversationId: string | null;
    workspaceId: string;
    userId: string;
    question: string;
    answer: AgentAnswer;
    meta: ExchangeMeta;
  },
): Promise<void> {
  if (!opts.conversationId) return;
  try {
    const replyJson = JSON.parse(
      JSON.stringify({
        text: opts.answer.text,
        card: opts.answer.card ?? null,
        chart: opts.answer.chart ?? null,
        dashboardId: opts.answer.target?.dashboardId ?? null,
        suggestions: opts.answer.suggestions ?? null,
        understood: opts.answer.understood,
      }),
    ) as Json;

    const { error } = await db.from("agent_messages").insert([
      {
        conversation_id: opts.conversationId,
        workspace_id: opts.workspaceId,
        user_id: opts.userId,
        role: "user",
        content: opts.question.slice(0, 20000),
      },
      {
        conversation_id: opts.conversationId,
        workspace_id: opts.workspaceId,
        user_id: opts.userId,
        role: "assistant",
        content: opts.answer.text.slice(0, 20000),
        reply: replyJson,
        tools_used: (opts.meta.toolsUsed ?? []) as unknown as Json,
        engine: opts.meta.engine,
        model: opts.meta.model ?? null,
        input_tokens: opts.meta.inputTokens ?? null,
        output_tokens: opts.meta.outputTokens ?? null,
        cache_read_tokens: opts.meta.cacheReadTokens ?? null,
        latency_ms: opts.meta.latencyMs ?? null,
      },
    ]);
    if (error) console.warn("[vyz] agent_messages insert falhou:", error.message);

    await db.from("agent_conversations").update({ updated_at: new Date().toISOString() }).eq("id", opts.conversationId);
  } catch (err) {
    console.warn("[vyz] recordExchange erro:", err instanceof Error ? err.message : err);
  }
}
