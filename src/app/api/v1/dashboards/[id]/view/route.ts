// POST /api/v1/dashboards/:id/view: o endereço da tela do dashboard para o app abrir
// dentro dele (o mesmo visual do site, adaptado ao celular). Quem é da equipe confere
// pelo próprio RLS; o cliente, pelo compartilhamento com o login dele. O endereço leva
// um código assinado de poucas horas (ver src/server/share/app-view.ts); a página
// confere o acesso de novo a cada abertura.

import { z } from "zod";
import { APP_VIEW_TTL_MS } from "@/features/share/app-view-token";
import { apiError, apiJson, bearerSession, unauthorized } from "@/server/auth/bearer";
import { appViewToken } from "@/server/share/app-view";
import { clientGrantFor } from "@/server/share/client-access";
import { createAdminSupabase } from "@/server/supabase/admin";

export async function POST(request: Request, ctx: RouteContext<"/api/v1/dashboards/[id]/view">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return apiError("validation", "Dashboard inválido.", 400);

  const { data, error } = await session.db.from("dashboards").select("id, name").eq("id", id).maybeSingle();
  if (error) {
    console.error("[vyz] api v1 dashboard view", error.message);
    return apiError("unknown", "Não foi possível abrir o dashboard.", 500);
  }
  let name = data?.name ?? null;
  if (!data) {
    if (!(await clientGrantFor(session.userId, id))) return apiError("not_found", "Dashboard não encontrado.", 404);
    const shared = await createAdminSupabase().from("dashboards").select("name").eq("id", id).maybeSingle();
    name = shared.data?.name ?? null;
  }

  const url = new URL(`/app/d/${appViewToken(session.userId, id)}`, request.url);
  return apiJson({ url: url.toString(), name, expiresAt: new Date(Date.now() + APP_VIEW_TTL_MS).toISOString() });
}
