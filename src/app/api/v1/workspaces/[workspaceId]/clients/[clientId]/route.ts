// GET /api/v1/workspaces/:id/clients/:clientId: um cliente do parceiro por dentro: os
// dashboards dele, quem tem acesso (link e app) e a linha do tempo das visitas (90 dias).

import { z } from "zod";
import type { ClientDetailResponse } from "@vyz/shared";
import { hasRole } from "@/features/workspace/session";
import { apiFailure, noOrganization } from "@/server/auth/api-errors";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { bearerWorkspace } from "@/server/auth/bearer-workspace";
import { loadPortfolio } from "@/server/projects/clients-api";
import { loadAccess } from "@/server/share/client-access";

export async function GET(request: Request, ctx: RouteContext<"/api/v1/workspaces/[workspaceId]/clients/[clientId]">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { workspaceId, clientId } = await ctx.params;
  if (!z.uuid().safeParse(workspaceId).success || !z.uuid().safeParse(clientId).success) return apiError("validation", "Cliente inválido.", 400);
  try {
    const ws = await bearerWorkspace(session, workspaceId);
    if (!ws || ws.workspace.id !== workspaceId) return noOrganization();
    const [portfolio, access] = await Promise.all([loadPortfolio(session.db, ws), loadAccess(session.db, ws, { projectId: clientId })]);
    const client = portfolio.clients.find((c) => c.id === clientId);
    if (!client) return apiError("project:not_found", "Cliente não encontrado.", 404);
    const body: ClientDetailResponse = {
      client,
      dashboards: portfolio.dashboards.filter((d) => d.projectId === clientId),
      people: access.people,
      timeline: access.timeline,
      canShare: hasRole(ws.role, "member") && ws.access.hasAccess,
    };
    return apiJson(body);
  } catch (err) {
    return apiFailure(err, "cliente", "Não foi possível carregar o cliente.");
  }
}
