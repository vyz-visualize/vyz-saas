// POST /api/v1/dashboards/:id/visit { visit, page?, seconds }: o cliente está com um
// dashboard compartilhado aberto no app. Mesmo registro das visitas do link do navegador
// (share_visits, aba Acessos): um sinal ao abrir e a cada 30 s com a tela aberta. Só vale
// para quem recebeu o dashboard; a equipe do parceiro não gera visita.

import { after } from "next/server";
import { z } from "zod";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { notifyClientVisit } from "@/server/push/client-visit";
import { hitRateLimit } from "@/server/security/rate-limit";
import { clientGrantFor } from "@/server/share/client-access";
import { createAdminSupabase } from "@/server/supabase/admin";

const Input = z.object({
  visit: z.uuid(),
  page: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .nullish(),
  seconds: z.number().int().min(0).max(120),
});

export async function POST(request: Request, ctx: RouteContext<"/api/v1/dashboards/[id]/visit">) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const parsed = Input.safeParse(await request.json().catch(() => null));
  if (!z.uuid().safeParse(id).success || !parsed.success) return apiError("validation", "Visita inválida.", 400);
  if (!(await hitRateLimit("client_visit_user", session.userId))) return apiError("rate_limited", "Muitas tentativas. Espere um pouco.", 429);
  try {
    const grant = await clientGrantFor(session.userId, id);
    // quem é da equipe abre sem contar visita
    if (!grant) return apiJson({ ok: true, counted: false });
    const admin = createAdminSupabase();
    const { error } = await admin.rpc("record_share_visit", { p_link_id: grant.linkId, p_visit_id: parsed.data.visit, p_page: parsed.data.page ?? "", p_seconds: parsed.data.seconds, p_device: "mobile" });
    if (error) console.error("[vyz] visita do app", error.message);
    if (parsed.data.seconds === 0) {
      // primeira batida da visita: contador do compartilhamento e o aviso a quem compartilhou, depois da resposta
      after(async () => {
        const { data: link } = await admin.from("share_links").select("view_count").eq("id", grant.linkId).maybeSingle();
        if (link) await admin.from("share_links").update({ view_count: link.view_count + 1, last_viewed_at: new Date().toISOString() }).eq("id", grant.linkId);
        await notifyClientVisit(grant.linkId);
      });
    }
    return apiJson({ ok: true, counted: true });
  } catch (err) {
    console.error("[vyz] api v1 visita", err);
    return apiError("unknown", "Não foi possível registrar a visita.", 500);
  }
}
