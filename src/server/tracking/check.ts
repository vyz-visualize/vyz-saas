import "server-only";

// Verificação de rastreamento de uma organização: lê os números diários já sincronizados das
// contas Meta ligadas (35 dias: 28 de base + 7 de janela), roda as regras da camada B e grava
// o resultado em tracking_alerts (abre, atualiza ou resolve sozinho, sem duplicar). Depois, a
// camada A: a saúde dos pixels, lida na Meta (pixels.ts).
// Roda depois da sincronização de anúncios (cron) e pelo botão "Verificar agora".

import { todayIn } from "@/features/todo/logic";
import { TRACKING_LIMITS } from "@/features/tracking/config";
import { reconcile, type OpenAlert } from "@/features/tracking/reconcile";
import { evaluateAccount, isInfoRule, shiftDate, type DayMetrics, type FiredAlert, type RuleId, type Scope } from "@/features/tracking/rules";
import { createAdminSupabase } from "@/server/supabase/admin";
import { fromPostgrest } from "@/server/supabase/errors";
import type { DB } from "@/server/supabase/server";
import { notifyTrackingAlerts } from "./notify";
import { checkWorkspacePixels, type PixelCheck } from "./pixels";

/** O pixel é da Meta: as regras olham só as contas Meta. */
const PLATFORM = "meta";
const PAGE = 1000;
const WINDOW_DAYS = TRACKING_LIMITS.baseDays + 7;

export type CheckSummary = { accounts: number; fired: number; opened: number; resolved: number; pixels: number };

type InsightRow = {
  ad_account_id: string;
  campaign_id: string;
  date: string;
  spend: number;
  clicks: number;
  link_clicks: number | null;
  landing_page_views: number | null;
  initiate_checkout: number | null;
  conversions: number;
  conversion_value: number;
  leads: number | null;
};

/** Todas as linhas (o PostgREST devolve no máximo 1000 por vez). */
async function readInsights(db: DB, accountIds: string[], from: string): Promise<InsightRow[]> {
  const out: InsightRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db
      .from("insights_campaign_daily")
      .select("ad_account_id, campaign_id, date, spend, clicks, link_clicks, landing_page_views, initiate_checkout, conversions, conversion_value, leads")
      .in("ad_account_id", accountIds)
      .gte("date", from)
      .order("date")
      .order("campaign_id")
      .range(offset, offset + PAGE - 1);
    if (error) throw fromPostgrest(error);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

const toDay = (r: InsightRow): DayMetrics => ({
  date: r.date,
  spend: Number(r.spend) || 0,
  // cliques no link (Meta); sem o campo, os cliques
  clicks: Number(r.link_clicks ?? r.clicks) || 0,
  landingPageViews: Number(r.landing_page_views) || 0,
  purchases: Number(r.conversions) || 0,
  revenue: Number(r.conversion_value) || 0,
  checkouts: Number(r.initiate_checkout) || 0,
  leads: Number(r.leads) || 0,
});

/** Soma as campanhas por dia: a conta inteira. */
function accountDays(rows: DayMetrics[]): DayMetrics[] {
  const byDate = new Map<string, DayMetrics>();
  for (const d of rows) {
    const acc = byDate.get(d.date);
    if (!acc) byDate.set(d.date, { ...d });
    else for (const k of ["spend", "clicks", "landingPageViews", "purchases", "revenue", "checkouts", "leads"] as const) acc[k] += d[k];
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Roda as regras nas contas Meta ligadas da organização e grava os alertas. */
export async function checkWorkspaceTracking(workspaceId: string, opts: { db?: DB; now?: Date; manual?: boolean } = {}): Promise<CheckSummary> {
  const db = opts.db ?? createAdminSupabase();
  const now = opts.now ?? new Date();

  const { data: accounts, error: accErr } = await db
    .from("ad_accounts")
    .select("id, name, timezone")
    .eq("workspace_id", workspaceId)
    .eq("platform_id", PLATFORM)
    .eq("is_enabled", true)
    .not("connection_id", "is", null);
  if (accErr) throw fromPostgrest(accErr);

  const fired: FiredAlert[] = [];
  const checked: string[] = [];
  if (accounts?.length) {
    // o último dia completo de cada conta (ontem, no fuso dela)
    const lastOf = new Map(accounts.map((a) => [a.id, shiftDate(todayIn(a.timezone || "America/Sao_Paulo", now), -1)]));
    const earliest = [...lastOf.values()].sort()[0];
    const rows = await readInsights(
      db,
      accounts.map((a) => a.id),
      shiftDate(earliest, -(WINDOW_DAYS - 1)),
    );
    const campaignIds = [...new Set(rows.map((r) => r.campaign_id))];
    const names = new Map<string, string>();
    for (let i = 0; i < campaignIds.length; i += 200) {
      const { data, error } = await db.from("ad_campaigns").select("id, name").in("id", campaignIds.slice(i, i + 200));
      if (error) throw fromPostgrest(error);
      for (const c of data ?? []) names.set(c.id, c.name);
    }

    for (const a of accounts) {
      const mine = rows.filter((r) => r.ad_account_id === a.id);
      checked.push(a.id);
      if (!mine.length) continue;
      const byCampaign = new Map<string, DayMetrics[]>();
      for (const r of mine) {
        const list = byCampaign.get(r.campaign_id) ?? [];
        list.push(toDay(r));
        byCampaign.set(r.campaign_id, list);
      }
      const account: Scope = { accountId: a.id, accountName: a.name, campaignId: null, campaignName: null, days: accountDays(mine.map(toDay)) };
      const campaigns: Scope[] = [...byCampaign].map(([id, days]) => ({ accountId: a.id, accountName: a.name, campaignId: id, campaignName: names.get(id) ?? null, days }));
      fired.push(...evaluateAccount(account, campaigns, lastOf.get(a.id)!));
    }
  }

  const stamp = now.toISOString();
  const numbers = await applyAlerts(db, workspaceId, "B%", fired, checked, stamp);

  // camada A (pixel, lida na Meta): um erro aqui não perde o resultado da camada B
  let pixels: PixelCheck | null = null;
  try {
    pixels = await checkWorkspacePixels(workspaceId, { db, now, today: todayIn("America/Sao_Paulo", now) });
  } catch (err) {
    console.error("[vyz] rastreamento: camada A falhou", workspaceId, err instanceof Error ? err.message : err);
  }
  const pixel = pixels ? await applyAlerts(db, workspaceId, "A%", pixels.fired, pixels.checked, stamp) : { opened: 0, resolved: 0 };

  const { error: stampErr } = await db
    .from("tracking_checks")
    .upsert({ workspace_id: workspaceId, last_run_at: stamp, ...(opts.manual ? { last_manual_at: stamp } : {}) }, { onConflict: "workspace_id" });
  if (stampErr) throw fromPostgrest(stampErr);

  return {
    accounts: checked.length,
    fired: fired.length + (pixels?.fired.filter((a) => !isInfoRule(a.rule)).length ?? 0),
    opened: numbers.opened + pixel.opened,
    resolved: numbers.resolved + pixel.resolved,
    pixels: pixels?.pixels ?? 0,
  };
}

/**
 * Grava o resultado de uma camada (rule like "B%" ou "A%"): abre os novos, atualiza os que
 * continuam e resolve os que pararam, só nas contas olhadas.
 */
async function applyAlerts(db: DB, workspaceId: string, layer: "A%" | "B%", fired: FiredAlert[], checked: string[], stamp: string) {
  const { data: open, error: openErr } = await db
    .from("tracking_alerts")
    .select("id, rule, ad_account_id, campaign_id, pixel_id, event")
    .eq("workspace_id", workspaceId)
    .is("resolved_at", null)
    .like("rule", layer);
  if (openErr) throw fromPostgrest(openErr);
  const openAlerts: OpenAlert[] = (open ?? []).map((o) => ({ id: o.id, rule: o.rule as RuleId, accountId: o.ad_account_id, campaignId: o.campaign_id, pixelId: o.pixel_id, event: o.event }));
  const plan = reconcile(openAlerts, fired, checked);
  const details = (a: FiredAlert) => (a.campaignName ? { ...a.details, campaignName: a.campaignName } : a.details);

  if (plan.insert.length) {
    const { data: inserted, error } = await db
      .from("tracking_alerts")
      .insert(
        plan.insert.map((a) => ({
          workspace_id: workspaceId,
          ad_account_id: a.accountId,
          campaign_id: a.campaignId,
          pixel_id: a.pixelId,
          event: a.event,
          rule: a.rule,
          severity: a.severity,
          since: a.since,
          details: details(a),
          first_seen: stamp,
          last_seen: stamp,
        })),
      )
      .select("id, rule, severity");
    if (error) throw fromPostgrest(error);
    // ponto de extensão do WhatsApp (vyz_alerta): desligado por enquanto (ver notify.ts); a informação "sem acesso" não é aviso
    await notifyTrackingAlerts(workspaceId, (inserted ?? []).filter((a) => !isInfoRule(a.rule)), { db });
  }
  // B: o "desde" vem dos dados (o primeiro dia da sequência) e pode mudar; A: é o dia em que abriu
  for (const t of plan.touch) {
    const { error } = await db.from("tracking_alerts").update({ last_seen: stamp, severity: t.alert.severity, ...(layer === "B%" ? { since: t.alert.since } : {}), details: details(t.alert) }).eq("id", t.id);
    if (error) throw fromPostgrest(error);
  }
  if (plan.resolve.length) {
    const { error } = await db.from("tracking_alerts").update({ resolved_at: stamp }).in("id", plan.resolve);
    if (error) throw fromPostgrest(error);
  }
  return { opened: plan.insert.length, resolved: plan.resolve.length };
}

/**
 * Depois da sincronização: verifica as organizações das contas Meta sincronizadas com sucesso.
 * Um erro numa não para as outras; para quando o tempo acaba (a próxima rodada continua).
 */
export async function checkTrackingAfterSync(syncedAccountIds: string[], opts: { deadline?: number } = {}): Promise<{ workspaces: number; failed: number }> {
  if (!syncedAccountIds.length) return { workspaces: 0, failed: 0 };
  const db = createAdminSupabase();
  const { data, error } = await db.from("ad_accounts").select("workspace_id").in("id", syncedAccountIds).eq("platform_id", PLATFORM);
  if (error) throw fromPostgrest(error);
  let done = 0;
  let failed = 0;
  for (const id of new Set((data ?? []).map((a) => a.workspace_id))) {
    if (opts.deadline && Date.now() > opts.deadline) break;
    try {
      await checkWorkspaceTracking(id, { db });
      done++;
    } catch (err) {
      failed++;
      console.error("[vyz] rastreamento: verificação falhou", id, err instanceof Error ? err.message : err);
    }
  }
  return { workspaces: done, failed };
}
