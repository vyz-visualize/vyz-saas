// /api/v1/workspaces/:id/dashboards (RLS do usuário).
//   GET   dashboards da organização, com o cliente de cada um, quantas pessoas têm acesso
//         e a última visita.
//   POST  { name, objective, visual, projectId, accountIds } cria um dashboard pelo app:
//         as páginas saem das contas escolhidas, como no assistente do site, e as regras
//         de plano (limite, visual liberado) são as mesmas, conferidas de novo no banco.

import { z } from "zod";
import type { CreateDashboardResponse, DashboardsResponse } from "@vyz/shared";
import { allowedPages, settingsToDb } from "@/features/dashboards/model";
import { composedId, composePages, OBJECTIVES, VISUALS, type ObjectiveId, type VisualId } from "@/features/templates/dashboards/composed";
import { hasRole } from "@/features/workspace/session";
import { apiFailure, noOrganization } from "@/server/auth/api-errors";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { bearerWorkspace } from "@/server/auth/bearer-workspace";
import { insertDashboard, sourcesFor, templateFor } from "@/server/dashboards/create";
import { logActivity } from "@/server/history/log";
import { loadPortfolio } from "@/server/projects/clients-api";
import { appError, unwrap } from "@/server/supabase/errors";

export async function GET(request: Request, ctx: RouteContext<"/api/v1/workspaces/[workspaceId]/dashboards">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { workspaceId } = await ctx.params;
  if (!z.uuid().safeParse(workspaceId).success) return apiError("validation", "Organização inválida.", 400);
  try {
    const ws = await bearerWorkspace(session, workspaceId);
    if (!ws || ws.workspace.id !== workspaceId) return noOrganization();
    const body: DashboardsResponse = { dashboards: (await loadPortfolio(session.db, ws)).dashboards.slice(0, 100), canCreate: hasRole(ws.role, "member") && ws.access.hasAccess };
    return apiJson(body);
  } catch (err) {
    return apiFailure(err, "dashboards", "Não foi possível carregar os dashboards.");
  }
}

const Input = z.object({
  name: z.string().trim().min(1).max(80),
  objective: z.enum(OBJECTIVES.map((o) => o.id) as [ObjectiveId, ...ObjectiveId[]]),
  visual: z.enum(VISUALS.map((v) => v.id) as [VisualId, ...VisualId[]]),
  projectId: z.uuid().nullable(),
  accountIds: z.array(z.uuid()).max(30),
});

export async function POST(request: Request, ctx: RouteContext<"/api/v1/workspaces/[workspaceId]/dashboards">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { workspaceId } = await ctx.params;
  const parsed = Input.safeParse(await request.json().catch(() => null));
  if (!z.uuid().safeParse(workspaceId).success || !parsed.success) return apiError("validation", "Confira o nome, o objetivo e o visual.", 400);
  const input = parsed.data;
  try {
    const ws = await bearerWorkspace(session, workspaceId);
    if (!ws || ws.workspace.id !== workspaceId) return noOrganization();
    if (!hasRole(ws.role, "member")) throw appError("forbidden", "Seu acesso é só de leitura.");
    if (!ws.access.hasAccess) throw appError("plan:inactive");
    const t = templateFor(composedId(input.visual, input.objective), ws);
    const accountIds = await sourcesFor(session.db, ws, t, input.accountIds);
    // as contas dizem as páginas (Meta, Google, GA4, orgânico); sem conta, o básico de exemplo
    const accounts = accountIds.length ? (unwrap(await session.db.from("ad_accounts").select("id, platform_id, project_id").in("id", accountIds)) ?? []) : [];
    const pages = allowedPages(t, ws.access.entitlements?.pages ?? "base", composePages([...new Set(accounts.map((a) => a.platform_id))]));
    if (pages.length === 0) throw appError("dashboard:no_pages");
    const project = input.projectId ? ws.projects?.find((p) => p.id === input.projectId) : null;
    if (input.projectId && !project) throw appError("project:not_found");
    const id = await insertDashboard(session.db, ws, {
      templateId: t.id,
      name: input.name,
      client: project?.name ?? "",
      pages,
      accountIds,
      settings: settingsToDb({ goal: 0, budget: 0, period: "30d", customDays: 14, attribution: "7c1v" }, null),
      projectId: input.projectId,
    });
    await logActivity({ workspaceId, actorId: session.userId, event: "dashboard.created", entityType: "dashboard", entityId: id, metadata: { template: t.id, pages, accounts: accountIds.length, from: "app" } });
    const body: CreateDashboardResponse = { id };
    return apiJson(body, 201);
  } catch (err) {
    return apiFailure(err, "criar dashboard", "Não foi possível criar o dashboard agora. Tente de novo.");
  }
}
