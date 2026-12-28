import { z } from "zod";
import { apiError, apiJson } from "@/server/auth/bearer";
import { createAdminSupabase } from "@/server/supabase/admin";
import { handleWhatsappApiError, resolveWhatsappApiSession } from "@/server/whatsapp/api-auth";
import {
  deleteWorkspaceRecipient,
  getWorkspaceRecipient,
  toRecipientView,
  updateWorkspaceRecipient,
} from "@/server/whatsapp/recipients";

export async function GET(
  request: Request,
  ctx: { params: Promise<{ workspaceId: string; id: string }> },
) {
  const { workspaceId, id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return apiError("validation", "Destinatário inválido.", 400);
  const auth = await resolveWhatsappApiSession(request, workspaceId);
  if (!auth.ok) return auth.response;
  try {
    const row = await getWorkspaceRecipient(createAdminSupabase(), auth.value.session, id);
    return apiJson({ recipient: toRecipientView(row) });
  } catch (err) {
    return handleWhatsappApiError(err, "Não foi possível carregar o destinatário.");
  }
}

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ workspaceId: string; id: string }> },
) {
  const { workspaceId, id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return apiError("validation", "Destinatário inválido.", 400);
  const auth = await resolveWhatsappApiSession(request, workspaceId);
  if (!auth.ok) return auth.response;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("validation", "Corpo JSON inválido.", 400);
  }
  try {
    const recipient = await updateWorkspaceRecipient(
      createAdminSupabase(),
      auth.value.session,
      id,
      body as Parameters<typeof updateWorkspaceRecipient>[3],
      auth.value.source,
    );
    return apiJson({ recipient });
  } catch (err) {
    return handleWhatsappApiError(err, "Não foi possível atualizar o destinatário.");
  }
}

export async function DELETE(
  request: Request,
  ctx: { params: Promise<{ workspaceId: string; id: string }> },
) {
  const { workspaceId, id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return apiError("validation", "Destinatário inválido.", 400);
  const auth = await resolveWhatsappApiSession(request, workspaceId);
  if (!auth.ok) return auth.response;
  try {
    await deleteWorkspaceRecipient(createAdminSupabase(), auth.value.session, id, auth.value.source);
    return apiJson({ ok: true });
  } catch (err) {
    return handleWhatsappApiError(err, "Não foi possível remover o destinatário.");
  }
}
