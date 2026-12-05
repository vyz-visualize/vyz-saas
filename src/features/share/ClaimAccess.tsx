"use client";

// Telas do "ver no app" (/r/<token>/app). ClaimSignIn: quem ainda não entrou escolhe Google,
// Apple ou e-mail (sem ninguém criar login e senha por ele). ClaimAccess: quem entrou libera
// o dashboard no app da própria conta, com o aceite dos termos.

import Link from "next/link";
import { useActionState, useId, useState, useTransition, type ReactNode } from "react";
import { btn } from "@/components/ui/styles";
import { AppleMark } from "@/features/auth/AppleMark";
import { authLink } from "@/features/auth/AuthShell";
import { AuthInput, FormAlert, PasswordChecklist, PasswordInput, useFocusFirstInvalid } from "@/features/auth/fields";
import { GoogleMark } from "@/features/auth/GoogleMark";
import type { GoogleStatus } from "@/features/auth/google";
import { signInWithApple, signInWithGoogle } from "@/server/auth/actions";
import { claimShareAccess, createClientAccount, type ClientAccountState } from "@/server/share/claim-actions";
import { appPathOf } from "./message";

const PROBLEM: Record<string, string> = {
  invalid: "Este link não existe mais. Peça um novo a quem compartilhou.",
  expired: "Este link passou da validade. Peça um novo a quem compartilhou.",
  revoked: "Quem compartilhou desativou este link. Peça um novo, se precisar.",
  unavailable: "Não deu para liberar agora. Tente de novo em instantes.",
  rate_limited: "Muitas tentativas seguidas. Espere um minuto e tente de novo.",
  signed_out: "A sua sessão terminou. Recarregue a página e entre de novo.",
  terms: "Marque o aceite dos termos para continuar.",
};

/** Quem ainda não entrou: Google, Apple, ou conta com e-mail e senha criada aqui mesmo. */
export function ClaimSignIn({ token, google = "unknown", apple = "unknown" }: { token: string; google?: GoogleStatus; apple?: GoogleStatus }) {
  const id = useId();
  const next = appPathOf(token);
  const [state, action, pending] = useActionState<ClientAccountState, FormData>(createClientAccount.bind(null, token), null, next);
  const [googleState, googleAction, openingGoogle] = useActionState(signInWithGoogle.bind(null, next), null, next);
  const [appleState, appleAction, openingApple] = useActionState(signInWithApple.bind(null, next), null, next);
  const [password, setPassword] = useState("");
  const [withEmail, setWithEmail] = useState(false);
  const formRef = useFocusFirstInvalid(state);
  const fields = state?.ok === false ? state.error.fields : undefined;
  const error = state?.ok === false && !fields ? state.error.message : googleState?.ok === false ? googleState.error.message : appleState?.ok === false ? appleState.error.message : null;
  const busy = pending || openingGoogle || openingApple;
  const open = withEmail || state?.ok === false;

  return (
    <div className="mt-5 space-y-3">
      <form action={googleAction} id={`${id}-google`} hidden />
      <form action={appleAction} id={`${id}-apple`} hidden />
      <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
        {/* a Apple vem antes do Google (diretriz da loja para login social) */}
        <button
          type="submit"
          form={`${id}-apple`}
          disabled={busy || apple === "disabled"}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-black px-4 text-[14.5px] font-semibold text-white transition hover:bg-black/85 disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-white/85"
        >
          <AppleMark /> {openingApple ? "Abrindo a Apple…" : "Entrar com Apple"}
        </button>
        <button type="submit" form={`${id}-google`} disabled={busy || google === "disabled"} className={`${btn.secondary} rounded-[10px]`}>
          <GoogleMark /> {openingGoogle ? "Abrindo o Google…" : "Entrar com Google"}
        </button>
      </div>
      {error && <FormAlert>{error}</FormAlert>}

      {!open ? (
        <p className="text-[13.5px] text-fg-2">
          Prefere e-mail e senha?{" "}
          <button type="button" className={authLink} onClick={() => setWithEmail(true)}>
            Criar conta com e-mail
          </button>{" "}
          ou{" "}
          <Link href={`/entrar?next=${encodeURIComponent(next)}`} className={authLink}>
            entrar na que você já tem
          </Link>
          .
        </p>
      ) : (
        <form ref={formRef} action={action} noValidate className="space-y-3 border-t border-line pt-4">
          {/* campo escondido: só robô preenche */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
          <AuthInput label="Seu nome" name="fullName" autoComplete="name" defaultValue={state?.values?.fullName} error={fields?.fullName} />
          <AuthInput label="E-mail" name="email" type="email" inputMode="email" autoComplete="username" placeholder="nome@empresa.com" defaultValue={state?.values?.email} error={fields?.email} />
          <div>
            <PasswordInput label="Senha" name="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={fields?.password} describedBy={`${id}-regras`} />
            <PasswordChecklist id={`${id}-regras`} value={password} />
          </div>
          <button type="submit" disabled={busy} className={`${btn.primary} w-full rounded-[10px]`}>
            {pending ? "Criando…" : "Criar conta e continuar"}
          </button>
          <p className="text-[13px] text-fg-2">
            Já tem conta?{" "}
            <Link href={`/entrar?next=${encodeURIComponent(next)}`} className={authLink}>
              Entrar
            </Link>
          </p>
        </form>
      )}
    </div>
  );
}

/** Quem entrou: libera o dashboard no app desta conta. `children` é a tela de "pronto". */
export function ClaimAccess({ token, email, children }: { token: string; email: string; children: ReactNode }) {
  const id = useId();
  const [done, setDone] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (done) return <>{children}</>;
  const claim = () =>
    start(async () => {
      setError(null);
      const r = await claimShareAccess(token, accepted);
      if (r.kind === "claimed" || r.kind === "already" || r.kind === "team") setDone(true);
      else setError(PROBLEM[r.kind] ?? PROBLEM.unavailable);
    });
  return (
    <div className="mt-5 space-y-4">
      <p className="text-[13.5px] text-fg-2">
        Você entrou como <strong className="break-all text-fg">{email}</strong>. O dashboard vai aparecer no app para esta conta.
      </p>
      <label htmlFor={`${id}-termos`} className="flex cursor-pointer items-start gap-2.5 text-[13.5px] leading-snug text-fg">
        <input id={`${id}-termos`} type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" />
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
      {error && (
        <p role="alert" className="text-[13px] text-error-fg">
          {error}
        </p>
      )}
      <button type="button" className={`${btn.primary} w-full rounded-[10px] sm:w-auto`} disabled={pending || !accepted} onClick={claim}>
        {pending ? "Liberando…" : "Liberar no meu app"}
      </button>
    </div>
  );
}
