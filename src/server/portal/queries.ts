import "server-only";

import type { DailyKpiPoint } from "@/features/intelligence/anomalies";
import type { MmmChannelInput } from "@/features/intelligence/mmm-advisor";
import {
  filterAnnotations,
  filterGoals,
  type AnnotationCategory,
  type DashboardAnnotationDTO,
  type DashboardGoalDTO,
  type GoalMetricId,
  type GoalPeriod,
  type UnitPerformance,
} from "@/features/portal/logic";
import { PLATFORMS, type PlatformId } from "@/features/accounts/platforms";
import { createServerSupabase, type DB } from "@/server/supabase/server";

export type DashboardActuals = Record<GoalMetricId, number | null>;

export type DashboardPortalBundle = {
  annotations: DashboardAnnotationDTO[];
  goals: DashboardGoalDTO[];
  actuals: DashboardActuals;
};

export type DashboardIntelligenceBundle = {
  periodSpend: number;
  periodStart: string;
  periodEnd: string;
  today: string;
  dailySeries: DailyKpiPoint[];
  mmmChannels: MmmChannelInput[];
};

function isoDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

/** Carrega anotações, metas compartilhadas e KPIs reais do dashboard (painel ou link público). */
export async function loadDashboardPortalBundle(
  dashboardId: string,
  opts: { db?: DB; clientOnly?: boolean; days?: number } = {},
): Promise<DashboardPortalBundle> {
  const db = opts.db ?? (await createServerSupabase());
  const days = opts.days ?? 30;
  const fromDate = isoDateOffset(-days);

  const [annRes, goalRes, srcRes] = await Promise.all([
    db
      .from("dashboard_annotations")
      .select("id, dashboard_id, event_date, title, note, category, visible_to_client, created_at")
      .eq("dashboard_id", dashboardId)
      .order("event_date", { ascending: false }),
    db
      .from("dashboard_goals")
      .select("id, dashboard_id, metric, label, target_value, period, visible_to_client, created_at")
      .eq("dashboard_id", dashboardId)
      .order("created_at", { ascending: false }),
    db.from("dashboard_sources").select("ad_account_id").eq("dashboard_id", dashboardId),
  ]);

  const annotations = filterAnnotations(
    (annRes.data ?? []).map((r) => ({
      id: r.id,
      dashboardId: r.dashboard_id,
      eventDate: r.event_date,
      title: r.title,
      note: r.note,
      category: (r.category as AnnotationCategory) ?? "milestone",
      visibleToClient: r.visible_to_client,
      createdAt: r.created_at,
    })),
    { clientOnly: opts.clientOnly },
  );

  const goals = filterGoals(
    (goalRes.data ?? []).map((r) => ({
      id: r.id,
      dashboardId: r.dashboard_id,
      metric: r.metric as GoalMetricId,
      label: r.label,
      targetValue: Number(r.target_value),
      period: (r.period as GoalPeriod) ?? "monthly",
      visibleToClient: r.visible_to_client,
      createdAt: r.created_at,
    })),
    { clientOnly: opts.clientOnly },
  );

  const accountIds = (srcRes.data ?? []).map((s) => s.ad_account_id);
  const actuals: DashboardActuals = {
    spend: null,
    leads: null,
    conversions: null,
    revenue: null,
    cpa: null,
    roas: null,
    ctr: null,
    clicks: null,
  };

  if (accountIds.length > 0) {
    const { data: rows } = await db
      .from("insights_account_daily")
      .select("spend, impressions, clicks, conversions, conversion_value, leads")
      .in("ad_account_id", accountIds)
      .gte("date", fromDate);

    if (rows && rows.length > 0) {
      let spend = 0;
      let impressions = 0;
      let clicks = 0;
      let conversions = 0;
      let revenue = 0;
      let leads = 0;
      for (const r of rows) {
        spend += Number(r.spend ?? 0);
        impressions += Number(r.impressions ?? 0);
        clicks += Number(r.clicks ?? 0);
        conversions += Number(r.conversions ?? 0);
        revenue += Number(r.conversion_value ?? 0);
        leads += Number(r.leads ?? 0);
      }
      actuals.spend = spend;
      actuals.clicks = clicks;
      actuals.conversions = conversions;
      actuals.leads = leads;
      actuals.revenue = revenue;
      actuals.ctr = impressions > 0 ? (clicks / impressions) * 100 : null;
      actuals.cpa = conversions > 0 ? spend / conversions : null;
      actuals.roas = spend > 0 && revenue > 0 ? revenue / spend : null;
    }
  }

  return { annotations, goals, actuals };
}

/** Carrega dados reais para Pacing, Anomalias Preditivas e MMM Acionável do dashboard. */
export async function loadDashboardIntelligenceBundle(
  dashboardId: string,
  opts: { db?: DB } = {},
): Promise<DashboardIntelligenceBundle> {
  const db = opts.db ?? (await createServerSupabase());
  const today = isoDateOffset(0);
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const periodStart = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const periodEnd = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  const from30 = isoDateOffset(-30);
  const from180 = isoDateOffset(-180);

  const { data: sources } = await db
    .from("dashboard_sources")
    .select("ad_account_id, account:ad_accounts!dashboard_sources_workspace_id_ad_account_id_fkey(id, platform_id)")
    .eq("dashboard_id", dashboardId);

  const accountMap = new Map<string, string>();
  for (const s of sources ?? []) {
    const acc = s.account as { id: string; platform_id: string } | null;
    if (acc) accountMap.set(acc.id, acc.platform_id);
  }
  const accountIds = [...accountMap.keys()];

  if (accountIds.length === 0) {
    return { periodSpend: 0, periodStart, periodEnd, today, dailySeries: [], mmmChannels: [] };
  }

  const { data: rows } = await db
    .from("insights_account_daily")
    .select("ad_account_id, date, spend, impressions, clicks, conversions, conversion_value")
    .in("ad_account_id", accountIds)
    .gte("date", from180);

  const byDay = new Map<string, DailyKpiPoint>();
  let periodSpend = 0;
  const byPlatform = new Map<
    string,
    { spend30: number; revenue30: number; conversions30: number; months: Set<string> }
  >();

  for (const r of rows ?? []) {
    const spend = Number(r.spend ?? 0);
    const impressions = Number(r.impressions ?? 0);
    const clicks = Number(r.clicks ?? 0);
    const conversions = Number(r.conversions ?? 0);
    const revenue = Number(r.conversion_value ?? 0);

    if (r.date >= periodStart && r.date <= periodEnd) {
      periodSpend += spend;
    }
    if (r.date >= from30) {
      const d = byDay.get(r.date) ?? { date: r.date, spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0 };
      d.spend += spend;
      d.impressions += impressions;
      d.clicks += clicks;
      d.conversions += conversions;
      d.revenue += revenue;
      byDay.set(r.date, d);
    }

    const plat = accountMap.get(r.ad_account_id) ?? "outro";
    const p = byPlatform.get(plat) ?? { spend30: 0, revenue30: 0, conversions30: 0, months: new Set<string>() };
    if (spend > 0) p.months.add(r.date.slice(0, 7));
    if (r.date >= from30) {
      p.spend30 += spend;
      p.revenue30 += revenue;
      p.conversions30 += conversions;
    }
    byPlatform.set(plat, p);
  }

  const mmmChannels: MmmChannelInput[] = [...byPlatform.entries()].map(([plat, v]) => ({
    channelId: plat,
    channelName: plat in PLATFORMS ? PLATFORMS[plat as PlatformId].name : plat,
    monthlySpend: v.spend30,
    monthlyRevenue: v.revenue30,
    monthlyConversions: v.conversions30,
    monthsOfHistory: v.months.size,
  }));

  return {
    periodSpend,
    periodStart,
    periodEnd,
    today,
    dailySeries: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    mmmChannels,
  };
}

export type ProjectGroupDTO = {
  id: string;
  name: string;
  description: string;
  projectIds: string[];
};

export type GroupsPortfolioData = {
  days: number;
  groups: ProjectGroupDTO[];
  units: UnitPerformance[];
};

/** Carrega grupos/franquias e performance consolidada por projeto no workspace. */
export async function loadGroupsPortfolioData(workspaceId: string, days = 30): Promise<GroupsPortfolioData> {
  const db = await createServerSupabase();
  const fromDate = isoDateOffset(-days);

  const [projectsRes, groupsRes, itemsRes, accountsRes] = await Promise.all([
    db
      .from("projects")
      .select("id, name, color")
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("name", { ascending: true }),
    db
      .from("project_groups")
      .select("id, name, description")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false }),
    db.from("project_group_items").select("group_id, project_id").eq("workspace_id", workspaceId),
    db.from("ad_accounts").select("id, project_id").eq("workspace_id", workspaceId).eq("is_enabled", true),
  ]);

  const accountToProject = new Map<string, string>();
  const accountIds: string[] = [];
  for (const acc of accountsRes.data ?? []) {
    if (acc.project_id) {
      accountToProject.set(acc.id, acc.project_id);
      accountIds.push(acc.id);
    }
  }

  const aggByProject = new Map<
    string,
    { spend: number; impressions: number; clicks: number; conversions: number; leads: number; revenue: number }
  >();

  if (accountIds.length > 0) {
    const { data: rows } = await db
      .from("insights_account_daily")
      .select("ad_account_id, spend, impressions, clicks, conversions, conversion_value, leads")
      .eq("workspace_id", workspaceId)
      .in("ad_account_id", accountIds)
      .gte("date", fromDate);

    for (const r of rows ?? []) {
      const pid = accountToProject.get(r.ad_account_id);
      if (!pid) continue;
      const cur = aggByProject.get(pid) ?? { spend: 0, impressions: 0, clicks: 0, conversions: 0, leads: 0, revenue: 0 };
      cur.spend += Number(r.spend ?? 0);
      cur.impressions += Number(r.impressions ?? 0);
      cur.clicks += Number(r.clicks ?? 0);
      cur.conversions += Number(r.conversions ?? 0);
      cur.leads += Number(r.leads ?? 0);
      cur.revenue += Number(r.conversion_value ?? 0);
      aggByProject.set(pid, cur);
    }
  }

  const units: UnitPerformance[] = (projectsRes.data ?? []).map((p) => {
    const m = aggByProject.get(p.id) ?? { spend: 0, impressions: 0, clicks: 0, conversions: 0, leads: 0, revenue: 0 };
    return {
      projectId: p.id,
      projectName: p.name,
      color: p.color,
      spend: Math.round(m.spend * 100) / 100,
      impressions: m.impressions,
      clicks: m.clicks,
      conversions: Math.round(m.conversions * 100) / 100,
      leads: m.leads,
      revenue: Math.round(m.revenue * 100) / 100,
      ctr: m.impressions > 0 ? m.clicks / m.impressions : null,
      cpa: m.conversions > 0 ? m.spend / m.conversions : null,
      roas: m.spend > 0 && m.revenue > 0 ? m.revenue / m.spend : null,
    };
  });

  const groupItems = new Map<string, string[]>();
  for (const it of itemsRes.data ?? []) {
    const list = groupItems.get(it.group_id) ?? [];
    list.push(it.project_id);
    groupItems.set(it.group_id, list);
  }

  const groups: ProjectGroupDTO[] = (groupsRes.data ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    description: g.description,
    projectIds: groupItems.get(g.id) ?? [],
  }));

  return { days, groups, units };
}
