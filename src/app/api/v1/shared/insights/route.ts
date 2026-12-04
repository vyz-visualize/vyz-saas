// GET /api/v1/shared/insights?periodo=7d: os destaques dos dashboards que um parceiro
// compartilhou com quem está logado (visão de cliente no app). Cada dashboard é lido com
// a chave de serviço depois de conferido o compartilhamento, com o investimento oculto
// quando quem compartilhou pediu.

import { z } from "zod";
import type { ApiPulse, InsightsResponse } from "@vyz/shared";
import { dashboardInsights, type Insight } from "@/features/insights/insights";
import { loadLiveDashboard } from "@/server/analytics/queries";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { pooled } from "@/server/insights/load";
import { clientGrants } from "@/server/share/client-access";
import { createAdminSupabase } from "@/server/supabase/admin";

const Period = z.enum(["7d", "30d", "mes"]).catch("7d");

export async function GET(request: Request) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const period = Period.parse(new URL(request.url).searchParams.get("periodo") ?? "7d");
  try {
    // todos os compartilhados (clientGrants já limita), lidos em fila
    const grants = await clientGrants(session.userId);
    const admin = createAdminSupabase();
    const loaded = await pooled(grants, 8, (g) => loadLiveDashboard(g.dashboardId, { period, db: admin, hideSpend: g.hideSpend }).catch(() => null));
    const insights: Insight[] = [];
    const pulse: ApiPulse[] = [];
    for (const d of loaded) {
      if (!d || d.status !== "ok") continue;
      insights.push(...dashboardInsights(d, 6));
      const t = d.view.totals;
      pulse.push({ id: d.dashboard.id, name: d.dashboard.name, platform: d.platform, currency: d.currency, spend: d.hideSpend ? null : t.spend, value: t.value, conversions: t.conversions, roas: d.hideSpend ? null : t.roas });
    }
    insights.sort((a, b) => b.weight - a.weight);
    const body: InsightsResponse = { period, insights: insights.slice(0, 30), pulse };
    return apiJson(body);
  } catch (err) {
    console.error("[vyz] api v1 destaques do cliente", err);
    return apiError("unknown", "Não foi possível carregar os destaques.", 500);
  }
}
