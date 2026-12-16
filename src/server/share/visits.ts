import "server-only";

// Visitas ao link público (/r/<token>) para a aba Acessos do workspace. A página aberta manda
// um sinal quando o dashboard aparece, ao trocar de tela, a cada 30 s com a aba visível e ao sair
// (src/features/share/VisitTracker.tsx). Aqui: limite por IP, robôs fora, token conferido
// pelo hash e a gravação no banco (record_share_visit confere de novo se o link vale). A visita
// nova soma 1 no contador do link (view_count) e entra no histórico (share_link.viewed).
// Do visitante fica só o tipo de aparelho: nada de IP nem navegador nesta tabela.

import { after } from "next/server";
import { z } from "zod";
import { deviceFromUserAgent, isBotUserAgent } from "@/features/projects/client-activity";
import { SHARE_TOKEN_RE } from "@/features/share/links";
import { notifyClientVisit } from "@/server/push/client-visit";
import { hitRateLimit } from "@/server/security/rate-limit";
import { logActivity } from "@/server/history/log";
import { createAdminSupabase } from "@/server/supabase/admin";
import { hashShareToken } from "./token";

export const VisitPing = z.object({
  token: z.string().regex(SHARE_TOKEN_RE),
  visit: z.uuid(),
  page: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .nullish(),
  seconds: z.number().int().min(0).max(120),
});

export type PingResult = "ok" | "ignored" | "invalid" | "rate_limited";

export async function recordVisitPing(input: unknown, ctx: { ip: string | null; userAgent: string | null }): Promise<PingResult> {
  const parsed = VisitPing.safeParse(input);
  if (!parsed.success) return "invalid";
  if (isBotUserAgent(ctx.userAgent)) return "ignored";
  if (!(await hitRateLimit("share_ping_ip", ctx.ip))) return "rate_limited";

  const p = parsed.data;
  const admin = createAdminSupabase();
  const { data: link, error } = await admin.from("share_links").select("id, workspace_id, dashboard_id").eq("token_hash", hashShareToken(p.token)).maybeSingle();
  if (error) {
    console.error("[vyz] visita do link", error.message);
    return "ignored";
  }
  if (!link) return "ignored";
  // visita nova (o primeiro sinal da aba, que só sai com o dashboard na tela): conta no link
  const { data: seen } = await admin.from("share_visits").select("id").eq("id", p.visit).maybeSingle();
  const { data: recorded, error: e } = await admin.rpc("record_share_visit", {
    p_link_id: link.id,
    p_visit_id: p.visit,
    p_page: p.page ?? "",
    p_seconds: p.seconds,
    p_device: deviceFromUserAgent(ctx.userAgent) ?? "",
  });
  if (e) console.error("[vyz] visita do link", e.message);
  if (!e && recorded && !seen) {
    after(async () => {
      const { data: cur } = await admin.from("share_links").select("view_count").eq("id", link.id).maybeSingle();
      const { error: c } = await admin.from("share_links").update({ view_count: (cur?.view_count ?? 0) + 1, last_viewed_at: new Date().toISOString() }).eq("id", link.id);
      if (c) console.error("[vyz] contador do link", c.message);
      await logActivity({ workspaceId: link.workspace_id, event: "share_link.viewed", entityType: "share_link", entityId: link.id, metadata: { dashboard_id: link.dashboard_id } });
    });
  }
  // primeira batida da visita: avisa quem compartilhou (uma vez por dia por pessoa), depois da resposta
  if (!e && p.seconds === 0) after(() => notifyClientVisit(link.id));
  return "ok";
}
