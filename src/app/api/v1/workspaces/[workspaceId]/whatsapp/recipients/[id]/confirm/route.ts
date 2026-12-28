import { z } from "zod";
import { apiError, apiJson } from "@/server/auth/bearer";
import { createAdminSupabase } from "@/server/supabase/admin";
import { handleWhatsappApiError, resolveWhatsappApiSession } from "@/server/whatsapp/api-auth";
import { confirmWorkspaceRecipientCode } from "@/server/whatsapp/recipients";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ workspaceId: string; id: string }> },
) {
  const { workspaceId, id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return apiError("validation", "Destinatário inválido.", 400);
  const auth = await resolveWhatsappApiSession(request, workspaceId);
  if (!auth.ok) return auth.response;
  let body: { code?: string };
  try {
    body = (await request.json()) as { code?: string };
  } catch {
    return apiError("validation", "Corpo JSON inválido.", 400);
  }
  try {
    const recipient = await confirmWorkspaceRecipientCode(
      createAdminSupabase(),
      auth.value.session,
      id,
      body?.code ?? "",
      auth.value.source,
    );
    return apiJson({ recipient });
  } catch (err) {
    return handleWhatsappApiError(err, "Não foi possível confirmar o código.");
  }
}
