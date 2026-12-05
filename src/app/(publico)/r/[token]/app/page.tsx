import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AuthCard, AuthShell, authLink } from "@/features/auth/AuthShell";
import { ClaimAccess, ClaimSignIn } from "@/features/share/ClaimAccess";
import { ClaimReady, ClaimSteps } from "@/features/share/ClaimParts";
import { ShareMessage } from "@/features/share/SharedDashboard";
import { oauthStatus } from "@/server/auth/google";
import { getSessionUser } from "@/server/auth/session";
import { hasClaimed, previewClaim } from "@/server/share/claim";

// "Ver no app" de um link compartilhado: o cliente entra com a conta dele (Google, Apple ou
// e-mail) e o dashboard passa a aparecer no app Vyzualize, sem ninguém criar login por ele.
// O token vai na URL: nada de Referer para fora nem indexação.
export const metadata: Metadata = { title: "Ver no app", referrer: "no-referrer", robots: { index: false, follow: false } };

// Bloqueante de propósito, como a página do link: o token é conferido antes de a resposta começar.
export const instant = false;

function Shell({ children }: { children: ReactNode }) {
  return <AuthShell>{children}</AuthShell>;
}

export default async function Page({ params }: PageProps<"/r/[token]/app">) {
  await connection();
  const { token } = await params;
  const link = await previewClaim(token);
  if (link.kind === "invalid") notFound();
  if (link.kind !== "ok") return <ShareMessage kind={link.kind} />;

  const user = await getSessionUser();
  const from = link.sharedBy ? <strong className="text-fg">{link.sharedBy}</strong> : "Alguém";
  const what = (
    <>
      {from} compartilhou o dashboard <strong className="text-fg">{link.dashboardName}</strong> com você.
    </>
  );
  const browser = (
    <Link href={`/r/${token}`} className={authLink}>
      Abrir no navegador, sem entrar
    </Link>
  );

  if (!user) {
    const status = await oauthStatus();
    return (
      <Shell>
        <AuthCard title="Veja no app Vyzualize" description={<>{what} Entre uma vez e ele aparece no app do seu celular.</>} footer={<p>{browser}</p>}>
          <ClaimSteps />
          <ClaimSignIn token={token} google={status.google} apple={status.apple} />
        </AuthCard>
      </Shell>
    );
  }

  const email = user.email ?? "sua conta";
  if (await hasClaimed(token, user.id)) {
    return (
      <Shell>
        <AuthCard title="O dashboard já está no seu app" description={what}>
          <ClaimReady token={token} email={email} />
        </AuthCard>
      </Shell>
    );
  }
  return (
    <Shell>
      <AuthCard title="Veja no app Vyzualize" description={what} footer={<p>{browser}</p>}>
        <ClaimAccess token={token} email={email}>
          <ClaimReady token={token} email={email} />
        </ClaimAccess>
      </AuthCard>
    </Shell>
  );
}
