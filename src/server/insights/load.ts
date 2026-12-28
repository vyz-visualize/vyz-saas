import "server-only";

// Análises dos dashboards de um workspace com contas ligadas (o feed do app e o
// resumo diário por push). Lê com o cliente recebido: o do usuário (RLS) na
// API, o de serviço no agendador (que já conferiu a quem pertence).

import { dashboardInsights, type Insight } from "@/features/insights/insights";
import type { PeriodId } from "@/features/workspace/types";
import { loadLiveDashboard } from "@/server/analytics/queries";
import type { DB } from "@/server/supabase/server";

export type DashboardPulse = { id: string; name: string; platform: "meta" | "google" | "import"; currency: string; spend: number | null; value: number; conversions: number; roas: number | null; previousSpend: number | null; previousConversions: number };

/** Teto de dashboards lidos de uma vez (o maior plano tem 100): a carteira do app soma todos, não só os mais recentes. */
export const PULSE_MAX = 100;

/** Roda em fila, com no máximo `limit` ao mesmo tempo (muitos dashboards não viram dezenas de leituras simultâneas). Mantém a ordem. */
export async function pooled<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Workspaces (projetos) que um usuário acessa: null = todos (dono ou admin). Para quem lê com a chave de serviço. */
export async function userProjectIds(db: DB, workspaceId: string, userId: string): Promise<string[] | null> {
  const { data, error } = await db.rpc("user_project_ids", { p_workspace_id: workspaceId, p_user_id: userId });
  if (error) throw error;
  return (data as string[] | null) ?? null;
}

/**
 * projectIds: só os dashboards desses workspaces (null = todos). Quem lê com a chave de serviço
 * para mandar a uma pessoa (WhatsApp, push) passa os dela (userProjectIds).
 * Lê os `max` atualizados mais recentemente; `total` diz quantos existem (para quem mostra a soma
 * avisar quando ela não cobre tudo).
 */
export async function loadWorkspaceInsights(db: DB, workspaceId: string, period: PeriodId = "7d", max = 12, projectIds: string[] | null = null, dashboardIds: string[] | null = null): Promise<{ insights: Insight[]; pulse: DashboardPulse[]; total: number }> {
  if ((projectIds && !projectIds.length) || (dashboardIds && !dashboardIds.length)) return { insights: [], pulse: [], total: 0 };
  let q = db.from("dashboards").select("id, template_id", { count: "exact" }).eq("workspace_id", workspaceId);
  if (projectIds) q = q.in("project_id", projectIds);
  if (dashboardIds) q = q.in("id", dashboardIds);
  const { data, error, count } = await q.order("updated_at", { ascending: false }).limit(Math.max(1, max));
  if (error) throw error;
  const live = data ?? [];
  const loaded = await pooled(live, 8, (d) => loadLiveDashboard(d.id, { period, db }).catch(() => null));
  const insights: Insight[] = [];
  const pulse: DashboardPulse[] = [];
  for (const d of loaded) {
    if (!d || d.status !== "ok") continue;
    insights.push(...dashboardInsights(d, 4));
    const t = d.view.totals;
    const p = d.view.previousTotals;
    pulse.push({ id: d.dashboard.id, name: d.dashboard.name, platform: d.platform, currency: d.currency, spend: t.spend, value: t.value, conversions: t.conversions, roas: t.roas, previousSpend: p.spend, previousConversions: p.conversions });
  }
  // o mais importante de cada dashboard primeiro, sem um só tomar a lista
  insights.sort((a, b) => b.weight - a.weight);
  return { insights: insights.slice(0, 30), pulse, total: count ?? live.length };
}
