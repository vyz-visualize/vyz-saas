// Lógica pura do Portal do Cliente Completo:
// - Timeline de anotações e marcos
// - Metas compartilhadas com % atingido
// - Visão consolidada de grupos / franquias com ranking de unidades

export type AnnotationCategory = "milestone" | "campaign" | "budget" | "creative" | "site" | "other";

export const ANNOTATION_CATEGORY_LABEL: Record<AnnotationCategory, string> = {
  milestone: "Marco",
  campaign: "Campanha",
  budget: "Verba",
  creative: "Criativo",
  site: "Site / LP",
  other: "Outro",
};

export type DashboardAnnotationDTO = {
  id: string;
  dashboardId: string;
  eventDate: string;
  title: string;
  note: string;
  category: AnnotationCategory;
  visibleToClient: boolean;
  createdAt: string;
};

export type GoalMetricId = "spend" | "leads" | "conversions" | "revenue" | "cpa" | "roas" | "ctr" | "clicks";
export type GoalPeriod = "weekly" | "monthly" | "quarterly" | "custom";

export const GOAL_METRIC_LABEL: Record<GoalMetricId, string> = {
  spend: "Investimento",
  leads: "Leads",
  conversions: "Conversões",
  revenue: "Receita",
  cpa: "CPA máximo",
  roas: "ROAS mínimo",
  ctr: "CTR (%)",
  clicks: "Cliques",
};

export const GOAL_PERIOD_LABEL: Record<GoalPeriod, string> = {
  weekly: "Semanal",
  monthly: "Mensal",
  quarterly: "Trimestral",
  custom: "Personalizado",
};

export type DashboardGoalDTO = {
  id: string;
  dashboardId: string;
  metric: GoalMetricId;
  label: string;
  targetValue: number;
  period: GoalPeriod;
  visibleToClient: boolean;
  createdAt: string;
};

export type GoalProgress = {
  actualValue: number | null;
  targetValue: number;
  /** Percentual atingido (0..100+); null se sem dado real. */
  percent: number | null;
  /** Percentual limitado a 0..100 para barra de progresso. */
  barPercent: number;
  status: "achieved" | "on_track" | "behind" | "no_data";
  statusLabel: "Meta batida" | "No caminho" | "Abaixo da meta" | "Sem dados";
};

export function filterAnnotations(
  list: readonly DashboardAnnotationDTO[],
  opts: { clientOnly?: boolean } = {},
): DashboardAnnotationDTO[] {
  const filtered = opts.clientOnly ? list.filter((a) => a.visibleToClient) : [...list];
  return filtered.sort((a, b) => b.eventDate.localeCompare(a.eventDate) || b.createdAt.localeCompare(a.createdAt));
}

export function filterGoals(
  list: readonly DashboardGoalDTO[],
  opts: { clientOnly?: boolean } = {},
): DashboardGoalDTO[] {
  return opts.clientOnly ? list.filter((g) => g.visibleToClient) : [...list];
}

/**
 * Calcula o progresso de uma meta compartilhada em relação ao valor real do período.
 * Para CPA (menor é melhor), atingir <= meta conta como >= 100%.
 */
export function computeGoalProgress(
  goal: Pick<DashboardGoalDTO, "metric" | "targetValue">,
  actualValue: number | null | undefined,
): GoalProgress {
  if (actualValue == null || !Number.isFinite(actualValue) || goal.targetValue <= 0) {
    return {
      actualValue: null,
      targetValue: goal.targetValue,
      percent: null,
      barPercent: 0,
      status: "no_data",
      statusLabel: "Sem dados",
    };
  }

  let rawRatio: number;
  if (goal.metric === "cpa") {
    rawRatio = actualValue <= 0 ? 0 : goal.targetValue / actualValue;
  } else {
    rawRatio = actualValue / goal.targetValue;
  }

  const percent = Math.round(rawRatio * 1000) / 10;
  const barPercent = Math.min(100, Math.max(0, Math.round(percent)));

  const status: GoalProgress["status"] =
    percent >= 100 ? "achieved" : percent >= 70 ? "on_track" : "behind";
  const statusLabel: GoalProgress["statusLabel"] =
    status === "achieved" ? "Meta batida" : status === "on_track" ? "No caminho" : "Abaixo da meta";

  return {
    actualValue,
    targetValue: goal.targetValue,
    percent,
    barPercent,
    status,
    statusLabel,
  };
}

// ---- Visão consolidada de grupos / franquias -------------------------------------------

export type UnitPerformance = {
  projectId: string;
  projectName: string;
  color: string | null;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  leads: number;
  revenue: number;
  ctr: number | null;
  cpa: number | null;
  roas: number | null;
};

export type ConsolidatedGroupKPIs = {
  unitCount: number;
  totalSpend: number;
  totalImpressions: number;
  totalClicks: number;
  totalConversions: number;
  totalLeads: number;
  totalRevenue: number;
  ctr: number | null;
  cpa: number | null;
  roas: number | null;
};

export type UnitRankSort = "spend" | "roas" | "conversions" | "revenue" | "cpa" | "ctr";

/** Consolida KPIs de múltiplas unidades/franquias com médias ponderadas corretas. */
export function consolidateGroupUnits(units: readonly UnitPerformance[]): ConsolidatedGroupKPIs {
  let totalSpend = 0;
  let totalImpressions = 0;
  let totalClicks = 0;
  let totalConversions = 0;
  let totalLeads = 0;
  let totalRevenue = 0;

  for (const u of units) {
    totalSpend += Math.max(0, u.spend);
    totalImpressions += Math.max(0, u.impressions);
    totalClicks += Math.max(0, u.clicks);
    totalConversions += Math.max(0, u.conversions);
    totalLeads += Math.max(0, u.leads);
    totalRevenue += Math.max(0, u.revenue);
  }

  return {
    unitCount: units.length,
    totalSpend: Math.round(totalSpend * 100) / 100,
    totalImpressions,
    totalClicks,
    totalConversions: Math.round(totalConversions * 100) / 100,
    totalLeads,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    ctr: totalImpressions > 0 ? totalClicks / totalImpressions : null,
    cpa: totalConversions > 0 ? totalSpend / totalConversions : null,
    roas: totalSpend > 0 && totalRevenue > 0 ? totalRevenue / totalSpend : null,
  };
}

/** Ordena unidades lado a lado (CPA menor primeiro; demais métricas maior primeiro; null no fim). */
export function rankGroupUnits(units: readonly UnitPerformance[], sortBy: UnitRankSort): UnitPerformance[] {
  const asc = sortBy === "cpa";
  return [...units].sort((a, b) => {
    const va = a[sortBy];
    const vb = b[sortBy];
    if (va == null && vb == null) return a.projectName.localeCompare(b.projectName, "pt-BR");
    if (va == null) return 1;
    if (vb == null) return -1;
    return asc ? va - vb : vb - va;
  });
}
