import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignUpPage } from "@/features/auth/SignUpPage";
import { getViewer } from "@/server/auth/workspace";
import { oauthStatus } from "@/server/auth/google";

export const metadata: Metadata = {
  title: "Acessar grátis",
  description: "Crie a conta e use o VYZ por 7 dias com 1 conta do Meta Ads, sem cartão.",
};

// Só se chega aqui pelo "Não quer comprar agora?" do /entrar. A sessão e o
// estado do Google vêm da requisição: o formulário completo chega dentro do
// Suspense; até lá, a casca mostra o formulário de conta nova.
export default function CriarConta() {
  return (
    <Suspense fallback={<SignUpPage />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const [viewer, status] = await Promise.all([getViewer(), oauthStatus()]);
  if (viewer) {
    // já é dono de uma organização de dashboards: entra por ela (assinatura ou teste)
    if (viewer.memberships.some((m) => m.role === "owner" && m.workspace.product === "dash")) redirect("/painel");
    // voltou do Google ou da Apple sem organização: falta só a empresa
    return <SignUpPage mode="finish" email={viewer.profile?.email || viewer.user.email} />;
  }
  return <SignUpPage google={status.google} apple={status.apple} />;
}
