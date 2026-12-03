"use server";

// Conta grátis (/criar-conta, a partir da tela de login): cria a conta, grava os
// aceites e abre a organização com o teste de 7 dias (start_free_trial: Básico,
// só Meta Ads e 1 conta). Quem já entrou com Google ou Apple e não tem
// organização passa só a empresa. Depois segue para o primeiro acesso.

import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { fieldErrors, formText, type AuthFormState } from "@/features/auth/form";
import { PASSWORD_MESSAGES } from "@/features/auth/password";
import { FREE_ACCOUNT_MESSAGES, freeAccountFinishSchema, freeAccountSchema } from "@/features/auth/schemas";
import { ACTIVE_WORKSPACE_COOKIE } from "@/lib/supabase/cookies";
import { logActivity, logAuthEvent, recordLegalAcceptances } from "@/server/history/log";
import { activeWorkspaceCookieOptions, requestContext } from "@/server/http/request";
import { hitRateLimit, type RateRule } from "@/server/security/rate-limit";
import { createAdminSupabase } from "@/server/supabase/admin";
import { appError, fromPostgrest, toActionError } from "@/server/supabase/errors";
import { createConfirmedUser, signInWithPasswordServer } from "./accounts";
import { getSessionUser } from "./session";

export type FreeAccountValues = { email?: string; fullName?: string; company?: string };
export type FreeAccountState = (AuthFormState & { values?: FreeAccountValues }) | null;

function invalid(issues: readonly { path: readonly PropertyKey[]; message: string }[], values: FreeAccountValues): FreeAccountState {
  return { ok: false, error: appError("validation", undefined, fieldErrors(issues)).toAction(), values };
}

async function limit(rule: RateRule, subject: string | null, email?: string | null) {
  if (await hitRateLimit(rule, subject)) return;
  await logAuthEvent({ event: "rate_limited", email: email || null, metadata: { rule } });
  throw appError("rate_limited");
}

export async function startFreeAccount(_prev: FreeAccountState, formData: FormData): Promise<FreeAccountState> {
  // o que volta para o formulário não perder o texto (nunca a senha)
  const values: FreeAccountValues = {
    email: formText(formData, "email").trim().slice(0, 254),
    fullName: formText(formData, "fullName").slice(0, 200),
    company: formText(formData, "company").slice(0, 200),
  };
  try {
    // campo escondido: só robô preenche
    if (formText(formData, "website")) throw appError("validation", "Não foi possível enviar. Recarregue a página e tente de novo.");
    const ctx = await requestContext();
    const session = await getSessionUser();
    const raw = {
      fullName: values.fullName,
      email: values.email,
      password: formText(formData, "password"),
      company: values.company,
      acceptTerms: formText(formData, "acceptTerms") === "on",
    };
    await limit("checkout_ip", ctx.ip, values.email);

    let userId: string;
    let email: string;
    let company: string;
    if (session) {
      const parsed = freeAccountFinishSchema.safeParse(raw);
      if (!parsed.success) return invalid(parsed.error.issues, values);
      userId = session.id;
      email = session.email ?? "";
      company = parsed.data.company;
    } else {
      const parsed = freeAccountSchema.safeParse(raw);
      if (!parsed.success) return invalid(parsed.error.issues, values);
      const input = parsed.data;
      await limit("signup_ip", ctx.ip, input.email);
      const created = await createConfirmedUser({ email: input.email, password: input.password, fullName: input.fullName });
      if (!created.ok) {
        if (created.reason === "email_exists") throw appError("checkout:email_exists", FREE_ACCOUNT_MESSAGES.emailExists, { email: FREE_ACCOUNT_MESSAGES.emailExists });
        if (created.reason === "weak_password") throw appError("validation", undefined, { password: PASSWORD_MESSAGES.weak });
        if (created.reason === "invalid_email") throw appError("validation", undefined, { email: "Digite um e-mail válido." });
        throw appError("unknown");
      }
      userId = created.userId;
      email = input.email;
      company = input.company;
      const signedIn = await signInWithPasswordServer(email, input.password);
      await logAuthEvent({ event: "signup", userId, email, method: "password", metadata: { via: "teste_gratis", signed_in: signedIn.ok } });
      if (!signedIn.ok) throw appError("auth:required", "Sua conta foi criada. Entre com o e-mail e a senha para continuar.");
    }

    // prova de aceite: grava antes da organização e não pode se perder
    await recordLegalAcceptances({
      userId,
      email,
      documents: [
        { document: "terms", accepted: true },
        { document: "privacy", accepted: true },
      ],
    });

    const admin = createAdminSupabase({ actorId: userId, forwardHeaders: ctx.forwardHeaders });
    const { data: workspaceId, error } = await admin.rpc("start_free_trial", { p_user_id: userId, p_company_name: company });
    if (error) throw fromPostgrest(error);
    if (!workspaceId) throw appError("unknown");

    // abre a organização do teste, como depois de pagar
    (await cookies()).set(ACTIVE_WORKSPACE_COOKIE, workspaceId, await activeWorkspaceCookieOptions());
    await logActivity({ workspaceId, actorId: userId, event: "billing.trial_started", entityType: "workspace", entityId: workspaceId, metadata: { days: 7, platform: "meta", accounts: 1 } });
  } catch (err) {
    unstable_rethrow(err);
    return { ...toActionError(err), values };
  }
  redirect("/comecar");
}
