import "server-only";

// Acesso do cliente pelo app. Quem contrata o VYZ (o parceiro) compartilha um dashboard
// com uma pessoa e, com o e-mail dela, gera o login do app na mesma hora. O registro é o
// mesmo do link do navegador (share_links): um por pessoa, com client_user_id dizendo quem
// abre pelo app. Por isso as visitas do app caem em share_visits (aba Acessos) e revogar o
// link tira o acesso dos dois lados.
//
// O cliente não é membro da organização: não gasta usuário do plano e não tem política de
// leitura em nenhuma tabela. Aqui o servidor confere o compartilhamento (vivo, não expirado,
// organização com plano ativo) e só então lê o dashboard com a chave de serviço, como no
// link público (src/server/share/public.ts).
//
// Senha provisória: a conta nova nasce com uma senha que o parceiro vê uma vez. Para ela
// não virar porta de entrada (o parceiro sabe a senha de uma conta com o e-mail do cliente):
//   1. o app pede uma senha nova no primeiro acesso (mustSetPassword);
//   2. se a pessoa entrar com Google ou Apple antes disso, a provisória é trocada por uma
//      aleatória na hora (settleTempPassword);
//   3. provisória que ninguém usou em 7 dias também é trocada (expireTempPasswords, no cron).

import { randomBytes, randomInt } from "node:crypto";
import type { ApiClientPerson, ApiClientVisit, GrantAccessResponse, SharedDashboard } from "@vyz/shared";
import { summarizeClientActivity, type ClientActivity, type ClientLink, type ClientVisit, type VisitDevice } from "@/features/projects/client-activity";
import { linkStatus } from "@/features/share/links";
import { PAGES } from "@/features/templates/pages";
import type { PageId } from "@/features/templates/types";
import { hasRole, type WorkspaceSession } from "@/features/workspace/session";
import { publicAssetUrl } from "@/lib/supabase/storage";
import type { BearerSession } from "@/server/auth/bearer";
import { logActivity } from "@/server/history/log";
import { appOrigin } from "@/server/http/request";
import { hitRateLimit } from "@/server/security/rate-limit";
import { createAdminSupabase } from "@/server/supabase/admin";
import { appError, unwrap } from "@/server/supabase/errors";
import type { DB } from "@/server/supabase/server";
import { newShareToken } from "./token";

const DAY = 86_400_000;
const WINDOW_DAYS = 90;
/** Dias que a senha provisória vale sem ninguém entrar. */
export const TEMP_PASSWORD_DAYS = 7;

// ---- visão de cliente -------------------------------------------------------------------------

export type ClientGrant = { linkId: string; workspaceId: string; dashboardId: string; hideSpend: boolean; createdBy: string | null };

type GrantRow = { id: string; workspace_id: string; dashboard_id: string; hide_spend: boolean; expires_at: string | null; revoked_at: string | null; created_by: string | null };

const GRANT_COLUMNS = "id, workspace_id, dashboard_id, hide_spend, expires_at, revoked_at, created_by";

/** Compartilhamentos vivos de uma pessoa, só de organizações com plano ativo. */
async function liveGrants(admin: DB, userId: string, dashboardId?: string): Promise<GrantRow[]> {
  let q = admin.from("share_links").select(GRANT_COLUMNS).eq("client_user_id", userId).is("revoked_at", null);
  if (dashboardId) q = q.eq("dashboard_id", dashboardId);
  const rows = (unwrap(await q.order("created_at", { ascending: false }).limit(100)) ?? []) as GrantRow[];
  const now = new Date();
  const live = rows.filter((r) => linkStatus({ revokedAt: r.revoked_at, expiresAt: r.expires_at }, now) === "active");
  if (!live.length) return [];
  const access = unwrap(await admin.from("workspace_access").select("workspace_id, has_access").in("workspace_id", [...new Set(live.map((r) => r.workspace_id))])) ?? [];
  const paid = new Set(access.filter((a) => a.has_access).map((a) => a.workspace_id));
  return live.filter((r) => paid.has(r.workspace_id));
}

const toGrant = (r: GrantRow): ClientGrant => ({ linkId: r.id, workspaceId: r.workspace_id, dashboardId: r.dashboard_id, hideSpend: r.hide_spend, createdBy: r.created_by });

/** O acesso desta pessoa a este dashboard, ou null. Quem chama lê depois com a chave de serviço. */
export async function clientGrantFor(userId: string, dashboardId: string): Promise<ClientGrant | null> {
  const [row] = await liveGrants(createAdminSupabase(), userId, dashboardId);
  return row ? toGrant(row) : null;
}

export async function clientGrants(userId: string): Promise<ClientGrant[]> {
  return (await liveGrants(createAdminSupabase(), userId)).map(toGrant);
}

/** Os dashboards compartilhados com a pessoa, com o nome e a marca de quem compartilhou. */
export async function sharedDashboardsFor(userId: string): Promise<SharedDashboard[]> {
  const admin = createAdminSupabase();
  const grants = await liveGrants(admin, userId);
  if (!grants.length) return [];
  const wsIds = [...new Set(grants.map((g) => g.workspace_id))];
  const [dashboards, workspaces, access] = await Promise.all([
    admin
      .from("dashboards")
      .select("id, name, client_name, project_id, brand_color, brand_logo_path, hide_vyz_brand")
      .in(
        "id",
        grants.map((g) => g.dashboard_id),
      )
      .then(unwrap),
    admin.from("workspaces").select("id, name, brand_color, brand_logo_path").in("id", wsIds).then(unwrap),
    admin.from("workspace_access").select("workspace_id, white_label, hide_vyz_brand_effective").in("workspace_id", wsIds).then(unwrap),
  ]);
  const projectIds = [...new Set((dashboards ?? []).map((d) => d.project_id).filter((p): p is string => !!p))];
  const projects = projectIds.length ? (unwrap(await admin.from("projects").select("id, logo_path").in("id", projectIds)) ?? []) : [];
  return grants.flatMap((g): SharedDashboard[] => {
    const d = dashboards?.find((x) => x.id === g.dashboard_id);
    const w = workspaces?.find((x) => x.id === g.workspace_id);
    if (!d || !w) return [];
    const a = access?.find((x) => x.workspace_id === g.workspace_id);
    const whiteLabel = !!a?.white_label;
    const project = projects.find((p) => p.id === d.project_id);
    // mesma regra do link público: logo do dashboard, senão a do cliente, senão a da organização; cor só deste dashboard e esconder a VYZ, no Personalizado
    return [
      {
        accessId: g.id,
        dashboardId: d.id,
        name: d.name,
        clientName: d.client_name,
        sharedBy: w.name,
        brand: { color: (whiteLabel && d.brand_color) || w.brand_color || null, logoUrl: publicAssetUrl(d.brand_logo_path || project?.logo_path || w.brand_logo_path), hideVyz: !!a?.hide_vyz_brand_effective || (whiteLabel && !!d.hide_vyz_brand) },
        hideSpend: g.hide_spend,
      },
    ];
  });
}

// ---- quem tem acesso (lado do parceiro) --------------------------------------------------------

const pageName = (id: string) => PAGES[id as PageId]?.name ?? id;

type LinkRow = {
  id: string;
  dashboard_id: string;
  recipient_name: string | null;
  token_hint: string;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  hide_spend: boolean;
  client_user_id: string | null;
  client_email: string | null;
  created_by: string | null;
  dashboard: { name: string; project_id: string | null } | null;
};

const LINK_SELECT =
  "id, dashboard_id, recipient_name, token_hint, created_at, expires_at, revoked_at, hide_spend, client_user_id, client_email, created_by, dashboard:dashboards!share_links_workspace_id_dashboard_id_fkey!inner(name, project_id)";

export type AccessView = { people: ApiClientPerson[]; timeline: ApiClientVisit[]; summary: ClientActivity };

/**
 * Pessoas com acesso e as visitas delas (90 dias), de um dashboard ou de um cliente inteiro,
 * com o RLS de quem pede (cada membro só vê os dashboards que acessa).
 */
export async function loadAccess(db: DB, ws: WorkspaceSession, scope: { dashboardId: string } | { projectId: string }): Promise<AccessView> {
  const now = new Date();
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY).toISOString();
  let links = db.from("share_links").select(LINK_SELECT).eq("workspace_id", ws.workspace.id);
  let visits = db.from("share_visits").select("id, share_link_id, dashboard_id, started_at, last_seen_at, seconds, pages, device").eq("workspace_id", ws.workspace.id).gte("started_at", since);
  if ("dashboardId" in scope) {
    links = links.eq("dashboard_id", scope.dashboardId);
    visits = visits.eq("dashboard_id", scope.dashboardId);
  } else {
    links = links.eq("dashboard.project_id", scope.projectId);
    visits = visits.eq("project_id", scope.projectId);
  }
  const [linkRows, visitRows] = await Promise.all([links.order("created_at", { ascending: false }).limit(300).then(unwrap), visits.order("started_at", { ascending: false }).limit(2000).then(unwrap)]);
  const rows = (linkRows ?? []) as unknown as LinkRow[];
  const clientLinks: ClientLink[] = rows.map((l) => ({
    id: l.id,
    dashboardId: l.dashboard_id,
    dashboardName: l.dashboard?.name ?? "Dashboard",
    recipientName: l.recipient_name,
    tokenHint: l.token_hint,
    createdAt: l.created_at,
    expiresAt: l.expires_at,
    revokedAt: l.revoked_at,
  }));
  const clientVisits: ClientVisit[] = (visitRows ?? []).map((v) => ({
    id: v.id,
    linkId: v.share_link_id,
    dashboardId: v.dashboard_id,
    startedAt: v.started_at,
    lastSeenAt: v.last_seen_at,
    seconds: v.seconds,
    pages: v.pages.map(pageName),
    device: (v.device as VisitDevice | null) ?? null,
  }));
  const summary = summarizeClientActivity(clientLinks, clientVisits, now);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const isAdmin = hasRole(ws.role, "admin");
  const people = summary.people.map((p): ApiClientPerson => {
    const l = byId.get(p.linkId)!;
    return {
      accessId: p.linkId,
      name: p.name,
      email: l.client_email,
      app: !!l.client_user_id,
      dashboardId: l.dashboard_id,
      dashboardName: p.dashboardName,
      state: p.linkState,
      hideSpend: l.hide_spend,
      lastVisitAt: p.lastVisitAt,
      visits30: p.visits30,
      seconds30: p.seconds30,
      status: p.status,
      canRevoke: p.linkState !== "revoked" && (isAdmin || l.created_by === ws.user.id),
    };
  });
  return { people, timeline: summary.timeline, summary };
}

// ---- gerar o acesso -----------------------------------------------------------------------------

// sem i, l e o (confundem com 1 e 0 quando a pessoa digita)
const LETTERS = "abcdefghjkmnpqrstuvwxyz";

/** Senha provisória fácil de ditar: "Vyz-kmtwqa-4821" (maiúscula, minúsculas, números e sinal). */
export function tempPassword(): string {
  const letters = Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  const digits = String(randomInt(10_000)).padStart(4, "0");
  return `Vyz-${letters}-${digits}`;
}

const Email = /^[^\s@]{1,64}@[^\s@]{1,180}\.[^\s@]{2,24}$/;

export type GrantInput = { dashboardId: string; name: string; email: string | null; hideSpend: boolean };

/**
 * Compartilha o dashboard com uma pessoa (member). Sem e-mail: só o link do navegador. Com
 * e-mail: a pessoa ganha o login do app (conta nova com senha provisória) ou, se já tem conta
 * no VYZ, o dashboard aparece no app dela. O link e a senha saem daqui uma única vez.
 */
export async function grantClientAccess(session: BearerSession, ws: WorkspaceSession, input: GrantInput): Promise<Omit<GrantAccessResponse, "stores">> {
  if (!hasRole(ws.role, "member")) throw appError("forbidden", "Seu acesso é só de leitura: peça a um editor para compartilhar.");
  if (!ws.access.hasAccess) throw appError("plan:inactive");
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) throw appError("validation", "Diga para quem é o acesso.", { name: "Diga para quem é o acesso." });
  const email = input.email?.trim().toLowerCase() || null;
  if (email && !Email.test(email)) throw appError("validation", "Confira o e-mail.", { email: "Confira o e-mail." });
  if (!(await hitRateLimit("client_access_user", session.userId))) throw appError("rate_limited");

  // o RLS de quem pede decide se ele vê este dashboard
  const dashboard = unwrap(await session.db.from("dashboards").select("id, name").eq("id", input.dashboardId).eq("workspace_id", ws.workspace.id).maybeSingle());
  if (!dashboard) throw appError("dashboard:not_found");
  // dados de exemplo não saem para o cliente: primeiro uma conta ligada
  const sources = unwrap(await session.db.from("dashboard_sources").select("account:ad_accounts!dashboard_sources_workspace_id_ad_account_id_fkey(is_enabled)").eq("dashboard_id", dashboard.id)) ?? [];
  if (!sources.some((s) => s.account?.is_enabled)) throw appError("dashboard:sample_only");

  const admin = createAdminSupabase({ actorId: session.userId });
  let clientUserId: string | null = null;
  let password: string | null = null;
  let created = false;
  if (email) {
    if (email === session.email?.toLowerCase()) throw appError("validation", "Este é o seu próprio e-mail.", { email: "Este é o seu próprio e-mail." });
    const existing = unwrap(await admin.from("profiles").select("id").eq("email", email).limit(1).maybeSingle());
    if (existing) {
      clientUserId = existing.id;
      const member = unwrap(await admin.from("workspace_members").select("user_id").eq("workspace_id", ws.workspace.id).eq("user_id", existing.id).maybeSingle());
      if (member) throw appError("conflict", "Essa pessoa já é da sua equipe e já vê este dashboard.", { email: "Essa pessoa já é da sua equipe." });
      const already = unwrap(await admin.from("share_links").select("id").eq("dashboard_id", dashboard.id).eq("client_user_id", existing.id).is("revoked_at", null).limit(1).maybeSingle());
      if (already) throw appError("conflict", "Essa pessoa já tem acesso a este dashboard.", { email: "Essa pessoa já tem acesso." });
    } else {
      password = tempPassword();
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: name },
        app_metadata: { temp_password: true, provisioned_by: ws.workspace.id },
      });
      if (error || !data.user) {
        console.error("[vyz] acesso do cliente: criar login", error?.message);
        throw appError("unknown", "Não foi possível criar o login agora. Tente de novo.");
      }
      clientUserId = data.user.id;
      created = true;
    }
  }

  const { token, hash, hint } = newShareToken();
  try {
    // o link nasce com a sessão de quem pede: valem o RLS (member cria) e os gatilhos de plano
    const row = unwrap(
      await session.db
        .from("share_links")
        .insert({ workspace_id: ws.workspace.id, dashboard_id: dashboard.id, token_hash: hash, token_hint: hint, hide_spend: input.hideSpend, expires_at: null, created_by: session.userId, recipient_name: name })
        .select("id")
        .single(),
    );
    if (!row) throw appError("unknown");
    if (clientUserId) {
      const { error } = await admin.from("share_links").update({ client_user_id: clientUserId, client_email: email }).eq("id", row.id);
      if (error) {
        await admin.from("share_links").update({ revoked_at: new Date().toISOString() }).eq("id", row.id);
        throw appError("unknown", "Não foi possível liberar o acesso no app. Tente de novo.");
      }
    }
    await logActivity({ workspaceId: ws.workspace.id, actorId: session.userId, event: "share_link.created", entityType: "share_link", entityId: row.id, metadata: { dashboard_id: dashboard.id, hide_spend: input.hideSpend, named: true, app: !!clientUserId, new_account: created } });
    return {
      person: {
        accessId: row.id,
        name,
        email,
        app: !!clientUserId,
        dashboardId: dashboard.id,
        dashboardName: dashboard.name,
        state: "active",
        hideSpend: input.hideSpend,
        lastVisitAt: null,
        visits30: 0,
        seconds30: 0,
        status: "nunca_abriu",
        canRevoke: true,
      },
      url: `${await appOrigin()}/r/${token}`,
      login: email ? { email, password, existingAccount: !created } : null,
    };
  } catch (err) {
    // a conta criada só para este acesso não fica solta
    if (created && clientUserId) await admin.auth.admin.deleteUser(clientUserId).catch(() => {});
    throw err;
  }
}

/** Tira o acesso (quem criou ou um admin; o RLS decide). Revogado não volta: vale para o link e para o app. */
export async function revokeClientAccess(session: BearerSession, ws: WorkspaceSession, accessId: string): Promise<void> {
  const rows = unwrap(await session.db.from("share_links").update({ revoked_at: new Date().toISOString() }).eq("id", accessId).eq("workspace_id", ws.workspace.id).is("revoked_at", null).select("id")) ?? [];
  if (rows.length === 0) throw appError("forbidden", "Só quem criou o acesso ou um admin pode tirar. Acessos já tirados ficam assim.");
  await logActivity({ workspaceId: ws.workspace.id, actorId: session.userId, event: "share_link.revoked", entityType: "share_link", entityId: accessId });
}

// ---- senha provisória ---------------------------------------------------------------------------

const randomPassword = () => randomBytes(32).toString("base64url");

/**
 * Chamado quando o app pergunta quem está logado. Com a senha provisória ainda valendo:
 * quem entrou com Google ou Apple não precisa dela, então ela é trocada por uma aleatória
 * (o parceiro que a gerou deixa de conhecê-la). Devolve se o app deve pedir uma senha nova.
 */
export async function settleTempPassword(session: BearerSession): Promise<boolean> {
  if (!session.tempPassword) return false;
  if (session.signInMethod !== "oauth") return true;
  const { error } = await createAdminSupabase({ actorId: session.userId }).auth.admin.updateUserById(session.userId, { password: randomPassword(), app_metadata: { temp_password: false } });
  if (error) console.error("[vyz] senha provisória: trocar", error.message);
  return false;
}

/** A própria pessoa define a senha no lugar da provisória (primeiro acesso do cliente). */
export async function replaceTempPassword(session: BearerSession, password: string): Promise<void> {
  if (!session.tempPassword) throw appError("forbidden", "Para trocar a senha, use Esqueci a senha na tela de entrada.");
  const { error } = await createAdminSupabase({ actorId: session.userId }).auth.admin.updateUserById(session.userId, { password, app_metadata: { temp_password: false } });
  if (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "weak_password") throw appError("validation", "Escolha uma senha mais forte.", { password: "Escolha uma senha mais forte." });
    if (code === "same_password") throw appError("validation", "A senha nova precisa ser diferente da provisória.", { password: "Use uma senha diferente da provisória." });
    console.error("[vyz] senha provisória: definir", error.message);
    throw appError("unknown", "Não foi possível salvar a senha agora. Tente de novo.");
  }
}

/** Cron diário: provisória que ninguém trocou depois de TEMP_PASSWORD_DAYS vira aleatória. */
export async function expireTempPasswords(now = new Date()): Promise<number> {
  const admin = createAdminSupabase();
  // janela de 3 dias depois do prazo: um dia de cron perdido não deixa passar
  const from = new Date(now.getTime() - (TEMP_PASSWORD_DAYS + 3) * DAY).toISOString();
  const to = new Date(now.getTime() - TEMP_PASSWORD_DAYS * DAY).toISOString();
  const { data, error } = await admin.from("share_links").select("client_user_id").not("client_user_id", "is", null).gte("created_at", from).lte("created_at", to).limit(500);
  if (error) {
    console.error("[vyz] senha provisória: vencidas", error.message);
    return 0;
  }
  let rotated = 0;
  for (const userId of new Set((data ?? []).map((r) => r.client_user_id).filter((id): id is string => !!id))) {
    const { data: found } = await admin.auth.admin.getUserById(userId);
    if (found.user?.app_metadata?.temp_password !== true) continue;
    const { error: e } = await admin.auth.admin.updateUserById(userId, { password: randomPassword(), app_metadata: { temp_password: false } });
    if (e) console.error("[vyz] senha provisória: vencer", e.message);
    else rotated++;
  }
  return rotated;
}
