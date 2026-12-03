// GET /api/v1/workspaces/:id/dashboard-options: o que a pessoa escolhe ao criar um
// dashboard pelo app: objetivo, visual (os de plano acima vêm travados), cliente e as
// contas ativas que podem alimentar o dashboard, com o uso e o limite do plano.

import { z } from "zod";
import type { DashboardOptionsResponse } from "@vyz/shared";
import { PLATFORMS } from "@/features/accounts/platforms";
import { canUse, ENTITLEMENTS } from "@/features/pricing/entitlements";
import { OBJECTIVES, VISUALS } from "@/features/templates/dashboards/composed";
import { REAL_DATA_PLATFORMS } from "@/features/templates/live";
import { apiFailure, noOrganization } from "@/server/auth/api-errors";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { bearerWorkspace } from "@/server/auth/bearer-workspace";
import { unwrap } from "@/server/supabase/errors";

export async function GET(request: Request, ctx: RouteContext<"/api/v1/workspaces/[workspaceId]/dashboard-options">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { workspaceId } = await ctx.params;
  if (!z.uuid().safeParse(workspaceId).success) return apiError("validation", "Organização inválida.", 400);
  try {
    const ws = await bearerWorkspace(session, workspaceId);
    if (!ws || ws.workspace.id !== workspaceId) return noOrganization();
    const tier = ws.access.tier ?? "base";
    const accounts = unwrap(await session.db.from("ad_accounts").select("id, name, platform_id, business_name, project_id").eq("workspace_id", workspaceId).eq("is_enabled", true).order("name").limit(300)) ?? [];
    const body: DashboardOptionsResponse = {
      used: ws.usage.dashboards,
      limit: (ws.access.entitlements ?? ENTITLEMENTS[tier]).maxDashboards,
      objectives: OBJECTIVES.map((o) => ({ id: o.id, label: o.label, hint: o.hint })),
      visuals: VISUALS.map((v) => ({ id: v.id, name: v.name, description: v.forWhom ?? v.description, locked: !canUse(tier, v.tier) })),
      clients: (ws.projects ?? []).map((p) => ({ id: p.id, name: p.name })),
      accounts: accounts
        .filter((a) => REAL_DATA_PLATFORMS.includes(a.platform_id))
        .map((a) => ({ id: a.id, name: a.name, platform: a.platform_id, platformLabel: PLATFORMS[a.platform_id as keyof typeof PLATFORMS]?.name ?? a.platform_id, projectId: a.project_id, businessName: a.business_name })),
    };
    return apiJson(body);
  } catch (err) {
    return apiFailure(err, "opções do dashboard", "Não foi possível carregar as opções.");
  }
}
