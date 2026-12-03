// GET /api/v1/workspaces/:id/clients: os clientes do parceiro (workspaces do painel) com
// dashboards, pessoas com acesso e a situação pela última visita (usando, esfriando,
// parado, nunca abriu, sem acesso).

import { z } from "zod";
import type { ClientsResponse } from "@vyz/shared";
import { apiFailure, noOrganization } from "@/server/auth/api-errors";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { bearerWorkspace } from "@/server/auth/bearer-workspace";
import { loadPortfolio } from "@/server/projects/clients-api";

export async function GET(request: Request, ctx: RouteContext<"/api/v1/workspaces/[workspaceId]/clients">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { workspaceId } = await ctx.params;
  if (!z.uuid().safeParse(workspaceId).success) return apiError("validation", "Organização inválida.", 400);
  try {
    const ws = await bearerWorkspace(session, workspaceId);
    if (!ws || ws.workspace.id !== workspaceId) return noOrganization();
    const body: ClientsResponse = { clients: (await loadPortfolio(session.db, ws)).clients };
    return apiJson(body);
  } catch (err) {
    return apiFailure(err, "clientes", "Não foi possível carregar os clientes.");
  }
}
