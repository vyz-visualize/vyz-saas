import type { Metadata } from "next";
import { Suspense } from "react";
import { hasRole } from "@/features/workspace/session";
import { PageSkeleton } from "@/features/workspace/PageSkeleton";
import { SettingsPage } from "@/features/workspace/SettingsPage";
import { requireWorkspace } from "@/server/auth/workspace";
import { listMcpTokens } from "@/server/mcp/queries";
import { getSettingsData } from "@/server/workspace/queries";

export const metadata: Metadata = { title: "Configurações" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Carregando as configurações" blocks={[44, 32, 56, 40]} />}>
      <Configuracoes />
    </Suspense>
  );
}

// Perfil, senha e histórico não dependem do plano: abrem mesmo sem assinatura
// ativa (logo e cor pedem um plano ativo; esconder a VYZ, o Personalizado).
async function Configuracoes() {
  const session = await requireWorkspace({ access: false, onboarding: false, next: "/painel/configuracoes" });
  const [data, mcpTokens] = await Promise.all([
    getSettingsData(),
    hasRole(session.role, "admin") ? listMcpTokens().catch(() => []) : Promise.resolve([]),
  ]);
  return <SettingsPage data={data} mcpTokens={mcpTokens} />;
}
