import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DashboardsList } from "@/features/dashboards/DashboardsList";
import { PageSkeleton } from "@/features/workspace/PageSkeleton";
import { goalMixOf } from "@/features/onboarding/objective";
import { requireWorkspace } from "@/server/auth/workspace";
import { campaignSignals } from "@/server/onboarding/queries";
import { getProjectDashboards, getProjectSummary } from "@/server/projects/detail";
import { preloadListPreviews } from "@/server/dashboards/list-previews";

export const metadata: Metadata = { title: "Dashboards do workspace" };

export default function Page({ params, searchParams }: PageProps<"/painel/workspaces/[id]/dashboards">) {
  return (
    <Suspense fallback={<PageSkeleton label="Carregando os dashboards" blocks={[16, 56]} />}>
      <View params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function View({ params, searchParams }: Pick<PageProps<"/painel/workspaces/[id]/dashboards">, "params" | "searchParams">) {
  await connection();
  const { id } = await params;
  const session = await requireWorkspace({ next: `/painel/workspaces/${id}/dashboards` });
  // o tipo das campanhas (vendas, leads) dos últimos 30 dias: o aviso no passo do objetivo do novo dashboard
  const [summary, data, query, goalMix] = await Promise.all([getProjectSummary(id), getProjectDashboards(id), searchParams, campaignSignals(session.workspace.id).then(goalMixOf)]);
  if (!summary) notFound();
  // as miniaturas dos primeiros cartões já vêm prontas (enquanto o esqueleto da página aparece)
  const initialPreviews = await preloadListPreviews(data.items);
  return (
    <DashboardsList
      items={data.items}
      initialPreviews={initialPreviews}
      used={data.used}
      limit={data.limit}
      planLabel={data.planLabel}
      canEdit={data.canEdit}
      sources={data.sources}
      tier={data.tier}
      pagesTier={data.pagesTier}
      openNew={query.novo === "1"}
      hasProject
      brand={data.brand}
      workspaceName={summary.name}
      goalMix={goalMix}
    />
  );
}
