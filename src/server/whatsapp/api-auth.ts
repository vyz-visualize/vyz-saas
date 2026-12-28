import "server-only";

// Autenticação para as rotas REST /api/v1/workspaces/[workspaceId]/whatsapp/recipients:
// aceita Bearer JWT (app mobile) e faz fallback para a sessão de cookies do painel web.

import { z } from "zod";
import type { WorkspaceSession } from "@/features/workspace/session";
import { apiError, bearerSession, unauthorized } from "@/server/auth/bearer";
import { bearerWorkspace } from "@/server/auth/bearer-workspace";
import { composeWorkspaceSession, getViewer } from "@/server/auth/workspace";
import { AppError } from "@/server/supabase/errors";
import { createServerSupabase } from "@/server/supabase/server";
import type { RecipientEventSource } from "./recipients";

export type ResolvedWhatsappApiSession = {
  session: WorkspaceSession;
  source: RecipientEventSource;
};

export async function resolveWhatsappApiSession(
  request: Request,
  workspaceId: string,
): Promise<{ ok: true; value: ResolvedWhatsappApiSession } | { ok: false; response: Response }> {
  if (!z.uuid().safeParse(workspaceId).success) {
    return { ok: false, response: apiError("validation", "Workspace inválido.", 400) };
  }

  const hasBearer = /^Bearer /i.test(request.headers.get("authorization") ?? "");
  if (hasBearer) {
    const bearer = await bearerSession(request);
    if (!bearer) return { ok: false, response: unauthorized() };
    const ws = await bearerWorkspace(bearer, workspaceId);
    if (!ws || ws.workspace.id !== workspaceId) {
      return { ok: false, response: apiError("forbidden", "Você não tem acesso a esta organização.", 403) };
    }
    return { ok: true, value: { session: ws, source: "mobile" } };
  }

  // Fallback para sessão de cookies do site (/painel/whatsapp)
  const viewer = await getViewer();
  if (!viewer) return { ok: false, response: unauthorized() };
  if (!viewer.memberships.some((m) => m.workspace.id === workspaceId)) {
    return { ok: false, response: apiError("forbidden", "Você não tem acesso a esta organização.", 403) };
  }
  const ws = await composeWorkspaceSession(await createServerSupabase(), viewer, workspaceId);
  if (!ws || ws.workspace.id !== workspaceId) {
    return { ok: false, response: apiError("forbidden", "Você não tem acesso a esta organização.", 403) };
  }
  return { ok: true, value: { session: ws, source: "web" } };
}

export function handleWhatsappApiError(err: unknown, fallback = "Não foi possível processar a solicitação."): Response {
  if (err instanceof AppError) {
    const status =
      err.code === "auth:required"
        ? 401
        : err.code === "forbidden" || err.code.startsWith("plan:")
          ? 403
          : err.code === "not_found"
            ? 404
            : err.code === "conflict"
              ? 409
              : err.code === "rate_limited"
                ? 429
                : err.code === "validation" || err.code.startsWith("whatsapp:")
                  ? 400
                  : 500;
    return apiError(err.code, err.message, status);
  }
  console.error("[vyz] api v1 whatsapp recipients", err);
  return apiError("unknown", fallback, 500);
}
