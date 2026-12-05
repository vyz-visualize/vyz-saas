// Pedaços das telas do "ver no app" (/r/<token>/app) que servem ao servidor e ao navegador:
// os três passos e a tela de "pronto" (onde baixar o app e com que conta entrar).

import Link from "next/link";
import { btn } from "@/components/ui/styles";
import { authLink } from "@/features/auth/AuthShell";
import { storeLinks } from "@/lib/store-links";

const STEPS = ["Entre com a sua conta (Google, Apple ou e-mail).", "Baixe o app Vyzualize no celular.", "Abra o app com a mesma conta: o dashboard já estará lá."];

export function ClaimSteps() {
  return (
    <ol className="mt-4 space-y-2 text-[14px] text-fg-2">
      {STEPS.map((s, i) => (
        <li key={s} className="flex gap-2.5">
          <span aria-hidden className="mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11.5px] font-bold text-accent">
            {i + 1}
          </span>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

/** Depois de liberado: onde baixar o app e com que conta entrar. */
export function ClaimReady({ token, email }: { token: string; email: string }) {
  const stores = storeLinks();
  return (
    <div className="mt-5 space-y-4">
      <p className="rounded-[10px] border border-line bg-surface-2 px-3.5 py-3 text-[14px] leading-relaxed text-fg">
        Pronto! Agora abra o app <strong>Vyzualize</strong> no celular e entre com <strong className="break-all">{email}</strong>, do mesmo jeito que você entrou aqui.
      </p>
      {stores.appStore || stores.playStore ? (
        <div className="flex flex-wrap gap-2.5">
          {stores.appStore && (
            <a href={stores.appStore} target="_blank" rel="noopener noreferrer" className={`${btn.secondary} rounded-[10px]`}>
              Baixar para iPhone
            </a>
          )}
          {stores.playStore && (
            <a href={stores.playStore} target="_blank" rel="noopener noreferrer" className={`${btn.secondary} rounded-[10px]`}>
              Baixar para Android
            </a>
          )}
        </div>
      ) : (
        <p className="text-[13.5px] text-fg-2">Procure por &quot;Vyzualize&quot; na loja de aplicativos do seu celular.</p>
      )}
      <p className="text-[13.5px] text-fg-2">
        <Link href={`/r/${token}`} className={authLink}>
          Ver agora no navegador
        </Link>
      </p>
    </div>
  );
}
