import "server-only";

import { computeHoldRate, computeHookRate, evaluateCreativeFatigue } from "@/features/analytics/creatives/intelligence";
import { createAdminSupabase } from "@/server/supabase/admin";
import type { McpToolHandlers } from "./protocol";

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function createMcpToolHandlers(): McpToolHandlers {
  const db = createAdminSupabase();

  return {
    async list_dashboards(workspaceId, { limit }) {
      const { data, error } = await db
        .from("dashboards")
        .select("id, name, client_name, template_id, period, currency, monthly_budget_cents, project_id, updated_at")
        .eq("workspace_id", workspaceId)
        .order("updated_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return {
        workspace_id: workspaceId,
        count: data?.length ?? 0,
        dashboards: (data ?? []).map((d) => ({
          id: d.id,
          name: d.name,
          client_name: d.client_name,
          template_id: d.template_id,
          period: d.period,
          currency: d.currency,
          monthly_budget: d.monthly_budget_cents != null ? d.monthly_budget_cents / 100 : null,
          project_id: d.project_id,
          updated_at: d.updated_at,
        })),
      };
    },

    async get_dashboard_kpis(workspaceId, { dashboard_id, days }) {
      const { data: dash, error: dashErr } = await db
        .from("dashboards")
        .select("id, name, client_name, currency, monthly_budget_cents")
        .eq("id", dashboard_id)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (dashErr) throw new Error(dashErr.message);
      if (!dash) throw new Error("Dashboard não encontrado neste workspace.");

      const { data: sources, error: srcErr } = await db
        .from("dashboard_sources")
        .select("ad_account_id")
        .eq("dashboard_id", dashboard_id)
        .eq("workspace_id", workspaceId);
      if (srcErr) throw new Error(srcErr.message);

      const accountIds = (sources ?? []).map((s) => s.ad_account_id);
      const fromDate = isoDaysAgo(days);
      if (accountIds.length === 0) {
        return {
          dashboard: { id: dash.id, name: dash.name, client_name: dash.client_name, currency: dash.currency },
          period_days: days,
          from: fromDate,
          kpis: { spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0, ctr: null, cpc: null, cpa: null, roas: null },
        };
      }

      const { data: rows, error: rowsErr } = await db
        .from("insights_account_daily")
        .select("spend, impressions, clicks, conversions, conversion_value, leads")
        .eq("workspace_id", workspaceId)
        .in("ad_account_id", accountIds)
        .gte("date", fromDate);
      if (rowsErr) throw new Error(rowsErr.message);

      let spend = 0;
      let impressions = 0;
      let clicks = 0;
      let conversions = 0;
      let revenue = 0;
      let leads = 0;

      for (const r of rows ?? []) {
        spend += Number(r.spend ?? 0);
        impressions += Number(r.impressions ?? 0);
        clicks += Number(r.clicks ?? 0);
        conversions += Number(r.conversions ?? 0);
        revenue += Number(r.conversion_value ?? 0);
        leads += Number(r.leads ?? 0);
      }

      return {
        dashboard: {
          id: dash.id,
          name: dash.name,
          client_name: dash.client_name,
          currency: dash.currency,
          monthly_budget: dash.monthly_budget_cents != null ? dash.monthly_budget_cents / 100 : null,
        },
        period_days: days,
        from: fromDate,
        kpis: {
          spend: Math.round(spend * 100) / 100,
          impressions,
          clicks,
          conversions: Math.round(conversions * 100) / 100,
          leads,
          revenue: Math.round(revenue * 100) / 100,
          ctr: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 10000 : null,
          cpc: clicks > 0 ? Math.round((spend / clicks) * 100) / 100 : null,
          cpa: conversions > 0 ? Math.round((spend / conversions) * 100) / 100 : null,
          roas: spend > 0 && revenue > 0 ? Math.round((revenue / spend) * 100) / 100 : null,
        },
      };
    },

    async list_creatives(workspaceId, { dashboard_id, days, limit }) {
      let accountIds: string[] | null = null;
      if (dashboard_id) {
        const { data: sources, error: srcErr } = await db
          .from("dashboard_sources")
          .select("ad_account_id")
          .eq("dashboard_id", dashboard_id)
          .eq("workspace_id", workspaceId);
        if (srcErr) throw new Error(srcErr.message);
        accountIds = (sources ?? []).map((s) => s.ad_account_id);
        if (accountIds.length === 0) return { workspace_id: workspaceId, period_days: days, creatives: [] };
      }

      const fromDate = isoDaysAgo(days);
      let q = db
        .from("insights_ad_daily")
        .select("ad_id, spend, impressions, reach, clicks, link_clicks, conversions, conversion_value, video_views, video_thruplays")
        .eq("workspace_id", workspaceId)
        .gte("date", fromDate);
      if (accountIds) q = q.in("ad_account_id", accountIds);

      const { data: daily, error: dailyErr } = await q;
      if (dailyErr) throw new Error(dailyErr.message);

      const agg = new Map<
        string,
        { spend: number; impressions: number; reach: number; clicks: number; conversions: number; revenue: number; videoViews: number; thruplays: number; hasVideo: boolean }
      >();

      for (const r of daily ?? []) {
        const cur = agg.get(r.ad_id) ?? {
          spend: 0,
          impressions: 0,
          reach: 0,
          clicks: 0,
          conversions: 0,
          revenue: 0,
          videoViews: 0,
          thruplays: 0,
          hasVideo: false,
        };
        cur.spend += Number(r.spend ?? 0);
        cur.impressions += Number(r.impressions ?? 0);
        cur.reach += Number(r.reach ?? 0);
        cur.clicks += Number(r.link_clicks ?? r.clicks ?? 0);
        cur.conversions += Number(r.conversions ?? 0);
        cur.revenue += Number(r.conversion_value ?? 0);
        if (r.video_views != null) {
          cur.videoViews += Number(r.video_views);
          cur.hasVideo = true;
        }
        if (r.video_thruplays != null) {
          cur.thruplays += Number(r.video_thruplays);
        }
        agg.set(r.ad_id, cur);
      }

      const topIds = [...agg.entries()]
        .sort((a, b) => b[1].spend - a[1].spend)
        .slice(0, limit)
        .map(([id]) => id);

      if (topIds.length === 0) return { workspace_id: workspaceId, period_days: days, creatives: [] };

      const { data: adsMeta, error: adsErr } = await db
        .from("ads")
        .select("id, name, format, status")
        .eq("workspace_id", workspaceId)
        .in("id", topIds);
      if (adsErr) throw new Error(adsErr.message);
      const metaMap = new Map((adsMeta ?? []).map((a) => [a.id, a]));

      const creatives = topIds.map((adId) => {
        const m = agg.get(adId)!;
        const meta = metaMap.get(adId);
        const ctr = m.impressions > 0 ? m.clicks / m.impressions : null;
        const frequency = m.reach > 0 ? m.impressions / m.reach : null;
        const hookRate = m.hasVideo ? computeHookRate(m.videoViews, m.impressions) : null;
        const holdRate = m.hasVideo ? computeHoldRate(m.thruplays, m.videoViews) : null;
        const fatigue = evaluateCreativeFatigue({
          single: { impressions: m.impressions, ctr, frequency },
        });
        return {
          id: adId,
          name: meta?.name ?? adId,
          format: meta?.format ?? "unknown",
          status: meta?.status ?? "active",
          spend: Math.round(m.spend * 100) / 100,
          impressions: m.impressions,
          clicks: m.clicks,
          ctr: ctr != null ? Math.round(ctr * 10000) / 10000 : null,
          conversions: Math.round(m.conversions * 100) / 100,
          roas: m.spend > 0 && m.revenue > 0 ? Math.round((m.revenue / m.spend) * 100) / 100 : null,
          hook_rate: hookRate != null ? Math.round(hookRate * 10000) / 10000 : null,
          hold_rate: holdRate != null ? Math.round(holdRate * 10000) / 10000 : null,
          fatigue_status: fatigue.label,
          fatigue_reason: fatigue.reason,
        };
      });

      return { workspace_id: workspaceId, period_days: days, count: creatives.length, creatives };
    },

    async list_alerts(workspaceId, { only_open, limit }) {
      let q = db
        .from("tracking_alerts")
        .select("id, rule, severity, ad_account_id, since, first_seen, last_seen, resolved_at, details")
        .eq("workspace_id", workspaceId)
        .order("last_seen", { ascending: false })
        .limit(limit);
      if (only_open) q = q.is("resolved_at", null);

      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return {
        workspace_id: workspaceId,
        count: data?.length ?? 0,
        alerts: data ?? [],
      };
    },
  };
}
