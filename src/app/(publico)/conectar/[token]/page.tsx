import type { Metadata } from "next";
import { connection } from "next/server";
import { ClientConnectPage } from "@/features/integrations/ClientConnectPage";
import { isProviderId, PROVIDERS } from "@/features/integrations/providers";
import { connectResult } from "@/features/integrations/results";
import { openClientInvite } from "@/server/integrations/client-invites";

export const metadata: Metadata = {
  title: "Conectar contas",
  robots: { index: false, follow: false },
};

// Bloqueante de propósito (sem Suspense em volta): o token é conferido antes de
// a resposta começar, para o convite inválido responder a página pública certa.
export const instant = false;

function UnavailableState({ title, text }: { title: string; text: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-4 text-fg">
      <div className="max-w-[440px] rounded-card border border-line bg-card p-6 text-center shadow-card">
        <h1 className="text-[20px] font-bold">{title}</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-fg-2">{text}</p>
      </div>
    </main>
  );
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const res = await openClientInvite(token);

  if (res.kind === "rate_limited") {
    return (
      <UnavailableState
        title="Muitas tentativas"
        text="Aguarde um minuto e recarregue esta página para continuar a conexão."
      />
    );
  }
  if (res.kind === "expired") {
    return (
      <UnavailableState
        title="Link expirado"
        text="Este link de conexão venceu após o prazo de 7 dias. Peça um novo link para a agência."
      />
    );
  }
  if (res.kind === "revoked") {
    return (
      <UnavailableState
        title="Link revogado"
        text="Este link de conexão foi desativado pela agência. Se ainda precisar conectar suas contas, peça um novo link."
      />
    );
  }
  if (res.kind !== "ok") {
    return (
      <UnavailableState
        title="Link não encontrado"
        text="Verifique se o endereço foi copiado por completo ou peça um novo link de conexão para a agência."
      />
    );
  }

  const parsedResult = connectResult(query);
  const banner = parsedResult
    ? parsedResult.kind === "connected"
      ? {
          kind: "connected" as const,
          provider: parsedResult.provider && isProviderId(parsedResult.provider) ? parsedResult.provider : undefined,
          message: `${parsedResult.provider && isProviderId(parsedResult.provider) ? PROVIDERS[parsedResult.provider].name : "Plataforma"} conectada com sucesso! As contas já foram vinculadas ao seu painel.`,
        }
      : {
          kind: "error" as const,
          provider: parsedResult.provider && isProviderId(parsedResult.provider) ? parsedResult.provider : undefined,
          message: parsedResult.message,
        }
    : null;

  return (
    <ClientConnectPage
      token={token}
      clientName={res.clientName}
      expiresAt={res.expiresAt}
      allowedProviders={res.allowedProviders}
      loginReady={res.loginReady}
      tokenReady={res.tokenReady}
      connectedProviders={res.connectedProviders}
      brand={res.brand}
      banner={banner}
    />
  );
}
