// GET /api/v1/workspaces/:id/insights?periodo=7d: as análises automáticas de
// todos os dashboards live do workspace (feed "Destaques" do app) e o pulso de
// cada um (a soma vira a carteira do Início). `coverage` diz quantos dashboards
// entraram e quantos existem.

import { z } from "zod";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { loadWorkspaceInsights, PULSE_MAX } from "@/server/insights/load";

const Period = z.enum(["7d", "30d", "mes"]).catch("7d");

export async function GET(request: Request, ctx: RouteContext<"/api/v1/workspaces/[workspaceId]/insights">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { workspaceId } = await ctx.params;
  if (!z.uuid().safeParse(workspaceId).success) return apiError("validation", "Workspace inválido.", 400);
  const period = Period.parse(new URL(request.url).searchParams.get("periodo") ?? "7d");
  try {
    const [{ insights, pulse, total }, dashboards, projects] = await Promise.all([
      loadWorkspaceInsights(session.db, workspaceId, period, PULSE_MAX),
      session.db.from("dashboards").select("id, project_id").eq("workspace_id", workspaceId).limit(200),
      session.db.from("projects").select("id, name").eq("workspace_id", workspaceId).limit(500),
    ]);
    // cada destaque e cada pulso diz de qual cliente é (a central do app agrupa por cliente)
    const projectOf = new Map((dashboards.data ?? []).map((d) => [d.id, d.project_id]));
    const nameOf = new Map((projects.data ?? []).map((p) => [p.id, p.name]));
    const client = (dashboardId: string) => {
      const projectId = projectOf.get(dashboardId) ?? null;
      return { projectId, projectName: projectId ? (nameOf.get(projectId) ?? null) : null };
    };
    return apiJson({ period, insights: insights.map((i) => ({ ...i, ...client(i.dashboardId) })), pulse: pulse.map((p) => ({ ...p, ...client(p.id) })), coverage: { dashboards: Math.min(total, PULSE_MAX), total } });
  } catch (err) {
    console.error("[vyz] api v1 insights", err);
    return apiError("unknown", "Não foi possível carregar as análises.", 500);
  }
}
