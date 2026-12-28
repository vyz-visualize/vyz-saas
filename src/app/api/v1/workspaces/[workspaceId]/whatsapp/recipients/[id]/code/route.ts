import { z } from "zod";
import { apiError, apiJson } from "@/server/auth/bearer";
import { createAdminSupabase } from "@/server/supabase/admin";
import { handleWhatsappApiError, resolveWhatsappApiSession } from "@/server/whatsapp/api-auth";
import { resendWorkspaceRecipientCode } from "@/server/whatsapp/recipients";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ workspaceId: string; id: string }> },
) {
  const { workspaceId, id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return apiError("validation", "Destinatário inválido.", 400);
  const auth = await resolveWhatsappApiSession(request, workspaceId);
  if (!auth.ok) return auth.response;
  try {
    const result = await resendWorkspaceRecipientCode(createAdminSupabase(), auth.value.session, id, auth.value.source);
    return apiJson(result);
  } catch (err) {
    return handleWhatsappApiError(err, "Não foi possível reenviar o código.");
  }
}
