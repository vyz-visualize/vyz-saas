// /api/cron/whatsapp?mode=daily|weekly
// Agendado pelo Vercel Cron:
// - Expira convites pendentes de whatsapp_recipients após 48h
// - Percorre whatsapp_subscriptions (gestor) e whatsapp_recipients (clientes/equipe)
// - Respeita plano ativo, escopo isolado, blocos escolhidos e limite de alertas

import type { ReportKind } from "@/features/whatsapp/templates";
import { CRON_HEADERS, rejectCron } from "@/server/sync/cron";
import { createAdminSupabase } from "@/server/supabase/admin";
import {
  expirePendingRecipients,
  recipientWants,
  sendRecipientAlerts,
  sendRecipientReport,
} from "@/server/whatsapp/recipients";
import { ReportContext, sendAlerts, sendReport, wants, workspaceWhatsappKinds } from "@/server/whatsapp/service";

export const maxDuration = 300;

async function handle(request: Request) {
  const denied = rejectCron(request);
  if (denied) return denied;
  const mode = new URL(request.url).searchParams.get("mode") === "weekly" ? "weekly" : "daily";

  const started = Date.now();
  const db = createAdminSupabase();

  const expired = await expirePendingRecipients(db).catch((err) => {
    console.error("[vyz] whatsapp cron expire", err);
    return 0;
  });

  const [{ data: subs, error: subsError }, { data: recips, error: recipsError }] = await Promise.all([
    db.from("whatsapp_subscriptions").select("*").not("verified_at", "is", null).is("opted_out_at", null).eq("paused", false),
    db.from("whatsapp_recipients").select("*").eq("status", "active").not("verified_at", "is", null).is("opted_out_at", null).eq("paused", false),
  ]);

  if (subsError) return Response.json({ ok: false, error: "unknown" }, { status: 500, headers: CRON_HEADERS });
  if (recipsError) console.error("[vyz] whatsapp cron recipients query", recipsError);

  const ctx = new ReportContext(db);
  const allowedKinds = new Map<string, ReportKind[]>();
  const getKinds = async (workspaceId: string) => {
    if (!allowedKinds.has(workspaceId)) allowedKinds.set(workspaceId, await workspaceWhatsappKinds(db, workspaceId));
    return allowedKinds.get(workspaceId) ?? [];
  };

  let reports = 0;
  let alerts = 0;
  let recipientReports = 0;
  let recipientAlerts = 0;
  let skippedPlan = 0;

  // 1. Inscrições próprias dos gestores (whatsapp_subscriptions)
  for (const sub of subs ?? []) {
    if (Date.now() - started > (maxDuration - 40) * 1000) break;
    const kinds = await getKinds(sub.workspace_id);
    if (kinds.length === 0) {
      skippedPlan++;
      continue;
    }
    try {
      if (mode === "weekly") {
        if (kinds.includes("semanal") && wants(sub, "semanal") && (await sendReport(ctx, sub, "semanal"))) reports++;
      } else {
        if (kinds.includes("diario") && wants(sub, "diario") && (await sendReport(ctx, sub, "diario"))) reports++;
        if (kinds.includes("alertas") && wants(sub, "alertas")) alerts += await sendAlerts(ctx, sub);
      }
    } catch (err) {
      console.error("[vyz] whatsapp cron sub", sub.id, err);
    }
  }

  // 2. Destinatários multi-clientes e equipe (whatsapp_recipients)
  for (const r of recips ?? []) {
    if (Date.now() - started > (maxDuration - 25) * 1000) break;
    const kinds = await getKinds(r.workspace_id);
    if (kinds.length === 0) {
      skippedPlan++;
      continue;
    }
    try {
      if (mode === "weekly") {
        if (kinds.includes("semanal") && recipientWants(r, "semanal")) {
          const sent = await sendRecipientReport(ctx, r, "semanal", "cron_weekly", null, "cron");
          if (sent && sent.status !== "failed") recipientReports++;
        }
      } else {
        if (kinds.includes("diario") && recipientWants(r, "diario")) {
          const sent = await sendRecipientReport(ctx, r, "diario", "cron_daily", null, "cron");
          if (sent && sent.status !== "failed") recipientReports++;
        }
        if (kinds.includes("alertas") && recipientWants(r, "alertas")) {
          recipientAlerts += await sendRecipientAlerts(ctx, r);
        }
      }
    } catch (err) {
      console.error("[vyz] whatsapp cron recipient", r.id, err);
    }
  }

  return Response.json(
    { ok: true, mode, reports, alerts, recipientReports, recipientAlerts, expired, skippedPlan },
    { headers: CRON_HEADERS },
  );
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
