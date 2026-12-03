import "server-only";

// Erros da API v1 no mesmo formato em todas as rotas: um AppError vira o status do
// grupo dele; o resto é registrado e sai como 500 com uma frase que a pessoa entende.

import { AppError } from "@/server/supabase/errors";
import { apiError, apiJson } from "./bearer";

function statusOf(code: string): number {
  if (code === "validation") return 400;
  if (code === "forbidden") return 403;
  if (code === "not_found" || code.endsWith(":not_found")) return 404;
  if (code === "conflict") return 409;
  if (code === "rate_limited") return 429;
  if (code.startsWith("plan:") || code.startsWith("limit:")) return 402;
  return 400;
}

export function apiFailure(err: unknown, tag: string, message: string) {
  if (err instanceof AppError) return apiJson({ error: err.toAction() }, statusOf(err.code));
  console.error(`[vyz] api v1 ${tag}`, err);
  return apiError("unknown", message, 500);
}

export const noOrganization = () => apiError("forbidden", "Você não tem acesso a esta organização.", 403);
