import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DashboardsList } from "@/features/dashboards/DashboardsList";
import { TIER_LABEL } from "@/features/pricing/entitlements";
import { hasRole } from "@/features/workspace/session";
import { requireWorkspace } from "@/server/auth/workspace";
import { listDashboards, listSourceOptions } from "@/server/dashboards/queries";
import { listProjects } from "@/server/projects/queries";
import { preloadListPreviews } from "@/server/dashboards/list-previews";
import { goalMixOf } from "@/features/onboarding/objective";
import { campaignSignals } from "@/server/onboarding/queries";

export const metadata: Metadata = { title: "Dashboards" };

export default function Page({ searchParams }: PageProps<"/painel/dashboards">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Lista searchParams={searchParams} />
    </Suspense>
  );
}

// Sessão e banco são dados da requisição: dentro do Suspense.
async function Lista({ searchParams }: Pick<PageProps<"/painel/dashboards">, "searchParams">) {
  await connection();
  const session = await requireWorkspace({ next: "/painel/dashboards" });
  // os dashboards moram no workspace: abre os do workspace aberto. A lista da organização inteira
  // fica em ?todos=1 (inclui os de workspaces arquivados, que ainda contam no limite do plano) e
  // aparece direto quando ainda não há workspace (com o "crie o primeiro").
  const q = await searchParams;
  // (o caminho montado aqui: projectHref mora num módulo de cliente e não pode ser chamado no servidor)
  if (session.currentProjectId && q.todos !== "1") redirect(`/painel/workspaces/${session.currentProjectId}/dashboards${q.novo === "1" ? "?novo=1" : ""}`);
  const [items, sources, projects, goalMix] = await Promise.all([listDashboards(), listSourceOptions(), listProjects(), campaignSignals(session.workspace.id).then(goalMixOf)]);
  // as miniaturas dos primeiros cartões já vêm prontas (enquanto o esqueleto da página aparece)
  const initialPreviews = await preloadListPreviews(items);
  const tier = session.access.tier ?? "base";
  return (
    <DashboardsList
      items={items}
      initialPreviews={initialPreviews}
      limit={session.access.entitlements?.maxDashboards ?? 0}
      planLabel={TIER_LABEL[tier]}
      canEdit={hasRole(session.role, "member")}
      sources={sources}
      tier={tier}
      pagesTier={session.access.entitlements?.pages ?? "base"}
      openNew={q.novo === "1"}
      hasProject={projects.length > 0}
      goalMix={goalMix}
      brand={{ color: session.workspace.brandColor, logoUrl: session.workspace.brandLogoUrl ?? null, canEdit: hasRole(session.role, "admin") }}
    />
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Carregando os dashboards">
      <div className="h-16 w-72 max-w-full animate-pulse rounded-control bg-card motion-reduce:animate-none" />
      <div className="h-16 animate-pulse rounded-card bg-card motion-reduce:animate-none" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-56 animate-pulse rounded-card bg-card motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}
