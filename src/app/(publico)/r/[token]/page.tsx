import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { parseCreativesQuery } from "@/features/analytics/creatives/query";
import { creativesLanding } from "@/features/analytics/creatives/tabs";
import { parseFilters } from "@/features/analytics/filters";
import { LiveDashboard, LiveDashboardSkeleton } from "@/features/analytics/LiveDashboard";
import { periodFromQuery } from "@/features/dashboards/model";
import { hasCoverSkin } from "@/features/dashboards/skins/blocks";
import { PeriodNav } from "@/features/dashboards/PeriodNav";
import { showsSampleData } from "@/features/dashboards/sample-gate";
import { anyDashboardTemplate } from "@/features/templates/live";
import { loadCoverData } from "@/server/dashboards/cover";
import { loadDashboardData } from "@/server/dashboards/real-data";
import { appPathOf } from "@/features/share/message";
import { appPublished } from "@/lib/store-links";
import { PublicSampleDashboard } from "@/features/share/PublicDashboard";
import { PublicShell, ShareMessage } from "@/features/share/SharedDashboard";
import { VisitTracker } from "@/features/share/VisitTracker";
import { openSharedDashboard } from "@/server/share/public";
import { TrackingChip } from "@/features/tracking/TrackingChip";
import { loadDashboardTracking } from "@/server/tracking/queries";
import { PortalMilestonesAndGoals } from "@/features/portal/PortalMilestonesAndGoals";
import { loadDashboardPortalBundle } from "@/server/portal/queries";

// Sem título com o nome do dashboard: o link pode circular.
export const metadata: Metadata = { title: "Dashboard compartilhado", referrer: "no-referrer" };

// Bloqueante de propósito (sem Suspense em volta): o token é conferido antes de
// a resposta começar, para o link inválido responder 404 de verdade. Os dados
// do dashboard continuam chegando por streaming, dentro do LiveDashboard.
export const instant = false;

// O token só é conferido no servidor (hash, validade, limite por IP). Depois de
// validado, o dashboard é lido com a chave de serviço, só leitura.
export default async function Page({ params, searchParams }: PageProps<"/r/[token]">) {
  await connection();
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const shared = await openSharedDashboard(token);
  if (shared.kind === "invalid") notFound();
  if (shared.kind !== "ok") return <ShareMessage kind={shared.kind} />;

  const d = shared.dashboard;
  const { period, customDays, range } = periodFromQuery(query, d.settings);
  // o link antigo de uma página que hoje mora em Criativos (?pagina=conteudo) abre Criativos na aba certa
  const q = creativesLanding(d.pages, parseCreativesQuery(query));
  const filters = parseFilters(query);
  // o link mostra o que o plano do dono cobre, sem oferta de plano para o cliente final
  const access = { tier: shared.tier, tab: q.tab, ads: q.ads, upsell: false };
  // LGPD: quem abre sabe que a visita fica registrada (aba Acessos de quem compartilhou)
  const note = "Somente leitura · dados das contas conectadas · as visitas ficam registradas para quem compartilhou";

  const portalBundle = await loadDashboardPortalBundle(d.id, { db: shared.db, clientOnly: true }).catch(() => ({
    annotations: [],
    goals: [],
    actuals: { spend: null, leads: null, conversions: null, revenue: null, cpa: null, roas: null, ctr: null, clicks: null },
  }));
  const clientPortalExtras =
    portalBundle.annotations.length > 0 || portalBundle.goals.length > 0 ? (
      <div className="mt-6">
        <PortalMilestonesAndGoals
          dashboardId={d.id}
          initialAnnotations={portalBundle.annotations}
          initialGoals={portalBundle.goals}
          actuals={portalBundle.actuals}
          canEdit={false}
        />
      </div>
    ) : null;

  if (d.live) {
    return (
      <VisitTracker token={token}>
        <PublicShell brand={shared.brand} note={note}>
          <Suspense key={`${period}:${customDays}:${range?.from ?? ""}:${range?.to ?? ""}`} fallback={<LiveDashboardSkeleton />}>
            <LiveDashboard
              dashboardId={d.id}
              period={period}
              customDays={customDays}
              range={range}
              pageIds={d.pages}
              initialPage={q.page}
              creatives={access}
              metricPrefs={d.metricPrefs}
              hideSpend={shared.hideSpend}
              filters={filters}
              db={shared.db}
              toolbar={<PeriodNav period={period} customDays={customDays} range={range} />}
            />
          </Suspense>
          {clientPortalExtras}
        </PublicShell>
      </VisitTracker>
    );
  }

  // os números reais das contas ligadas (lidos com a chave de serviço do link, só leitura);
  // sem conta ligada, nada de amostra para o cliente: só a mensagem
  const template = anyDashboardTemplate(d.templateId);
  const { realData, linkedPlatforms, sourceExtras, mmm, coverage } = showsSampleData(d) ? {} : await loadDashboardData(d, template, { period, customDays, range, db: shared.db });
  if (!realData) return <ShareMessage kind="sample" />;
  // mesmas metas e mesma capa do painel (a capa dos visuais com capa e a planilha do lançamento), como em /app/d
  const cover = hasCoverSkin(template?.skin) || d.pages.includes("mmm") ? await loadCoverData(shared.db, d.id, shared.workspaceId) : undefined;
  // só leitura: o código e o e-mail de serviço da planilha servem para conectar a planilha no painel, e não vão para o cliente
  const coverData = cover ? { ...cover, code: "", serviceEmail: null } : undefined;
  // selo "Rastreamento": interno do gestor; no link do cliente só com a opção do dashboard ligada
  const tracking = await loadDashboardTracking(shared.workspaceId, d.id, shared.db);
  const showTracking = tracking?.show ? tracking : null;
  return (
    <>
      <PublicSampleDashboard
      token={token}
      shell={{ brand: shared.brand, note }}
      coverage={coverage}
      dashboard={{ id: d.id, templateId: d.templateId, name: d.name, client: d.client, pages: d.pages, pageTitles: d.pageTitles, settings: { ...d.settings, period, customDays, range }, metricPrefs: d.metricPrefs, layout: d.layout, metricGoals: d.metricGoals }}
      brand={{ color: shared.brand.color ?? "", logo: shared.brand.logoUrl ?? undefined, hideVyz: shared.brand.hideVyz }}
      footnote={
        // "Ver no app" só com o app numa loja: antes disso o cliente não teria onde baixar
        appPublished() ? (
          <>
            <Link href={appPathOf(token)} className="pointer-events-auto font-semibold underline underline-offset-2">
              Ver no app
            </Link>
            {" · "}
            {note}
          </>
        ) : (
          note
        )
      }
      hideSpend={shared.hideSpend}
      initialPage={q.page}
      creativesAccess={{ tier: shared.tier, upsell: false, tab: q.tab }}
      initialFilters={filters}
      realData={realData}
      linkedPlatforms={linkedPlatforms}
      sourceExtras={sourceExtras}
      mmmReadiness={mmm}
      coverData={coverData}
      // o cliente vê os alertas; o "peça acesso ao dono do BM" é recado para a equipe
      trackingChip={showTracking ? <TrackingChip status={{ ...showTracking.status, notices: [] }} /> : undefined}
      trackingInPresent={!!showTracking}
      trackingAlerts={showTracking?.status.alerts}
      />
      {clientPortalExtras && <div className="mx-auto max-w-7xl px-4 pb-10 sm:px-6">{clientPortalExtras}</div>}
    </>
  );
}
