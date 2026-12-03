// DELETE /api/v1/dashboards/:id/access/:accessId: tira o acesso de uma pessoa (quem criou
// ou um admin). Vale para o link do navegador e para o app, e não volta.

import { z } from "zod";
import { apiFailure, noOrganization } from "@/server/auth/api-errors";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { bearerWorkspace } from "@/server/auth/bearer-workspace";
import { revokeClientAccess } from "@/server/share/client-access";

export async function DELETE(request: Request, ctx: RouteContext<"/api/v1/dashboards/[id]/access/[accessId]">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { id, accessId } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(accessId).success) return apiError("validation", "Acesso inválido.", 400);
  try {
    const { data } = await session.db.from("dashboards").select("workspace_id").eq("id", id).maybeSingle();
    const ws = data ? await bearerWorkspace(session, data.workspace_id) : null;
    if (!data || !ws || ws.workspace.id !== data.workspace_id) return noOrganization();
    await revokeClientAccess(session, ws, accessId);
    return apiJson({ ok: true });
  } catch (err) {
    return apiFailure(err, "tirar acesso", "Não foi possível tirar o acesso agora.");
  }
}
