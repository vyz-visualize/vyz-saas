// GET|POST /api/cron/whatsapp?mode=daily|weekly
// Relatórios pelo WhatsApp da VYZ. daily (toda manhã, junto do resumo por
// push): resumo diário + alertas. weekly (segunda de manhã): resumo semanal.
// Só com "Authorization: Bearer <CRON_SECRET>". Workspace que perdeu o plano
// (ou a assinatura) para de receber; nada é apagado.

import { CRON_HEADERS, rejectCron } from "@/server/sync/cron";
import { createAdminSupabase } from "@/server/supabase/admin";
import type { ReportKind } from "@/features/whatsapp/templates";
import { ReportContext, sendAlerts, sendReport, wants, workspaceWhatsappKinds } from "@/server/whatsapp/service";

export const maxDuration = 300;

async function handle(request: Request) {
  const denied = rejectCron(request);
  if (denied) return denied;
  const mode = new URL(request.url).searchParams.get("mode") === "weekly" ? "weekly" : "daily";

  const started = Date.now();
  const db = createAdminSupabase();
  const { data: subs, error } = await db.from("whatsapp_subscriptions").select("*").not("verified_at", "is", null).is("opted_out_at", null).eq("paused", false);
  if (error) return Response.json({ ok: false, error: "unknown" }, { status: 500, headers: CRON_HEADERS });

  const ctx = new ReportContext(db);
  const allowedKinds = new Map<string, ReportKind[]>();
  let reports = 0;
  let alerts = 0;
  let skippedPlan = 0;
  for (const sub of subs ?? []) {
    if (Date.now() - started > (maxDuration - 40) * 1000) break;
    if (!allowedKinds.has(sub.workspace_id)) allowedKinds.set(sub.workspace_id, await workspaceWhatsappKinds(db, sub.workspace_id));
    const kinds = allowedKinds.get(sub.workspace_id) ?? [];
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
      console.error("[vyz] whatsapp cron", sub.id, err);
    }
  }
  return Response.json({ ok: true, mode, reports, alerts, skippedPlan }, { headers: CRON_HEADERS });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
