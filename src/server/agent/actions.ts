"use server";

// Ação do servidor para o assistente VYZ no painel web: valida a sessão,
// decide entre o motor com IA (planos Padrão+ e teste grátis) e o motor local,
// salva o histórico no banco com RLS e devolve a resposta pronta para o drawer.

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { AgentAnswer } from "@/features/agent/engine";
import { authorize } from "@/server/auth/workspace";
import { appError, toActionError, type ActionResult } from "@/server/supabase/errors";
import { createServerSupabase } from "@/server/supabase/server";
import { answerAgent } from "./answer";
import {
  deleteConversation,
  listConversations,
  loadConversationMessages,
  type ConversationSummary,
  type StoredAgentMessage,
} from "./history";
import type { AgentFocus } from "./context";

const AskInput = z.object({
  question: z.string().trim().min(1).max(1000),
  focus: z.object({ dashboardId: z.string().uuid(), search: z.string().max(2000) }).optional(),
  openDashboardId: z.string().uuid().nullish(),
  conversationId: z.string().uuid().nullish(),
});

export type AskAgentOutput = {
  answer: AgentAnswer;
  conversationId: string | null;
  engine: "llm" | "local";
};

export async function askAgent(input: {
  question: string;
  focus?: AgentFocus;
  openDashboardId?: string;
  conversationId?: string | null;
}): Promise<ActionResult<AskAgentOutput>> {
  try {
    const parsed = AskInput.safeParse({
      ...input,
      openDashboardId: input.openDashboardId && /^[0-9a-f-]{36}$/.test(input.openDashboardId) ? input.openDashboardId : null,
    });
    if (!parsed.success) throw appError("validation", "Pergunta inválida.");

    const session = await authorize("viewer", { access: false });
    const db = await createServerSupabase();
    const data = await answerAgent({
      question: parsed.data.question,
      session,
      db,
      focus: parsed.data.focus,
      openDashboardId: parsed.data.openDashboardId,
      conversationId: parsed.data.conversationId,
    });
    return { ok: true, data };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

export type { ConversationSummary, StoredAgentMessage };

export async function listAgentConversations(): Promise<ActionResult<ConversationSummary[]>> {
  try {
    const session = await authorize("viewer", { access: false });
    const db = await createServerSupabase();
    const list = await listConversations(db, { workspaceId: session.workspace.id, userId: session.user.id });
    return { ok: true, data: list };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

export async function loadAgentConversation(conversationId: string): Promise<ActionResult<StoredAgentMessage[]>> {
  try {
    const id = z.string().uuid().safeParse(conversationId);
    if (!id.success) throw appError("validation", "Conversa inválida.");
    const session = await authorize("viewer", { access: false });
    const db = await createServerSupabase();
    const msgs = await loadConversationMessages(db, {
      conversationId: id.data,
      workspaceId: session.workspace.id,
      userId: session.user.id,
    });
    return { ok: true, data: msgs };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

export async function deleteAgentConversation(conversationId: string): Promise<ActionResult<{ deleted: boolean }>> {
  try {
    const id = z.string().uuid().safeParse(conversationId);
    if (!id.success) throw appError("validation", "Conversa inválida.");
    const session = await authorize("viewer", { access: false });
    const db = await createServerSupabase();
    const deleted = await deleteConversation(db, {
      conversationId: id.data,
      workspaceId: session.workspace.id,
      userId: session.user.id,
    });
    return { ok: true, data: { deleted } };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}
