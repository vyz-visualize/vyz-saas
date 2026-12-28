import { apiError, apiJson } from "@/server/auth/bearer";
import { createAdminSupabase } from "@/server/supabase/admin";
import { handleWhatsappApiError, resolveWhatsappApiSession } from "@/server/whatsapp/api-auth";
import { createWorkspaceRecipient, listWorkspaceRecipients } from "@/server/whatsapp/recipients";

export async function GET(
  request: Request,
  ctx: { params: Promise<{ workspaceId: string }> },
) {
  const { workspaceId } = await ctx.params;
  const auth = await resolveWhatsappApiSession(request, workspaceId);
  if (!auth.ok) return auth.response;
  try {
    const data = await listWorkspaceRecipients(createAdminSupabase(), auth.value.session);
    return apiJson(data);
  } catch (err) {
    return handleWhatsappApiError(err, "Não foi possível carregar os destinatários.");
  }
}

export async function POST(
  request: Request,
  ctx: { params: Promise<{ workspaceId: string }> },
) {
  const { workspaceId } = await ctx.params;
  const auth = await resolveWhatsappApiSession(request, workspaceId);
  if (!auth.ok) return auth.response;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("validation", "Corpo JSON inválido.", 400);
  }
  try {
    const result = await createWorkspaceRecipient(
      createAdminSupabase(),
      auth.value.session,
      body as Parameters<typeof createWorkspaceRecipient>[2],
      auth.value.source,
    );
    return apiJson(result, 201);
  } catch (err) {
    return handleWhatsappApiError(err, "Não foi possível cadastrar o destinatário.");
  }
}
