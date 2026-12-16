import "server-only";

// Leitura dos alertas para a tela, com o cliente do usuário (RLS: só as contas que ele vê).

import { byUrgency, type TrackingAlertDTO, type TrackingStatus } from "@/features/tracking/types";
import { todayInSaoPaulo } from "@/features/metrics/month";
import { isInfoRule, shiftDate, type Details, type RuleId, type Severity } from "@/features/tracking/rules";
import { fromPostgrest } from "@/server/supabase/errors";
import { createServerSupabase, type DB } from "@/server/supabase/server";

/** As contas Meta de um dashboard (as fontes dele). */
export async function dashboardMetaAccounts(dashboardId: string, db?: DB): Promise<string[]> {
  const client = db ?? (await createServerSupabase());
  const { data, error } = await client.from("dashboard_sources").select("account:ad_accounts!dashboard_sources_workspace_id_ad_account_id_fkey(id, platform_id)").eq("dashboard_id", dashboardId);
  if (error) throw fromPostgrest(error);
  return (data ?? []).flatMap((r) => (r.account && r.account.platform_id === "meta" ? [r.account.id] : []));
}

/**
 * A opção do dashboard de mostrar o selo no modo Apresentar e no link do cliente. Lida à parte
 * (não em DASHBOARD_COLUMNS): sem a coluna no banco, vale desligado e o dashboard abre normal.
 */
export async function dashboardShowsTracking(dashboardId: string, db?: DB): Promise<boolean> {
  const client = db ?? (await createServerSupabase());
  const { data, error } = await client.from("dashboards").select("show_tracking_alerts").eq("id", dashboardId).maybeSingle();
  if (error) return false;
  return !!data?.show_tracking_alerts;
}

/** Alertas abertos e a última verificação. Sem contas, nada (o selo não aparece). */
export async function getTrackingStatus(workspaceId: string, accountIds: string[], db?: DB): Promise<TrackingStatus | null> {
  if (!accountIds.length) return null;
  const client = db ?? (await createServerSupabase());
  const [alerts, accounts, checks] = await Promise.all([
    client
      .from("tracking_alerts")
      .select("id, rule, severity, ad_account_id, pixel_id, event, since, first_seen, last_seen, details")
      .eq("workspace_id", workspaceId)
      .in("ad_account_id", accountIds)
      .is("resolved_at", null),
    client.from("ad_accounts").select("id, name, currency").in("id", accountIds),
    client.from("tracking_checks").select("last_run_at, last_manual_at").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  // sem a tabela no banco (migration ainda não aplicada): o selo não aparece
  if (alerts.error) {
    console.warn("[vyz] rastreamento: alertas não lidos", alerts.error.message);
    return null;
  }
  if (accounts.error) throw fromPostgrest(accounts.error);
  const acc = new Map((accounts.data ?? []).map((a) => [a.id, a]));
  const list: TrackingAlertDTO[] = (alerts.data ?? []).map((a) => {
    const details = (a.details ?? {}) as Details;
    const { campaignName, ...rest } = details;
    return {
      id: a.id,
      rule: a.rule as RuleId,
      severity: a.severity as Severity,
      accountId: a.ad_account_id,
      accountName: acc.get(a.ad_account_id)?.name ?? "Conta",
      currency: acc.get(a.ad_account_id)?.currency ?? "BRL",
      campaignName: typeof campaignName === "string" ? campaignName : null,
      pixelId: a.pixel_id,
      event: a.event,
      since: a.since,
      firstSeen: a.first_seen,
      lastSeen: a.last_seen,
      details: rest,
    };
  });
  list.sort(byUrgency);
  return {
    alerts: list.filter((a) => !isInfoRule(a.rule)),
    notices: list.filter((a) => isInfoRule(a.rule)),
    accounts: accountIds.length,
    lastRunAt: checks.data?.last_run_at ?? null,
    lastManualAt: checks.data?.last_manual_at ?? null,
    lastDay: shiftDate(todayInSaoPaulo(), -1),
  };
}

/** Selo do dashboard: os alertas das contas Meta dele e a opção de mostrar ao cliente. Nunca derruba a página. */
export async function loadDashboardTracking(workspaceId: string, dashboardId: string, db?: DB): Promise<{ status: TrackingStatus; show: boolean } | null> {
  try {
    const client = db ?? (await createServerSupabase());
    const accounts = await dashboardMetaAccounts(dashboardId, client);
    const [status, show] = await Promise.all([getTrackingStatus(workspaceId, accounts, client), dashboardShowsTracking(dashboardId, client)]);
    return status ? { status, show } : null;
  } catch (err) {
    console.warn("[vyz] rastreamento: selo não carregado", err instanceof Error ? err.message : err);
    return null;
  }
}
