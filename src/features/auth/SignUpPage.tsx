"use client";

// Conta grátis (/criar-conta), aberta pelo "Não quer comprar agora?" do /entrar:
// 7 dias com 1 conta do Meta Ads, sem cartão. Sem sessão: Google, Apple ou
// e-mail e senha. Quem voltou do Google ou da Apple sem organização ("finish")
// passa só a empresa e o aceite. Sem JavaScript o formulário também funciona.

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { PendingChip } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { TRIAL_COPY, TRIAL_DAYS } from "@/features/workspace/trial";
import { signInWithApple, signInWithGoogle } from "@/server/auth/actions";
import { startFreeAccount, type FreeAccountState } from "@/server/auth/free-account";
import { AppleMark } from "./AppleMark";
import { AuthCard, authLink } from "./AuthShell";
import { AuthInput, FormAlert, PasswordChecklist, PasswordInput, useFocusFirstInvalid } from "./fields";
import { APPLE_PENDING, GOOGLE_PENDING, type GoogleStatus } from "./google";
import { GoogleMark } from "./GoogleMark";

/** Volta do Google ou da Apple: cai de novo aqui, para escolher a empresa. */
export const SIGN_UP_PATH = "/criar-conta";

export function SignUpPage({ mode = "new", email = null, google = "unknown", apple = "unknown" }: { mode?: "new" | "finish"; email?: string | null; google?: GoogleStatus; apple?: GoogleStatus }) {
  const id = useId();
  const [state, action, pending] = useActionState<FreeAccountState, FormData>(startFreeAccount, null, SIGN_UP_PATH);
  const [googleState, googleAction, openingGoogle] = useActionState(signInWithGoogle.bind(null, SIGN_UP_PATH), null, SIGN_UP_PATH);
  const [appleState, appleAction, openingApple] = useActionState(signInWithApple.bind(null, SIGN_UP_PATH), null, SIGN_UP_PATH);
  const [password, setPassword] = useState("");
  const formRef = useFocusFirstInvalid(state);

  const fields = state?.ok === false ? state.error.fields : undefined;
  const error = state?.ok === false && !fields ? state.error.message : googleState?.ok === false ? googleState.error.message : appleState?.ok === false ? appleState.error.message : null;
  const busy = pending || openingGoogle || openingApple;
  const fresh = mode === "new";
  const googleForm = `${id}-google`;
  const appleForm = `${id}-apple`;

  return (
    <AuthCard
      title={fresh ? "Acesse a plataforma grátis" : "Falta só a sua empresa"}
      description={
        <>
          {TRIAL_COPY.offer}, sem cartão. O resto da plataforma aparece para você conhecer e abre quando assinar.
          {!fresh && email && (
            <span className="mt-1 block">
              Conta: <strong className="font-semibold break-all text-fg">{email}</strong>
            </span>
          )}
        </>
      }
      footer={
        <>
          <p>
            Já tem conta?{" "}
            <Link href="/entrar" className={authLink}>
              Entrar
            </Link>
          </p>
          <p>
            <Link href="/#planos" className="underline-offset-4 hover:text-fg hover:underline">
              Prefere assinar agora? Ver planos
            </Link>
          </p>
        </>
      }
    >
      {fresh && (
        <div className="mt-5 grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
          <button type="submit" form={googleForm} disabled={busy || google === "disabled"} className={`${btn.secondary} rounded-[10px]`}>
            <GoogleMark /> {openingGoogle ? "Abrindo o Google…" : "Com Google"}
          </button>
          <button
            type="submit"
            form={appleForm}
            disabled={busy || apple === "disabled"}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-black px-4 text-[14.5px] font-semibold text-white transition hover:bg-black/85 disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-white/85"
          >
            <AppleMark /> {openingApple ? "Abrindo a Apple…" : "Com Apple"}
          </button>
          {google === "disabled" && <PendingChip label={GOOGLE_PENDING.label} detail={GOOGLE_PENDING.detail} />}
          {apple === "disabled" && <PendingChip label={APPLE_PENDING.label} detail={APPLE_PENDING.detail} />}
          <p className="text-center text-[13px] text-fg-2 min-[420px]:col-span-2">ou com e-mail</p>
        </div>
      )}

      <form ref={formRef} action={action} noValidate className={`${fresh ? "mt-1" : "mt-5"} space-y-3`}>
        {/* campo escondido: só robô preenche */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
        {fresh && (
          <>
            <AuthInput label="Seu nome" name="fullName" autoComplete="name" defaultValue={state?.values?.fullName} error={fields?.fullName} />
            <AuthInput label="E-mail" name="email" type="email" inputMode="email" autoComplete="username" placeholder="nome@empresa.com" defaultValue={state?.values?.email} error={fields?.email} />
            <div>
              <PasswordInput
                label="Senha"
                name="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fields?.password}
                describedBy={`${id}-regras`}
              />
              <PasswordChecklist id={`${id}-regras`} value={password} />
            </div>
          </>
        )}
        <AuthInput label="Empresa ou agência" name="company" autoComplete="organization" defaultValue={state?.values?.company} error={fields?.company} />

        <div>
          <label className="flex cursor-pointer items-start gap-2.5 text-[13.5px] leading-snug text-fg">
            <input
              type="checkbox"
              name="acceptTerms"
              aria-invalid={fields?.acceptTerms ? true : undefined}
              aria-describedby={fields?.acceptTerms ? `${id}-termos-e` : undefined}
              className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
            />
            <span>
              Li e aceito os{" "}
              <Link href="/termos" target="_blank" className={authLink}>
                Termos de Uso
              </Link>{" "}
              e a{" "}
              <Link href="/privacidade" target="_blank" className={authLink}>
                Política de Privacidade
              </Link>
              .
            </span>
          </label>
          {fields?.acceptTerms && (
            <p id={`${id}-termos-e`} className="mt-1.5 pl-6.5 text-[12.5px] text-error-fg">
              {fields.acceptTerms}
            </p>
          )}
        </div>

        <button type="submit" disabled={busy} className={`${btn.primary} w-full rounded-[10px]`}>
          {pending ? "Criando…" : `Começar os ${TRIAL_DAYS} dias grátis`}
        </button>
        {error && <FormAlert>{error}</FormAlert>}
      </form>
      {/* formulários à parte: os botões do Google e da Apple não enviam os campos */}
      <form id={googleForm} action={googleAction} hidden />
      <form id={appleForm} action={appleAction} hidden />
    </AuthCard>
  );
}
