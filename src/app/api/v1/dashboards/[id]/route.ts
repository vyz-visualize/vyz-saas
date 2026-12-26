// GET /api/v1/dashboards/:id?periodo=30d[&campanha=ID,ID]: dados do
// dashboard live, já agregados no servidor (mesmo carregador e mesmos
// filtros do site; o app só desenha), com as análises automáticas.
//
// Quem é da equipe lê com o próprio RLS. Quem não é (cliente de um parceiro)
// só lê se o dashboard foi compartilhado com o login dele: o servidor confere
// o compartilhamento e então lê com a chave de serviço, como no link público,
// respeitando o "ocultar investimento" de quem compartilhou.

import { z } from "zod";
import { parseFilters } from "@/features/analytics/filters";
import { applyMobileMetricPrefs, resolveMobileSectionOrder } from "@/features/analytics/mobile-parity";
import { dashboardInsights } from "@/features/insights/insights";
import { loadLiveDashboard } from "@/server/analytics/queries";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { dashboardBrand } from "@/server/dashboards/brand";
import { clientGrantFor } from "@/server/share/client-access";
import { createAdminSupabase } from "@/server/supabase/admin";
import { AppError } from "@/server/supabase/errors";

const Period = z.enum(["7d", "14d", "30d", "60d", "mes", "custom"]).catch("30d");

export async function GET(request: Request, ctx: RouteContext<"/api/v1/dashboards/[id]">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return apiError("validation", "Dashboard inválido.", 400);
  const url = new URL(request.url);
  const period = Period.parse(url.searchParams.get("periodo") ?? "30d");
  const filters = parseFilters(url.searchParams);
  try {
    let data;
    try {
      data = await loadLiveDashboard(id, { period, db: session.db, filters });
    } catch (err) {
      if (!(err instanceof AppError) || err.code !== "dashboard:not_found") throw err;
      const grant = await clientGrantFor(session.userId, id);
      if (!grant) throw err;
      data = await loadLiveDashboard(id, { period, db: createAdminSupabase(), filters, hideSpend: grant.hideSpend });
    }
    const insights = dashboardInsights(data);
    // a logo do dashboard e o rodapé (a leitura acima já conferiu que a pessoa pode ver este dashboard)
    const brand = await dashboardBrand(id);
    const parityView = applyMobileMetricPrefs(data.view, data.platform, data.metricPrefs, { hideSpend: data.hideSpend, layout: data.layout });
    const sectionOrder = resolveMobileSectionOrder(data.layout, data.dashboard.templateId);
    return apiJson({ dashboard: { ...data, view: parityView, sectionOrder }, insights, brand });
  } catch (err) {
    if (err instanceof AppError) return apiJson({ error: err.toAction() }, err.code === "dashboard:not_found" ? 404 : 400);
    console.error("[vyz] api v1 dashboard", err);
    return apiError("unknown", "Não foi possível carregar o dashboard.", 500);
  }
}
