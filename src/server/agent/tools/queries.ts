import "server-only";

import { z } from "zod";
import { dashboardInsights } from "@/features/insights/insights";
import { addDays, diffDays } from "@/features/sync/dates";
import { loadLiveDashboard } from "@/server/analytics/queries";
import type { AgentTool, ToolContext } from "./types";

const MAX_ROWS = 50;
const MAX_DAYS = 366;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DateStr = z.string().regex(DATE_RE, "Data deve estar no formato YYYY-MM-DD.");
const UuidOpt = z.string().uuid().optional();

function clampRange(today: string, de?: string, ate?: string, defaultDays = 30): { from: string; to: string } {
  const to = ate && DATE_RE.test(ate) ? ate : today;
  const fromRaw = de && DATE_RE.test(de) ? de : addDays(to, -(defaultDays - 1));
  if (fromRaw > to) return { from: to, to };
  if (diffDays(fromRaw, to) > MAX_DAYS) return { from: addDays(to, -MAX_DAYS), to };
  return { from: fromRaw, to };
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (v: number) => Math.round(v * 100) / 100;

function formatMetrics(
  agg: { spend: number; impressions: number; clicks: number; conversions: number; conversion_value: number; leads?: number; reach?: number },
  hideSpend?: boolean,
) {
  const ctr = agg.impressions > 0 ? round2((agg.clicks / agg.impressions) * 100) : 0;
  const base: Record<string, number | null> = {
    impressions: Math.round(agg.impressions),
    clicks: Math.round(agg.clicks),
    ctr_pct: ctr,
    conversions: round2(agg.conversions),
    conversion_value: round2(agg.conversion_value),
  };
  if (agg.leads !== undefined) base.leads = round2(agg.leads);
  if (agg.reach !== undefined && agg.reach > 0) base.reach = Math.round(agg.reach);
  if (!hideSpend) {
    base.spend = round2(agg.spend);
    base.roas = agg.spend > 0 ? round2(agg.conversion_value / agg.spend) : null;
    base.cpa = agg.conversions > 0 ? round2(agg.spend / agg.conversions) : null;
    base.cpc = agg.clicks > 0 ? round2(agg.spend / agg.clicks) : null;
    if (agg.leads !== undefined) base.cpl = agg.leads > 0 ? round2(agg.spend / agg.leads) : null;
  }
  return base;
}

/** Resolve os ad_account_ids permitidos (filtrados por RLS + workspace_id + dashboard opcional). */
async function resolveAccountIds(ctx: ToolContext, dashboardId?: string, adAccountId?: string): Promise<string[]> {
  if (adAccountId) {
    const { data } = await ctx.db
      .from("ad_accounts")
      .select("id")
      .eq("workspace_id", ctx.workspaceId)
      .eq("id", adAccountId)
      .eq("is_enabled", true)
      .limit(1);
    return (data ?? []).map((r) => r.id);
  }
  const dash = dashboardId ?? ctx.dashboardId ?? undefined;
  if (dash) {
    const { data } = await ctx.db
      .from("dashboard_sources")
      .select("ad_account_id")
      .eq("workspace_id", ctx.workspaceId)
      .eq("dashboard_id", dash)
      .limit(MAX_ROWS);
    return [...new Set((data ?? []).map((r) => r.ad_account_id))];
  }
  let q = ctx.db
    .from("ad_accounts")
    .select("id")
    .eq("workspace_id", ctx.workspaceId)
    .eq("is_enabled", true)
    .limit(MAX_ROWS);
  if (ctx.projectId) q = q.eq("project_id", ctx.projectId);
  const { data } = await q;
  return (data ?? []).map((r) => r.id);
}

// 1. listar_dashboards_e_contas
export const listarDashboardsEContasTool: AgentTool<Record<string, never>> = {
  name: "listar_dashboards_e_contas",
  description: "Lista os dashboards e contas de anúncio ativas visíveis para o usuário nesta organização.",
  inputSchema: z.object({}),
  jsonSchema: { type: "object", properties: {} },
  async run(_input, ctx) {
    const [{ data: dashboards }, { data: accounts }] = await Promise.all([
      ctx.db
        .from("dashboards")
        .select("id, name, client_name, project_id, template_id, period, custom_days")
        .eq("workspace_id", ctx.workspaceId)
        .order("updated_at", { ascending: false })
        .limit(MAX_ROWS),
      ctx.db
        .from("ad_accounts")
        .select("id, name, platform_id, currency, project_id, is_enabled")
        .eq("workspace_id", ctx.workspaceId)
        .eq("is_enabled", true)
        .order("name")
        .limit(MAX_ROWS),
    ]);
    return {
      dashboards: (dashboards ?? []).map((d) => ({
        id: d.id,
        name: d.name,
        client_name: d.client_name,
        project_id: d.project_id,
        period: d.period,
      })),
      ad_accounts: (accounts ?? []).map((a) => ({
        id: a.id,
        name: a.name,
        platform: a.platform_id,
        currency: a.currency,
        project_id: a.project_id,
      })),
    };
  },
};

// 2. totais_periodo
const TotaisPeriodoInput = z.object({
  dashboard_id: UuidOpt,
  ad_account_id: UuidOpt,
  de: DateStr.optional(),
  ate: DateStr.optional(),
  comparar_com: z.enum(["periodo_anterior", "nenhum"]).default("periodo_anterior"),
});
export const totaisPeriodoTool: AgentTool<z.infer<typeof TotaisPeriodoInput>> = {
  name: "totais_periodo",
  description: "Soma as métricas consolidadas de conta em um período (YYYY-MM-DD), com comparação opcional ao período anterior de mesmo tamanho.",
  inputSchema: TotaisPeriodoInput,
  jsonSchema: {
    type: "object",
    properties: {
      dashboard_id: { type: "string", description: "UUID opcional do dashboard." },
      ad_account_id: { type: "string", description: "UUID opcional de uma conta de anúncio específica." },
      de: { type: "string", description: "Data inicial YYYY-MM-DD (padrão: últimos 30 dias)." },
      ate: { type: "string", description: "Data final YYYY-MM-DD (padrão: hoje)." },
      comparar_com: { type: "string", enum: ["periodo_anterior", "nenhum"], description: "Se compara com período anterior." },
    },
  },
  async run(input, ctx) {
    const accountIds = await resolveAccountIds(ctx, input.dashboard_id, input.ad_account_id);
    if (!accountIds.length) return { error: "Nenhuma conta de anúncio ativa encontrada neste escopo." };
    const { from, to } = clampRange(ctx.today, input.de, input.ate, 30);
    const days = diffDays(from, to) + 1;
    const prevFrom = addDays(from, -days);
    const prevTo = addDays(from, -1);
    const queryFrom = input.comparar_com === "periodo_anterior" ? prevFrom : from;

    const { data } = await ctx.db
      .from("insights_account_daily")
      .select("date, spend, impressions, clicks, conversions, conversion_value, reach")
      .eq("workspace_id", ctx.workspaceId)
      .in("ad_account_id", accountIds)
      .gte("date", queryFrom)
      .lte("date", to)
      .limit(5000);

    const sumRange = (a: string, b: string) => {
      const acc = { spend: 0, impressions: 0, clicks: 0, conversions: 0, conversion_value: 0, reach: 0 };
      for (const r of data ?? []) {
        if (r.date < a || r.date > b) continue;
        acc.spend += num(r.spend);
        acc.impressions += num(r.impressions);
        acc.clicks += num(r.clicks);
        acc.conversions += num(r.conversions);
        acc.conversion_value += num(r.conversion_value);
        acc.reach += num(r.reach);
      }
      return formatMetrics(acc, ctx.hideSpend);
    };

    return {
      period: { from, to, days },
      current: sumRange(from, to),
      previous: input.comparar_com === "periodo_anterior" ? { period: { from: prevFrom, to: prevTo, days }, totals: sumRange(prevFrom, prevTo) } : null,
    };
  },
};

// 3. campanhas_ranking
const CampanhasRankingInput = z.object({
  dashboard_id: UuidOpt,
  de: DateStr.optional(),
  ate: DateStr.optional(),
  ordenar_por: z.enum(["spend", "conversions", "conversion_value", "roas", "cpa", "ctr", "clicks", "impressions", "leads"]).default("spend"),
  ordem: z.enum(["desc", "asc"]).default("desc"),
  limite: z.number().int().min(1).max(25).default(10),
  apenas_ativas: z.boolean().default(false),
});
export const campanhasRankingTool: AgentTool<z.infer<typeof CampanhasRankingInput>> = {
  name: "campanhas_ranking",
  description: "Ranking de campanhas no período, ordenadas por gasto, conversões, receita, ROAS, CPA, CTR, cliques, impressões ou leads.",
  inputSchema: CampanhasRankingInput,
  jsonSchema: {
    type: "object",
    properties: {
      dashboard_id: { type: "string", description: "UUID opcional do dashboard." },
      de: { type: "string", description: "Data inicial YYYY-MM-DD." },
      ate: { type: "string", description: "Data final YYYY-MM-DD." },
      ordenar_por: { type: "string", enum: ["spend", "conversions", "conversion_value", "roas", "cpa", "ctr", "clicks", "impressions", "leads"] },
      ordem: { type: "string", enum: ["desc", "asc"] },
      limite: { type: "number", description: "Quantidade máxima de campanhas (1 a 25)." },
      apenas_ativas: { type: "boolean", description: "Se true, retorna só campanhas com status ativo." },
    },
  },
  async run(input, ctx) {
    const accountIds = await resolveAccountIds(ctx, input.dashboard_id);
    if (!accountIds.length) return { campaigns: [], note: "Nenhuma conta ativa neste escopo." };
    const { from, to } = clampRange(ctx.today, input.de, input.ate, 30);

    const [{ data: rows }, { data: camps }] = await Promise.all([
      ctx.db
        .from("insights_campaign_daily")
        .select("campaign_id, spend, impressions, clicks, conversions, conversion_value, leads")
        .eq("workspace_id", ctx.workspaceId)
        .in("ad_account_id", accountIds)
        .gte("date", from)
        .lte("date", to)
        .limit(8000),
      ctx.db
        .from("ad_campaigns")
        .select("id, name, status, objective, channel, daily_budget, ad_account_id")
        .eq("workspace_id", ctx.workspaceId)
        .in("ad_account_id", accountIds)
        .limit(500),
    ]);

    const campMap = new Map((camps ?? []).map((c) => [c.id, c]));
    const byCamp = new Map<string, { spend: number; impressions: number; clicks: number; conversions: number; conversion_value: number; leads: number }>();
    for (const r of rows ?? []) {
      const cur = byCamp.get(r.campaign_id) ?? { spend: 0, impressions: 0, clicks: 0, conversions: 0, conversion_value: 0, leads: 0 };
      cur.spend += num(r.spend);
      cur.impressions += num(r.impressions);
      cur.clicks += num(r.clicks);
      cur.conversions += num(r.conversions);
      cur.conversion_value += num(r.conversion_value);
      cur.leads += num(r.leads);
      byCamp.set(r.campaign_id, cur);
    }

    const sortKey = ctx.hideSpend && ["spend", "roas", "cpa"].includes(input.ordenar_por) ? "conversions" : input.ordenar_por;
    const list = [...byCamp.entries()]
      .map(([id, agg]) => {
        const meta = campMap.get(id);
        const metrics = formatMetrics(agg, ctx.hideSpend);
        return {
          campaign_id: id,
          name: meta?.name ?? id,
          status: meta?.status ?? "unknown",
          objective: meta?.objective ?? null,
          channel: meta?.channel ?? null,
          daily_budget: !ctx.hideSpend && meta?.daily_budget != null ? round2(num(meta.daily_budget)) : null,
          ...metrics,
          _sort:
            sortKey === "ctr"
              ? (metrics.ctr_pct ?? 0)
              : sortKey === "roas"
                ? (metrics.roas ?? -1)
                : sortKey === "cpa"
                  ? (metrics.cpa ?? Number.MAX_SAFE_INTEGER)
                  : num((metrics as Record<string, unknown>)[sortKey]),
        };
      })
      .filter((c) => (!input.apenas_ativas ? true : /active|enabled|ativa/i.test(c.status)))
      .sort((a, b) => (input.ordem === "asc" ? a._sort - b._sort : b._sort - a._sort))
      .slice(0, input.limite)
      .map(({ _sort: _, ...rest }) => rest);

    return { period: { from, to }, total_campaigns: byCamp.size, campaigns: list };
  },
};

// 4. serie_diaria
const SerieDiariaInput = z.object({
  dashboard_id: UuidOpt,
  campaign_id: UuidOpt,
  de: DateStr.optional(),
  ate: DateStr.optional(),
});
export const serieDiariaTool: AgentTool<z.infer<typeof SerieDiariaInput>> = {
  name: "serie_diaria",
  description: "Retorna a evolução dia a dia (até 90 dias) de uma campanha específica ou de um dashboard/conta.",
  inputSchema: SerieDiariaInput,
  jsonSchema: {
    type: "object",
    properties: {
      dashboard_id: { type: "string", description: "UUID opcional do dashboard." },
      campaign_id: { type: "string", description: "UUID opcional de uma campanha específica." },
      de: { type: "string", description: "Data inicial YYYY-MM-DD." },
      ate: { type: "string", description: "Data final YYYY-MM-DD." },
    },
  },
  async run(input, ctx) {
    const { from, to } = clampRange(ctx.today, input.de, input.ate, 14);
    const clampedFrom = diffDays(from, to) > 90 ? addDays(to, -90) : from;

    if (input.campaign_id) {
      const { data } = await ctx.db
        .from("insights_campaign_daily")
        .select("date, spend, impressions, clicks, conversions, conversion_value, leads")
        .eq("workspace_id", ctx.workspaceId)
        .eq("campaign_id", input.campaign_id)
        .gte("date", clampedFrom)
        .lte("date", to)
        .order("date", { ascending: true })
        .limit(95);
      return {
        scope: { campaign_id: input.campaign_id, from: clampedFrom, to },
        days: (data ?? []).map((r) => ({
          date: r.date,
          ...formatMetrics(
            {
              spend: num(r.spend),
              impressions: num(r.impressions),
              clicks: num(r.clicks),
              conversions: num(r.conversions),
              conversion_value: num(r.conversion_value),
              leads: num(r.leads),
            },
            ctx.hideSpend,
          ),
        })),
      };
    }

    const accountIds = await resolveAccountIds(ctx, input.dashboard_id);
    if (!accountIds.length) return { days: [], note: "Nenhuma conta ativa neste escopo." };
    const { data } = await ctx.db
      .from("insights_account_daily")
      .select("date, spend, impressions, clicks, conversions, conversion_value, reach")
      .eq("workspace_id", ctx.workspaceId)
      .in("ad_account_id", accountIds)
      .gte("date", clampedFrom)
      .lte("date", to)
      .order("date", { ascending: true })
      .limit(2000);

    const byDay = new Map<string, { spend: number; impressions: number; clicks: number; conversions: number; conversion_value: number; reach: number }>();
    for (const r of data ?? []) {
      const cur = byDay.get(r.date) ?? { spend: 0, impressions: 0, clicks: 0, conversions: 0, conversion_value: 0, reach: 0 };
      cur.spend += num(r.spend);
      cur.impressions += num(r.impressions);
      cur.clicks += num(r.clicks);
      cur.conversions += num(r.conversions);
      cur.conversion_value += num(r.conversion_value);
      cur.reach += num(r.reach);
      byDay.set(r.date, cur);
    }

    return {
      scope: { dashboard_id: input.dashboard_id ?? ctx.dashboardId ?? null, from: clampedFrom, to },
      days: [...byDay.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, agg]) => ({ date, ...formatMetrics(agg, ctx.hideSpend) })),
    };
  },
};

// 5. anuncios_criativos
const AnunciosCriativosInput = z.object({
  dashboard_id: UuidOpt,
  campaign_id: UuidOpt,
  de: DateStr.optional(),
  ate: DateStr.optional(),
  ordenar_por: z.enum(["spend", "conversions", "conversion_value", "ctr", "clicks", "impressions", "leads"]).default("spend"),
  limite: z.number().int().min(1).max(25).default(10),
});
export const anunciosCriativosTool: AgentTool<z.infer<typeof AnunciosCriativosInput>> = {
  name: "anuncios_criativos",
  description: "Analisa desempenho dos anúncios/criativos (CTR, conversões, frequência, engajamento e sinais de fadiga) no período.",
  inputSchema: AnunciosCriativosInput,
  jsonSchema: {
    type: "object",
    properties: {
      dashboard_id: { type: "string", description: "UUID opcional do dashboard." },
      campaign_id: { type: "string", description: "UUID opcional para filtrar criativos de uma campanha." },
      de: { type: "string", description: "Data inicial YYYY-MM-DD." },
      ate: { type: "string", description: "Data final YYYY-MM-DD." },
      ordenar_por: { type: "string", enum: ["spend", "conversions", "conversion_value", "ctr", "clicks", "impressions", "leads"] },
      limite: { type: "number", description: "Quantidade máxima de anúncios (1 a 25)." },
    },
  },
  async run(input, ctx) {
    const accountIds = await resolveAccountIds(ctx, input.dashboard_id);
    if (!accountIds.length) return { ads: [], note: "Nenhuma conta ativa neste escopo." };
    const { from, to } = clampRange(ctx.today, input.de, input.ate, 30);

    let adsQ = ctx.db
      .from("ads")
      .select("id, name, format, status, headline, campaign_id")
      .eq("workspace_id", ctx.workspaceId)
      .in("ad_account_id", accountIds)
      .limit(500);
    if (input.campaign_id) adsQ = adsQ.eq("campaign_id", input.campaign_id);
    const { data: ads } = await adsQ;
    const adMap = new Map((ads ?? []).map((a) => [a.id, a]));
    if (!adMap.size) return { ads: [], note: "Nenhum anúncio encontrado neste escopo." };

    const adIds = [...adMap.keys()];
    const { data: rows } = await ctx.db
      .from("insights_ad_daily")
      .select("ad_id, spend, impressions, reach, clicks, conversions, conversion_value, leads, video_thruplays, post_engagement")
      .eq("workspace_id", ctx.workspaceId)
      .in("ad_id", adIds.slice(0, 300))
      .gte("date", from)
      .lte("date", to)
      .limit(8000);

    const byAd = new Map<
      string,
      { spend: number; impressions: number; reach: number; clicks: number; conversions: number; conversion_value: number; leads: number; thruplays: number; engagement: number }
    >();
    for (const r of rows ?? []) {
      const cur = byAd.get(r.ad_id) ?? { spend: 0, impressions: 0, reach: 0, clicks: 0, conversions: 0, conversion_value: 0, leads: 0, thruplays: 0, engagement: 0 };
      cur.spend += num(r.spend);
      cur.impressions += num(r.impressions);
      cur.reach += num(r.reach);
      cur.clicks += num(r.clicks);
      cur.conversions += num(r.conversions);
      cur.conversion_value += num(r.conversion_value);
      cur.leads += num(r.leads);
      cur.thruplays += num(r.video_thruplays);
      cur.engagement += num(r.post_engagement);
      byAd.set(r.ad_id, cur);
    }

    const sortKey = ctx.hideSpend && input.ordenar_por === "spend" ? "conversions" : input.ordenar_por;
    const list = [...byAd.entries()]
      .map(([id, agg]) => {
        const meta = adMap.get(id);
        const metrics = formatMetrics(agg, ctx.hideSpend);
        return {
          ad_id: id,
          name: meta?.name ?? id,
          format: meta?.format ?? null,
          status: meta?.status ?? null,
          headline: meta?.headline ?? null,
          video_thruplays: Math.round(agg.thruplays),
          post_engagement: Math.round(agg.engagement),
          avg_daily_reach_ratio: agg.reach > 0 ? round2(agg.impressions / agg.reach) : null,
          ...metrics,
          _sort: sortKey === "ctr" ? (metrics.ctr_pct ?? 0) : num((metrics as Record<string, unknown>)[sortKey]),
        };
      })
      .sort((a, b) => b._sort - a._sort)
      .slice(0, input.limite)
      .map(({ _sort: _, ...rest }) => rest);

    return { period: { from, to }, total_ads: byAd.size, ads: list };
  },
};

// 6. segmentacoes
const SegmentacoesInput = z.object({
  dashboard_id: UuidOpt,
  dimensao: z.string().trim().min(1).max(40).optional(),
  de: DateStr.optional(),
  ate: DateStr.optional(),
  limite: z.number().int().min(1).max(30).default(15),
});
export const segmentacoesTool: AgentTool<z.infer<typeof SegmentacoesInput>> = {
  name: "segmentacoes",
  description: "Agrega desempenho por segmentação (idade, gênero, posicionamento, dispositivo, região etc.) de insights_breakdown_daily.",
  inputSchema: SegmentacoesInput,
  jsonSchema: {
    type: "object",
    properties: {
      dashboard_id: { type: "string", description: "UUID opcional do dashboard." },
      dimensao: { type: "string", description: "Dimensão opcional (ex.: age, gender, placement, device, country)." },
      de: { type: "string", description: "Data inicial YYYY-MM-DD." },
      ate: { type: "string", description: "Data final YYYY-MM-DD." },
      limite: { type: "number", description: "Máximo de fatias retornadas (1 a 30)." },
    },
  },
  async run(input, ctx) {
    const accountIds = await resolveAccountIds(ctx, input.dashboard_id);
    if (!accountIds.length) return { breakdowns: [] };
    const { from, to } = clampRange(ctx.today, input.de, input.ate, 30);

    let q = ctx.db
      .from("insights_breakdown_daily")
      .select("dimension, value, spend, impressions, clicks, conversions, conversion_value, leads")
      .eq("workspace_id", ctx.workspaceId)
      .in("ad_account_id", accountIds)
      .gte("date", from)
      .lte("date", to)
      .limit(8000);
    if (input.dimensao) q = q.eq("dimension", input.dimensao);
    const { data } = await q;

    const map = new Map<string, { dimension: string; value: string; spend: number; impressions: number; clicks: number; conversions: number; conversion_value: number; leads: number }>();
    for (const r of data ?? []) {
      const k = `${r.dimension}::${r.value}`;
      const cur = map.get(k) ?? { dimension: r.dimension, value: r.value, spend: 0, impressions: 0, clicks: 0, conversions: 0, conversion_value: 0, leads: 0 };
      cur.spend += num(r.spend);
      cur.impressions += num(r.impressions);
      cur.clicks += num(r.clicks);
      cur.conversions += num(r.conversions);
      cur.conversion_value += num(r.conversion_value);
      cur.leads += num(r.leads);
      map.set(k, cur);
    }

    const list = [...map.values()]
      .sort((a, b) => (ctx.hideSpend ? b.conversions - a.conversions : b.spend - a.spend))
      .slice(0, input.limite)
      .map((item) => ({ dimension: item.dimension, value: item.value, ...formatMetrics(item, ctx.hideSpend) }));

    return { period: { from, to }, breakdowns: list };
  },
};

// 7. termos_de_busca
const TermosDeBuscaInput = z.object({
  dashboard_id: UuidOpt,
  de: DateStr.optional(),
  ate: DateStr.optional(),
  limite: z.number().int().min(1).max(30).default(15),
});
export const termosDeBuscaTool: AgentTool<z.infer<typeof TermosDeBuscaInput>> = {
  name: "termos_de_busca",
  description: "Lista os principais termos de busca (Google Ads) no período com gasto, cliques, conversões e receita.",
  inputSchema: TermosDeBuscaInput,
  jsonSchema: {
    type: "object",
    properties: {
      dashboard_id: { type: "string", description: "UUID opcional do dashboard." },
      de: { type: "string", description: "Data inicial YYYY-MM-DD." },
      ate: { type: "string", description: "Data final YYYY-MM-DD." },
      limite: { type: "number", description: "Máximo de termos (1 a 30)." },
    },
  },
  async run(input, ctx) {
    const accountIds = await resolveAccountIds(ctx, input.dashboard_id);
    if (!accountIds.length) return { search_terms: [] };
    const { from, to } = clampRange(ctx.today, input.de, input.ate, 30);

    const { data } = await ctx.db
      .from("insights_search_term_daily")
      .select("search_term, match_type, spend, impressions, clicks, conversions, conversion_value")
      .eq("workspace_id", ctx.workspaceId)
      .in("ad_account_id", accountIds)
      .gte("date", from)
      .lte("date", to)
      .limit(5000);

    const map = new Map<string, { search_term: string; match_type: string; spend: number; impressions: number; clicks: number; conversions: number; conversion_value: number }>();
    for (const r of data ?? []) {
      const k = `${r.search_term}::${r.match_type}`;
      const cur = map.get(k) ?? { search_term: r.search_term, match_type: r.match_type, spend: 0, impressions: 0, clicks: 0, conversions: 0, conversion_value: 0 };
      cur.spend += num(r.spend);
      cur.impressions += num(r.impressions);
      cur.clicks += num(r.clicks);
      cur.conversions += num(r.conversions);
      cur.conversion_value += num(r.conversion_value);
      map.set(k, cur);
    }

    const list = [...map.values()]
      .sort((a, b) => (ctx.hideSpend ? b.clicks - a.clicks : b.spend - a.spend))
      .slice(0, input.limite)
      .map((item) => ({ search_term: item.search_term, match_type: item.match_type, ...formatMetrics(item, ctx.hideSpend) }));

    return { period: { from, to }, search_terms: list };
  },
};

// 8. alertas_rastreamento
const AlertasRastreamentoInput = z.object({
  dashboard_id: UuidOpt,
});
export const alertasRastreamentoTool: AgentTool<z.infer<typeof AlertasRastreamentoInput>> = {
  name: "alertas_rastreamento",
  description: "Lista alertas abertos de rastreamento (pixel, API de Conversões, inconsistências de eventos) das contas visíveis.",
  inputSchema: AlertasRastreamentoInput,
  jsonSchema: {
    type: "object",
    properties: {
      dashboard_id: { type: "string", description: "UUID opcional do dashboard." },
    },
  },
  async run(input, ctx) {
    const accountIds = await resolveAccountIds(ctx, input.dashboard_id);
    if (!accountIds.length) return { alerts: [] };
    const { data } = await ctx.db
      .from("tracking_alerts")
      .select("id, rule, severity, since, event, pixel_id, campaign_id, details, last_seen")
      .eq("workspace_id", ctx.workspaceId)
      .in("ad_account_id", accountIds)
      .is("resolved_at", null)
      .order("last_seen", { ascending: false })
      .limit(MAX_ROWS);

    return { alerts: data ?? [] };
  },
};

// 9. insights_automaticos
const InsightsAutomaticosInput = z.object({
  dashboard_id: UuidOpt,
});
export const insightsAutomaticosTool: AgentTool<z.infer<typeof InsightsAutomaticosInput>> = {
  name: "insights_automaticos",
  description: "Retorna os destaques e alertas automáticos já calculados pelo VYZ para um dashboard (ou para os 3 dashboards mais recentes).",
  inputSchema: InsightsAutomaticosInput,
  jsonSchema: {
    type: "object",
    properties: {
      dashboard_id: { type: "string", description: "UUID opcional do dashboard." },
    },
  },
  async run(input, ctx) {
    const dashId = input.dashboard_id ?? ctx.dashboardId ?? undefined;
    let dashIds: string[] = [];
    if (dashId) {
      dashIds = [dashId];
    } else {
      const { data } = await ctx.db
        .from("dashboards")
        .select("id")
        .eq("workspace_id", ctx.workspaceId)
        .order("updated_at", { ascending: false })
        .limit(3);
      dashIds = (data ?? []).map((d) => d.id);
    }
    const insights = [];
    for (const id of dashIds) {
      try {
        const loaded = await loadLiveDashboard(id, { period: "30d", db: ctx.db, hideSpend: ctx.hideSpend });
        if (loaded.status === "ok") insights.push(...dashboardInsights(loaded, 6));
      } catch {
        // dashboard sem contas live ou inacessível: segue para os próximos
      }
    }
    return {
      insights: insights.slice(0, 15).map((i) => ({
        dashboard_id: i.dashboardId,
        dashboard_name: i.dashboardName,
        tone: i.tone,
        title: i.title,
        body: i.body,
        metric: i.metric ?? null,
        campaign_id: i.campaignId ?? null,
      })),
    };
  },
};

// 10. metas_do_dashboard
const MetasDoDashboardInput = z.object({
  dashboard_id: UuidOpt,
});
export const metasDoDashboardTool: AgentTool<z.infer<typeof MetasDoDashboardInput>> = {
  name: "metas_do_dashboard",
  description: "Lê as metas configuradas nos dashboards (orçamento mensal, meta de custo, margem e metas por métrica).",
  inputSchema: MetasDoDashboardInput,
  jsonSchema: {
    type: "object",
    properties: {
      dashboard_id: { type: "string", description: "UUID opcional do dashboard." },
    },
  },
  async run(input, ctx) {
    let q = ctx.db
      .from("dashboards")
      .select("id, name, client_name, goal_cents, margin, monthly_budget_cents, metric_goals")
      .eq("workspace_id", ctx.workspaceId)
      .order("updated_at", { ascending: false })
      .limit(MAX_ROWS);
    if (input.dashboard_id) q = q.eq("id", input.dashboard_id);
    const { data } = await q;
    return {
      dashboards: (data ?? []).map((d) => ({
        dashboard_id: d.id,
        name: d.name,
        client_name: d.client_name,
        goal_reais: !ctx.hideSpend && d.goal_cents ? round2(d.goal_cents / 100) : null,
        monthly_budget_reais: !ctx.hideSpend && d.monthly_budget_cents ? round2(d.monthly_budget_cents / 100) : null,
        margin_pct: d.margin ?? null,
        metric_goals: d.metric_goals ?? {},
      })),
    };
  },
};
