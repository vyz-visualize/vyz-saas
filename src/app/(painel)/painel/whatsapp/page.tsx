import type { Metadata } from "next";
import { Suspense } from "react";
import { WhatsappPage } from "@/features/whatsapp/WhatsappPage";
import { PageSkeleton } from "@/features/workspace/PageSkeleton";
import { requireWorkspace } from "@/server/auth/workspace";
import { getWhatsappData } from "@/server/whatsapp/queries";

export const metadata: Metadata = { title: "WhatsApp" };

type Props = {
  searchParams: Promise<{ projectId?: string; dashboardId?: string }>;
};

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton label="Carregando o WhatsApp" blocks={[44, 40, 56]} />}>
      <Whatsapp searchParams={searchParams} />
    </Suspense>
  );
}

// Abre sem assinatura ativa (mostra o bloqueio); o envio confere o plano.
async function Whatsapp({ searchParams }: Props) {
  const [session, query] = await Promise.all([
    requireWorkspace({ access: false, onboarding: false, next: "/painel/whatsapp" }),
    searchParams,
  ]);
  return (
    <WhatsappPage
      data={await getWhatsappData(session)}
      initialProjectId={typeof query.projectId === "string" ? query.projectId : null}
      initialDashboardId={typeof query.dashboardId === "string" ? query.dashboardId : null}
    />
  );
}
