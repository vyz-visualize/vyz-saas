// /api/v1/dashboards/:id/access: quem tem acesso a um dashboard (parceiro).
//   GET   pessoas com acesso (link do navegador e, com login, o app), com a última visita.
//   POST  { name, email?, hideSpend? } compartilha com uma pessoa. Com e-mail, gera o login
//         do app: conta nova com senha provisória, ou o dashboard entra no app de quem já
//         tem conta. O link e a senha aparecem só nesta resposta.

import { z } from "zod";
import type { DashboardAccessResponse, GrantAccessResponse } from "@vyz/shared";
import { hasRole } from "@/features/workspace/session";
import { storeLinks } from "@/lib/store-links";
import { apiFailure, noOrganization } from "@/server/auth/api-errors";
import { apiJson, bearerSession, unauthorized, apiError, type BearerSession } from "@/server/auth/bearer";
import { bearerWorkspace } from "@/server/auth/bearer-workspace";
import { grantClientAccess, loadAccess } from "@/server/share/client-access";

const Input = z.object({ name: z.string().max(200), email: z.string().max(254).nullish(), hideSpend: z.boolean().optional() });

/** A organização do dashboard, na sessão de quem pede (o RLS diz se a pessoa o vê). */
async function workspaceOf(session: BearerSession, dashboardId: string) {
  const { data } = await session.db.from("dashboards").select("workspace_id").eq("id", dashboardId).maybeSingle();
  if (!data) return null;
  const ws = await bearerWorkspace(session, data.workspace_id);
  return ws && ws.workspace.id === data.workspace_id ? ws : null;
}

export async function GET(request: Request, ctx: RouteContext<"/api/v1/dashboards/[id]/access">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return apiError("validation", "Dashboard inválido.", 400);
  try {
    const ws = await workspaceOf(session, id);
    if (!ws) return noOrganization();
    const { people } = await loadAccess(session.db, ws, { dashboardId: id });
    const body: DashboardAccessResponse = { people, canShare: hasRole(ws.role, "member") && ws.access.hasAccess };
    return apiJson(body);
  } catch (err) {
    return apiFailure(err, "acessos do dashboard", "Não foi possível carregar os acessos.");
  }
}

export async function POST(request: Request, ctx: RouteContext<"/api/v1/dashboards/[id]/access">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const parsed = Input.safeParse(await request.json().catch(() => null));
  if (!z.uuid().safeParse(id).success || !parsed.success) return apiError("validation", "Confira o nome e o e-mail.", 400);
  try {
    const ws = await workspaceOf(session, id);
    if (!ws) return noOrganization();
    const granted = await grantClientAccess(session, ws, { dashboardId: id, name: parsed.data.name, email: parsed.data.email ?? null, hideSpend: !!parsed.data.hideSpend });
    const body: GrantAccessResponse = { ...granted, stores: storeLinks() };
    return apiJson(body, 201);
  } catch (err) {
    return apiFailure(err, "compartilhar dashboard", "Não foi possível compartilhar agora. Tente de novo.");
  }
}
