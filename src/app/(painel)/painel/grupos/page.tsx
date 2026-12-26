import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/features/workspace/PageSkeleton";
import { hasRole } from "@/features/workspace/session";
import { GroupsPortfolioPage } from "@/features/portal/GroupsPortfolioPage";
import { requireWorkspace } from "@/server/auth/workspace";
import { loadGroupsPortfolioData } from "@/server/portal/queries";

export const metadata: Metadata = { title: "Grupos e Franquias" };

export default function Page(props: { searchParams: Promise<{ dias?: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton label="Carregando grupos e franquias" blocks={[28, 24, 52]} />}>
      <GruposContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function GruposContent({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const [session, query] = await Promise.all([
    requireWorkspace({ next: "/painel/grupos" }),
    searchParams,
  ]);
  const parsed = Number(query.dias);
  const days = parsed === 7 || parsed === 90 ? parsed : 30;
  const data = await loadGroupsPortfolioData(session.workspace.id, days);
  return <GroupsPortfolioPage data={data} canEdit={hasRole(session.role, "member")} />;
}
