"use client";

import { useSearchParams } from "next/navigation";
import { AuthCard, AuthShell } from "@/features/auth/AuthShell";
import { ClaimAccess, ClaimSignIn } from "@/features/share/ClaimAccess";
import { ClaimReady, ClaimSteps } from "@/features/share/ClaimParts";
import { ShareModal } from "@/features/share/ShareModal";

const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde";
const LINK = { id: "l1", url: `https://vyzualize.com.br/r/${TOKEN}`, expiresAt: "2027-01-04T15:00:00Z", hideSpend: false, recipientName: "Maria, diretora de marketing" };

export function ShareBench() {
  const tela = useSearchParams().get("tela") ?? "modal";
  if (tela === "modal") {
    return (
      <div className="min-h-dvh bg-bg">
        <ShareModal open onClose={() => {}} dashboard={{ id: "d1", name: "Lavanda · Gerar leads", live: false }} initialLink={LINK} />
      </div>
    );
  }
  const what = (
    <>
      <strong className="text-fg">Agência Aurora</strong> compartilhou o dashboard <strong className="text-fg">Lavanda · Gerar leads</strong> com você.
    </>
  );
  return (
    <AuthShell>
      {tela === "entrar" && (
        <AuthCard title="Veja no app Vyzualize" description={<>{what} Entre uma vez e ele aparece no app do seu celular.</>}>
          <ClaimSteps />
          <ClaimSignIn token={TOKEN} />
        </AuthCard>
      )}
      {tela === "liberar" && (
        <AuthCard title="Veja no app Vyzualize" description={what}>
          <ClaimAccess token={TOKEN} email="maria@lojaverde.com.br">
            <ClaimReady token={TOKEN} email="maria@lojaverde.com.br" />
          </ClaimAccess>
        </AuthCard>
      )}
      {tela === "pronto" && (
        <AuthCard title="O dashboard já está no seu app" description={what}>
          <ClaimReady token={TOKEN} email="maria@lojaverde.com.br" />
        </AuthCard>
      )}
    </AuthShell>
  );
}
