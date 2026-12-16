"use server";

// Ações do rastreamento: "Verificar agora" (1 vez a cada 15 min por organização) e a opção
// do dashboard de mostrar o selo também no modo Apresentar e no link do cliente.

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { TRACKING_LIMITS } from "@/features/tracking/config";
import { cooldownLeft } from "@/features/tracking/reconcile";
import { authorize } from "@/server/auth/workspace";
import { logActivity } from "@/server/history/log";
import { createAdminSupabase } from "@/server/supabase/admin";
import { appError, toActionError, unwrap, type ActionResult } from "@/server/supabase/errors";
import { createServerSupabase } from "@/server/supabase/server";
import { checkWorkspaceTracking, type CheckSummary } from "./check";

const Id = z.uuid();

/** Roda a verificação da organização agora (member). Recusa se a última manual foi há menos de 15 min. */
export async function checkTrackingNow(): Promise<ActionResult<CheckSummary>> {
  try {
    const session = await authorize("member", { access: false });
    const admin = createAdminSupabase({ actorId: session.user.id });
    const { data: last, error } = await admin.from("tracking_checks").select("last_manual_at").eq("workspace_id", session.workspace.id).maybeSingle();
    if (error) throw appError("validation", "A verificação de rastreamento ainda não está disponível neste ambiente.");
    const wait = cooldownLeft(last?.last_manual_at ?? null, new Date(), TRACKING_LIMITS.manualCooldownMinutes);
    if (wait > 0) throw appError("validation", `A última verificação foi há pouco. Tente de novo em ${wait} min.`);
    const summary = await checkWorkspaceTracking(session.workspace.id, { db: admin, manual: true });
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "tracking.checked", metadata: { ...summary } });
    refresh();
    return { ok: true, data: summary };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

/** Liga ou desliga o selo no modo Apresentar e no link do cliente deste dashboard (member). */
export async function setTrackingVisibleToClient(dashboardId: string, show: boolean): Promise<ActionResult> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const session = await authorize("member", { access: false });
    const db = await createServerSupabase();
    unwrap(await db.from("dashboards").update({ show_tracking_alerts: show }).eq("id", dashboardId).select("id").single());
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: show ? "dashboard.tracking_shown" : "dashboard.tracking_hidden", entityType: "dashboard", entityId: dashboardId });
    refresh();
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}
