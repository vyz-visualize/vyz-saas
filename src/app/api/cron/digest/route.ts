// GET|POST /api/cron/digest
// Rotina diária (de manhã): 1) gera as tarefas automáticas do A Fazer em cada
// workspace com plano ativo (idempotente pela insight_key) e 2) manda por push,
// para cada usuário com o app instalado, a análise mais importante do
// workspace padrão dele. Cada pessoa recebe só o que escolheu em Notificações
// (notification_preferences): resumo ligado ou não, tipos de destaque, tarefas
// novas, dashboards silenciados e "só dias úteis". O cliente de um parceiro
// (sem organização própria) recebe o destaque dos dashboards compartilhados com
// ele. No fim, vence as senhas provisórias que ninguém trocou.
// Só com "Authorization: Bearer <CRON_SECRET>".

import { dashboardInsights, type Insight } from "@/features/insights/insights";
import { pickDigestInsight, quietToday } from "@/features/notifications/prefs";
import { loadLiveDashboard } from "@/server/analytics/queries";
import { CRON_HEADERS, rejectCron } from "@/server/sync/cron";
import { loadWorkspaceInsights, userProjectIds } from "@/server/insights/load";
import { loadPrefsOf } from "@/server/push/preferences";
import { pushConfigured, sendPush, type PushTarget } from "@/server/push/send";
import { clientGrants, expireTempPasswords } from "@/server/share/client-access";
import { createAdminSupabase } from "@/server/supabase/admin";
import { generateAutoTasks } from "@/server/todo/automation";

export const maxDuration = 300;

const money = (v: number | null, currency: string) => (v === null ? null : new Intl.NumberFormat("pt-BR", { style: "currency", currency, maximumFractionDigits: 0 }).format(v));

async function handle(request: Request) {
  const denied = rejectCron(request);
  if (denied) return denied;
  const started = Date.now();
  const db = createAdminSupabase();
  // o mesmo workspace serve vários usuários: calcula uma vez
  const cache = new Map<string, Awaited<ReturnType<typeof loadWorkspaceInsights>> | null>();

  // 1. A Fazer: tarefas a partir das análises (metade do tempo, no máximo)
  const tasks = { workspaces: 0, created: 0, closed: 0 };
  // tarefas novas de hoje por organização (para o aviso "o VYZ criou tarefas")
  const createdIn = new Map<string, number>();
  const { data: active } = await db.from("workspace_access").select("workspace_id").eq("has_access", true);
  const activeIds = (active ?? []).map((a) => a.workspace_id).filter((id): id is string => !!id);
  const { data: zones } = activeIds.length ? await db.from("workspaces").select("id, timezone").in("id", activeIds) : { data: [] };
  const zoneOf = new Map((zones ?? []).map((w) => [w.id, w.timezone]));
  for (const workspaceId of activeIds) {
    if (Date.now() - started > (maxDuration / 2) * 1000) break;
    const a = { workspace_id: workspaceId };
    const timeZone = zoneOf.get(workspaceId) || "America/Sao_Paulo";
    try {
      const loaded = await loadWorkspaceInsights(db, a.workspace_id, "7d", 10);
      cache.set(a.workspace_id, loaded);
      const r = await generateAutoTasks(db, a.workspace_id, { timeZone, loaded });
      tasks.workspaces++;
      tasks.created += r.created;
      tasks.closed += r.closed;
      if (r.created > 0) createdIn.set(a.workspace_id, r.created);
    } catch (err) {
      console.error("[vyz] cron digest: a fazer", a.workspace_id, err);
    }
  }

  // senhas provisórias de clientes que ninguém trocou no prazo
  const expired = await expireTempPasswords().catch((err) => {
    console.error("[vyz] cron digest: senhas provisórias", err);
    return 0;
  });

  // 2. resumo por push
  const cfg = pushConfigured();
  if (!cfg.ios && !cfg.android) return Response.json({ ok: true, tasks, expired, error: "push:not_configured" }, { headers: CRON_HEADERS });
  const { data: tokens, error } = await db.from("push_tokens").select("user_id, token, platform");
  if (error) return Response.json({ ok: false, tasks, error: "unknown" }, { status: 500, headers: CRON_HEADERS });

  const byUser = new Map<string, PushTarget[]>();
  for (const t of tokens ?? []) byUser.set(t.user_id, [...(byUser.get(t.user_id) ?? []), { token: t.token, platform: t.platform as PushTarget["platform"] }]);

  const prefsOf = await loadPrefsOf(db, [...byUser.keys()]);
  const now = new Date();
  let sent = 0;
  let users = 0;
  for (const [userId, targets] of byUser) {
    if (Date.now() - started > (maxDuration - 40) * 1000) break;
    const prefs = prefsOf.get(userId)!;
    const [{ data: profile }, { data: members }] = await Promise.all([
      db.from("profiles").select("default_workspace_id").eq("id", userId).maybeSingle(),
      db.from("workspace_members").select("workspace_id, workspace:workspaces!inner(name)").eq("user_id", userId).order("created_at"),
    ]);
    const member = members?.find((m) => m.workspace_id === profile?.default_workspace_id) ?? members?.[0];
    if (!member) {
      // cliente de um parceiro: o destaque dos dashboards compartilhados com ele
      if (!prefs.digest || quietToday(prefs, now, "America/Sao_Paulo")) continue;
      try {
        const grants = (await clientGrants(userId)).slice(0, 6);
        const found: Insight[] = [];
        for (const g of grants) {
          const d = await loadLiveDashboard(g.dashboardId, { period: "7d", db, hideSpend: g.hideSpend }).catch(() => null);
          if (d) found.push(...dashboardInsights(d, 4));
        }
        const top = pickDigestInsight(prefs, found.sort((a, b) => b.weight - a.weight));
        if (!top) continue;
        const r = await sendPush(targets, { title: top.title, body: top.body.slice(0, 220), data: { dashboardId: top.dashboardId, ...(top.metric ? { metric: top.metric } : {}) } });
        sent += r.sent;
        users++;
      } catch (err) {
        console.error("[vyz] cron digest: cliente", userId, err);
      }
      continue;
    }
    const zone = zoneOf.get(member.workspace_id) || "America/Sao_Paulo";
    if (quietToday(prefs, now, zone)) continue;
    // tarefas novas do VYZ no A Fazer (quem deixou esse aviso ligado)
    const fresh = createdIn.get(member.workspace_id) ?? 0;
    if (fresh > 0 && prefs.tasks) {
      const r = await sendPush(targets, { title: fresh === 1 ? "O VYZ criou 1 tarefa para você" : `O VYZ criou ${fresh} tarefas para você`, body: "Abra o A Fazer para ver o que fazer primeiro, por prioridade e prazo.", data: { screen: "a-fazer" } });
      sent += r.sent;
    }
    if (!prefs.digest) continue;
    const { data: access } = await db.from("workspace_access").select("has_access").eq("workspace_id", member.workspace_id).maybeSingle();
    if (!access?.has_access) continue;
    // só o que a pessoa vê no painel: os workspaces (projetos) dela
    const ids = await userProjectIds(db, member.workspace_id, userId).catch(() => [] as string[]);
    const key = ids ? `${member.workspace_id}:${[...ids].sort().join(",")}` : member.workspace_id;
    if (!cache.has(key)) cache.set(key, await loadWorkspaceInsights(db, member.workspace_id, "7d", 10, ids).catch(() => null));
    const result = cache.get(key);
    // o mais importante entre os tipos que a pessoa quer, fora os dashboards silenciados
    const top = result ? pickDigestInsight(prefs, result.insights) : undefined;
    if (!result || !top) continue;
    const spend = result.pulse.reduce((n, p) => n + (p.spend ?? 0), 0);
    const currency = result.pulse[0]?.currency ?? "BRL";
    const lead = result.pulse.length ? `${money(spend, currency)} investidos em 7 dias. ` : "";
    const r = await sendPush(targets, {
      title: top.title,
      body: `${lead}${top.body}`.slice(0, 220),
      data: { dashboardId: top.dashboardId, ...(top.campaignId ? { campaignId: top.campaignId } : {}), ...(top.metric ? { metric: top.metric } : {}) },
    });
    sent += r.sent;
    users++;
  }
  return Response.json({ ok: true, tasks, expired, users, sent }, { headers: CRON_HEADERS });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
