"use server";

// "Ver no app" (Server Actions): a conta de e-mail do cliente e a ligação da conta de quem
// entrou ao link compartilhado. As regras do acesso ficam em ./claim.ts. O cliente não vira
// usuário do plano nem ganha organização: é só uma conta para abrir, no app, o que
// compartilharam com ele.

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { fieldErrors, formText, type AuthFormState } from "@/features/auth/form";
import { PASSWORD_MESSAGES, passwordSchema } from "@/features/auth/password";
import { emailSchema } from "@/features/auth/schemas";
import { isShareToken } from "@/features/share/links";
import { appPathOf } from "@/features/share/message";
import { createConfirmedUser, signInWithPasswordServer } from "@/server/auth/accounts";
import { getSessionUser } from "@/server/auth/session";
import { logAuthEvent, recordLegalAcceptances } from "@/server/history/log";
import { requestContext } from "@/server/http/request";
import { hitRateLimit } from "@/server/security/rate-limit";
import { appError, toActionError } from "@/server/supabase/errors";
import { claimSharedDashboard, previewClaim, type ClaimResult } from "./claim";

export type ClaimOutcome = ClaimResult | { kind: "signed_out" } | { kind: "terms" };

/** Liga a conta de quem entrou ao dashboard do link. Pede o aceite dos termos (fica registrado). */
export async function claimShareAccess(token: string, acceptTerms: boolean): Promise<ClaimOutcome> {
  try {
    const user = await getSessionUser();
    if (!user) return { kind: "signed_out" };
    if (acceptTerms !== true) return { kind: "terms" };
    // claimSharedDashboard grava no histórico (logActivity "share_link.claimed")
    const result = await claimSharedDashboard(String(token), user);
    if (result.kind === "claimed" || result.kind === "already" || result.kind === "team") {
      await recordLegalAcceptances({
        userId: user.id,
        email: user.email ?? "",
        documents: [
          { document: "terms", accepted: true },
          { document: "privacy", accepted: true },
        ],
      });
    }
    if (result.kind === "claimed") refresh();
    return result;
  } catch (err) {
    unstable_rethrow(err);
    console.error("[vyz] ver no app", err);
    return { kind: "unavailable" };
  }
}

const clientAccountSchema = z.object({
  fullName: z.string().trim().min(2, "Digite o seu nome.").max(120, "Use até 120 caracteres."),
  email: emailSchema,
  password: passwordSchema,
});

export type ClientAccountState = (AuthFormState & { values?: { email?: string; fullName?: string } }) | null;

/**
 * Conta de e-mail e senha para o cliente que recebeu um link (sem Google nem Apple). Só existe
 * a partir de um link vivo. Não cria organização nem teste grátis: depois de criada, a pessoa
 * volta para a página do link já com a sessão aberta e libera o dashboard no app.
 */
export async function createClientAccount(token: string, _prev: ClientAccountState, formData: FormData): Promise<ClientAccountState> {
  const values = { email: formText(formData, "email").trim().slice(0, 254), fullName: formText(formData, "fullName").slice(0, 200) };
  try {
    // campo escondido: só robô preenche
    if (formText(formData, "website")) throw appError("validation", "Não foi possível enviar. Recarregue a página e tente de novo.");
    if (!isShareToken(token)) throw appError("not_found");
    const ctx = await requestContext();
    if (!(await hitRateLimit("signup_ip", ctx.ip))) {
      await logAuthEvent({ event: "rate_limited", email: values.email || null, metadata: { rule: "signup_ip" } });
      throw appError("rate_limited");
    }
    // conta nova só para quem tem um link que funciona
    const link = await previewClaim(token);
    if (link.kind !== "ok") throw appError("not_found", "Este link não está mais disponível. Peça um novo a quem compartilhou.");

    const parsed = clientAccountSchema.safeParse({ ...values, password: formText(formData, "password") });
    if (!parsed.success) return { ok: false, error: appError("validation", undefined, fieldErrors(parsed.error.issues)).toAction(), values };
    const input = parsed.data;
    const created = await createConfirmedUser({ email: input.email, password: input.password, fullName: input.fullName });
    if (!created.ok) {
      if (created.reason === "email_exists") throw appError("checkout:email_exists", "Este e-mail já tem conta. Use o botão Entrar.", { email: "Este e-mail já tem conta. Use o botão Entrar." });
      if (created.reason === "weak_password") throw appError("validation", undefined, { password: PASSWORD_MESSAGES.weak });
      if (created.reason === "invalid_email") throw appError("validation", undefined, { email: "Digite um e-mail válido." });
      throw appError("unknown");
    }
    const signedIn = await signInWithPasswordServer(input.email, input.password);
    await logAuthEvent({ event: "signup", userId: created.userId, email: input.email, method: "password", metadata: { via: "link_compartilhado", signed_in: signedIn.ok } });
    if (!signedIn.ok) throw appError("auth:required", "Sua conta foi criada. Use o botão Entrar com o e-mail e a senha para continuar.");
  } catch (err) {
    unstable_rethrow(err);
    return { ...toActionError(err), values };
  }
  redirect(appPathOf(token));
}
