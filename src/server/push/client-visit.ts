import "server-only";

// Aviso "o cliente abriu o dashboard": quando alguém abre um compartilhamento (pelo link
// do navegador ou pelo app), quem compartilhou recebe um push. Um aviso por dia por pessoa
// (claim_share_visit_notice marca o dia no banco), e só para quem deixou esse tipo ligado.

import { quietToday } from "@/features/notifications/prefs";
import { localDate } from "@/features/sync/dates";
import { createAdminSupabase } from "@/server/supabase/admin";
import { loadPrefs } from "./preferences";
import { pushConfigured, sendPushToUser } from "./send";

const TIME_ZONE = "America/Sao_Paulo";

export async function notifyClientVisit(linkId: string, now = new Date()): Promise<void> {
  try {
    const cfg = pushConfigured();
    if (!cfg.ios && !cfg.android) return;
    const admin = createAdminSupabase();
    const { data: link } = await admin
      .from("share_links")
      .select("id, created_by, recipient_name, token_hint, dashboard_id, client_notified_on, dashboard:dashboards!share_links_workspace_id_dashboard_id_fkey(name, project_id)")
      .eq("id", linkId)
      .maybeSingle();
    if (!link?.created_by) return;
    const today = localDate(now, TIME_ZONE);
    if (link.client_notified_on && link.client_notified_on >= today) return;
    const { data: first } = await admin.rpc("claim_share_visit_notice", { p_link_id: linkId, p_day: today });
    if (first !== true) return;
    const prefs = await loadPrefs(admin, link.created_by);
    if (!prefs.clientActivity || prefs.mutedDashboardIds.includes(link.dashboard_id) || quietToday(prefs, now, TIME_ZONE)) return;
    const who = link.recipient_name?.trim() || "Um cliente";
    await sendPushToUser(link.created_by, {
      title: `${who} abriu o dashboard`,
      body: `${link.dashboard?.name ?? "Dashboard"}: veja quando e quanto tempo em Clientes.`,
      data: { screen: "cliente", dashboardId: link.dashboard_id, ...(link.dashboard?.project_id ? { clientId: link.dashboard.project_id } : {}) },
    });
  } catch (err) {
    console.error("[vyz] aviso de visita", err);
  }
}
