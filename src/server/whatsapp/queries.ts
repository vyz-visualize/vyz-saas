import "server-only";

// Dados da página WhatsApp do painel: a inscrição do usuário no workspace
// aberto, as últimas mensagens e a lista de destinatários (clientes e equipe)
// com uso/limites do plano e catálogo de espaços/dashboards.

import { allowedWhatsappReportKinds, type WhatsappLimitEvaluation } from "@/features/whatsapp/rules";
import type { ReportKind } from "@/features/whatsapp/templates";
import type { WorkspaceSession } from "@/features/workspace/session";
import { isMockWhatsapp } from "@/server/env";
import { createAdminSupabase } from "@/server/supabase/admin";
import { createServerSupabase } from "@/server/supabase/server";
import { listWorkspaceRecipients, type RecipientView } from "./recipients";

export type WhatsappMessageView = { id: string; direction: string; kind: string; status: string; body: string | null; error: string | null; createdAt: string };
export type WhatsappPageData = {
  subscription: {
    phone: string;
    verified: boolean;
    reports: string[];
    paused: boolean;
    audioSummary: boolean;
    optedOut: boolean;
    optedInAt: string | null;
  } | null;
  allowedReports: ReportKind[];
  messages: WhatsappMessageView[];
  simulated: boolean;
  canManageRecipients: boolean;
  recipients: RecipientView[];
  limit: WhatsappLimitEvaluation;
  projects: { id: string; name: string }[];
  dashboards: { id: string; name: string; projectId: string | null }[];
};

export async function getWhatsappData(session: WorkspaceSession): Promise<WhatsappPageData> {
  const supabase = await createServerSupabase();
  const [{ data: sub }, recipientsData] = await Promise.all([
    supabase.from("whatsapp_subscriptions").select("*").eq("workspace_id", session.workspace.id).eq("user_id", session.user.id).maybeSingle(),
    listWorkspaceRecipients(createAdminSupabase(), session),
  ]);
  const { data: messages } = sub
    ? await supabase.from("whatsapp_messages").select("id, direction, kind, status, body, error, created_at").eq("subscription_id", sub.id).order("created_at", { ascending: false }).limit(15)
    : { data: [] };
  return {
    subscription: sub
      ? {
          phone: sub.phone,
          verified: !!sub.verified_at,
          reports: sub.reports,
          paused: sub.paused,
          audioSummary: !!sub.audio_summary,
          optedOut: !!sub.opted_out_at,
          optedInAt: sub.opted_in_at,
        }
      : null,
    allowedReports: session.access.hasAccess ? allowedWhatsappReportKinds(session.access.tier) : [],
    messages: (messages ?? []).map((m) => ({ id: m.id, direction: m.direction, kind: m.kind, status: m.status, body: m.body, error: m.error, createdAt: m.created_at })),
    simulated: isMockWhatsapp(),
    canManageRecipients: recipientsData.canManage,
    recipients: recipientsData.recipients,
    limit: recipientsData.limit,
    projects: recipientsData.projects,
    dashboards: recipientsData.dashboards,
  };
}
