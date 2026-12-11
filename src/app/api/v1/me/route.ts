// GET /api/v1/me: quem está logado, suas organizações (com plano e marca) e os
// dashboards que um parceiro compartilhou com este login (visão de cliente).
// Usado pelo app nativo logo depois do login.

import { isUnlimitedMemberLimit } from "@/features/pricing/entitlements";
import { publicAssetUrl } from "@/lib/supabase/storage";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { createWorkspaceFor } from "@/server/admin/user-admin";
import { settleTempPassword, sharedDashboardsFor } from "@/server/share/client-access";
import { createAdminSupabase } from "@/server/supabase/admin";

export async function GET(request: Request) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { db, userId } = session;
  const [profile, members, credits, shared, mustSetPassword] = await Promise.all([
    db.from("profiles").select("full_name, email, avatar_url, default_workspace_id").eq("id", userId).maybeSingle(),
    db.from("workspace_members").select("role, workspace:workspaces!inner(id, name, onboarding_step, brand_color, brand_logo_path)").eq("user_id", userId),
    db.from("credit_balances").select("balance").eq("user_id", userId).maybeSingle(),
    // falha aqui não derruba o login de quem tem organização
    sharedDashboardsFor(userId).catch((err) => {
      console.error("[vyz] api v1 me: compartilhados", err);
      return [];
    }),
    settleTempPassword(session),
  ]);
  // Login novo pelo app (ex.: Iniciar sessão com a Apple) sem organização e sem nada
  // compartilhado: cria a organização da pessoa, para o plano e as assinaturas
  // aparecerem já no primeiro acesso (revisão da Apple, diretriz 2.1(b)).
  if (!members.error && !members.data?.length && !shared.length) {
    try {
      await createWorkspaceFor(createAdminSupabase(), userId);
      const again = await db.from("workspace_members").select("role, workspace:workspaces!inner(id, name, onboarding_step, brand_color, brand_logo_path)").eq("user_id", userId);
      if (!again.error) members.data = again.data;
      const p = await db.from("profiles").select("full_name, email, avatar_url, default_workspace_id").eq("id", userId).maybeSingle();
      if (!p.error) profile.data = p.data;
    } catch (err) {
      console.error("[vyz] api v1 me: criar organização", err);
    }
  }
  const ids = (members.data ?? []).map((m) => m.workspace.id);
  const access = ids.length ? await db.from("workspace_access").select("workspace_id, plan_id, has_access, provider, interval, accounts_quantity, cancel_at_period_end, current_period_end, max_members, is_trial").in("workspace_id", ids) : { data: [] };
  return apiJson({
    user: { id: userId, email: profile.data?.email ?? session.email, fullName: profile.data?.full_name ?? "", avatarUrl: profile.data?.avatar_url ?? null },
    credits: credits.data?.balance ?? 0,
    defaultWorkspaceId: profile.data?.default_workspace_id ?? ids[0] ?? null,
    workspaces: (members.data ?? []).map((m) => {
      const a = access.data?.find((x) => x.workspace_id === m.workspace.id);
      // teste grátis: acesso sim, plano não (o app oferece a compra; a loja substitui o teste)
      const trial = !!a?.is_trial;
      const source = !a?.plan_id || trial ? null : a.provider === "app_store" || a.provider === "play_store" ? a.provider : "site";
      return {
        id: m.workspace.id,
        name: m.workspace.name,
        role: m.role,
        onboardingDone: m.workspace.onboarding_step === "done",
        plan: trial ? null : (a?.plan_id ?? null),
        hasAccess: !!a?.has_access,
        trial,
        planSource: source,
        period: trial ? null : a?.interval === "year" ? "anual" : a?.interval === "month" ? "mensal" : null,
        accounts: a?.accounts_quantity ?? 0,
        cancelAtPeriodEnd: !!a?.cancel_at_period_end,
        periodEnd: a?.current_period_end ?? null,
        maxMembers: a?.max_members ?? 1,
        // o limite que o banco aplica (max_members); sem plano, 1
        unlimitedMembers: !!a?.has_access && isUnlimitedMemberLimit(a?.max_members ?? 1),
        brand: { color: m.workspace.brand_color ?? null, logoUrl: publicAssetUrl(m.workspace.brand_logo_path) },
      };
    }),
    shared,
    mustSetPassword,
  });
}

/** PATCH /api/v1/me { defaultWorkspaceId }: troca o workspace aberto no app (e o padrão do site). */
export async function PATCH(request: Request) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const body = (await request.json().catch(() => null)) as { defaultWorkspaceId?: unknown } | null;
  const id = typeof body?.defaultWorkspaceId === "string" ? body.defaultWorkspaceId : "";
  const member = await session.db.from("workspace_members").select("workspace_id").eq("user_id", session.userId).eq("workspace_id", id).maybeSingle();
  if (!member.data) return apiError("workspace:not_found", "Organização não encontrada.", 404);
  const { error } = await session.db.from("profiles").update({ default_workspace_id: id }).eq("id", session.userId);
  if (error) return apiError("unknown", "Não foi possível trocar a organização.", 500);
  return apiJson({ ok: true });
}
