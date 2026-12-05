import "server-only";

// "Ver no app" de um link compartilhado (/r/<token>/app). Quem recebeu o link entra com a
// própria conta (Google, Apple ou e-mail) e o servidor liga essa conta ao compartilhamento:
// a partir daí o dashboard aparece no app dela, sem ninguém criar login e senha por ela.
// É o mesmo registro do acesso pelo app (share_links.client_user_id): não ocupa usuário do
// plano, some quando o link é revogado ou expira e aparece em Acessos para quem compartilhou.
//
// Quem tem o link já vê o dashboard no navegador; ligar a conta não dá nada além disso.
// O primeiro que entra fica no próprio link; se o link for repassado e outra conta entrar,
// ela ganha um acesso só dela (com o nome dela), que quem compartilhou vê e pode tirar.

import { isShareToken, linkStatus } from "@/features/share/links";
import type { SessionUser } from "@/server/auth/session";
import { logActivity } from "@/server/history/log";
import { requestContext } from "@/server/http/request";
import { hitRateLimit } from "@/server/security/rate-limit";
import { createAdminSupabase } from "@/server/supabase/admin";
import { hashShareToken, newShareToken } from "./token";

export type ClaimProblem = "invalid" | "expired" | "revoked" | "unavailable" | "rate_limited";

export type ClaimPreview = { kind: "ok"; dashboardName: string; sharedBy: string } | { kind: ClaimProblem };

/** claimed: ligado agora; already: já estava; team: a pessoa é da equipe (já vê pelo app). */
export type ClaimResult = { kind: "claimed" | "already" | "team" } | { kind: ClaimProblem };

type LinkRow = {
  id: string;
  workspace_id: string;
  dashboard_id: string;
  hide_spend: boolean;
  expires_at: string | null;
  revoked_at: string | null;
  client_user_id: string | null;
  recipient_name: string | null;
  created_by: string | null;
};

type Admin = ReturnType<typeof createAdminSupabase>;

/** O link vivo deste token, de uma organização com plano ativo, e o dashboard dele. */
async function liveLink(admin: Admin, token: string): Promise<{ kind: "ok"; link: LinkRow; dashboardName: string; sharedBy: string } | { kind: ClaimProblem }> {
  if (!isShareToken(token)) return { kind: "invalid" };
  const { data: link, error } = await admin
    .from("share_links")
    .select("id, workspace_id, dashboard_id, hide_spend, expires_at, revoked_at, client_user_id, recipient_name, created_by")
    .eq("token_hash", hashShareToken(token))
    .maybeSingle();
  if (error) {
    console.error("[vyz] ver no app", error.message);
    return { kind: "unavailable" };
  }
  if (!link) return { kind: "invalid" };
  const status = linkStatus({ revokedAt: link.revoked_at, expiresAt: link.expires_at }, new Date());
  if (status !== "active") return { kind: status };
  const [dash, access, ws] = await Promise.all([
    admin.from("dashboards").select("name").eq("id", link.dashboard_id).eq("workspace_id", link.workspace_id).maybeSingle(),
    admin.from("workspace_access").select("has_access").eq("workspace_id", link.workspace_id).maybeSingle(),
    admin.from("workspaces").select("name").eq("id", link.workspace_id).maybeSingle(),
  ]);
  if (dash.error || access.error || ws.error) {
    console.error("[vyz] ver no app", dash.error?.message ?? access.error?.message ?? ws.error?.message);
    return { kind: "unavailable" };
  }
  if (!dash.data) return { kind: "invalid" };
  if (!access.data?.has_access) return { kind: "unavailable" };
  return { kind: "ok", link: link as LinkRow, dashboardName: dash.data.name, sharedBy: ws.data?.name ?? "" };
}

/** O que a página mostra antes de a pessoa entrar: de quem é e qual dashboard. Só leitura. */
export async function previewClaim(token: string): Promise<ClaimPreview> {
  const { ip } = await requestContext();
  if (!(await hitRateLimit("share_view_ip", ip))) return { kind: "rate_limited" };
  const found = await liveLink(createAdminSupabase(), token);
  return found.kind === "ok" ? { kind: "ok", dashboardName: found.dashboardName, sharedBy: found.sharedBy } : found;
}

/** A conta já está ligada a este dashboard (acesso vivo)? */
export async function hasClaimed(token: string, userId: string): Promise<boolean> {
  const admin = createAdminSupabase();
  const found = await liveLink(admin, token);
  if (found.kind !== "ok") return false;
  const { data } = await admin.from("share_links").select("id, expires_at, revoked_at").eq("dashboard_id", found.link.dashboard_id).eq("client_user_id", userId).is("revoked_at", null).limit(1).maybeSingle();
  return !!data && linkStatus({ revokedAt: data.revoked_at, expiresAt: data.expires_at }, new Date()) === "active";
}

/** Liga a conta de quem entrou ao compartilhamento deste link. */
export async function claimSharedDashboard(token: string, user: SessionUser): Promise<ClaimResult> {
  if (!(await hitRateLimit("client_access_user", user.id))) return { kind: "rate_limited" };
  const admin = createAdminSupabase({ actorId: user.id });
  const found = await liveLink(admin, token);
  if (found.kind !== "ok") return found;
  const { link } = found;
  const email = user.email?.trim().toLowerCase() || null;

  // quem é da equipe já vê o dashboard no app, pela organização
  const member = await admin.from("workspace_members").select("user_id").eq("workspace_id", link.workspace_id).eq("user_id", user.id).maybeSingle();
  if (member.error) return { kind: "unavailable" };
  if (member.data) return { kind: "team" };

  // uma pessoa, um acesso vivo por dashboard (índice share_links_client_unique)
  const mine = await admin.from("share_links").select("id, expires_at, revoked_at").eq("dashboard_id", link.dashboard_id).eq("client_user_id", user.id).is("revoked_at", null).limit(1).maybeSingle();
  if (mine.error) return { kind: "unavailable" };
  if (mine.data) {
    if (linkStatus({ revokedAt: mine.data.revoked_at, expiresAt: mine.data.expires_at }, new Date()) === "active") return { kind: "already" };
    // o acesso antigo desta pessoa expirou: sai, para o novo poder entrar
    const gone = await admin.from("share_links").update({ revoked_at: new Date().toISOString() }).eq("id", mine.data.id);
    if (gone.error) return { kind: "unavailable" };
  }

  const profile = await admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const personName = (profile.data?.full_name?.trim() || email?.split("@")[0] || "Cliente").slice(0, 80);

  let accessId: string | null = null;
  let derived = false;
  if (!link.client_user_id) {
    // o próprio link passa a ser o acesso desta pessoa (só se ninguém entrou antes, mesmo em corrida)
    const bound = await admin
      .from("share_links")
      .update({ client_user_id: user.id, client_email: email, ...(link.recipient_name ? {} : { recipient_name: personName }) })
      .eq("id", link.id)
      .is("client_user_id", null)
      .is("revoked_at", null)
      .select("id");
    if (bound.error) {
      console.error("[vyz] ver no app: ligar a conta", bound.error.message);
      return { kind: "unavailable" };
    }
    accessId = bound.data?.[0]?.id ?? null;
  }
  if (!accessId) {
    // o link já é de outra conta (foi repassado): esta ganha um acesso só dela, com as mesmas regras.
    // O token deste registro não sai para ninguém: ele serve só ao app.
    const { hash, hint } = newShareToken();
    const made = await admin
      .from("share_links")
      .insert({ workspace_id: link.workspace_id, dashboard_id: link.dashboard_id, token_hash: hash, token_hint: hint, hide_spend: link.hide_spend, expires_at: link.expires_at, created_by: link.created_by, recipient_name: personName, client_user_id: user.id, client_email: email })
      .select("id")
      .single();
    if (made.error || !made.data) {
      console.error("[vyz] ver no app: novo acesso", made.error?.message);
      return { kind: "unavailable" };
    }
    accessId = made.data.id;
    derived = true;
  }

  await logActivity({ workspaceId: link.workspace_id, event: "share_link.claimed", entityType: "share_link", entityId: accessId, metadata: { dashboard_id: link.dashboard_id, from_link: link.id, derived } });
  return { kind: "claimed" };
}
