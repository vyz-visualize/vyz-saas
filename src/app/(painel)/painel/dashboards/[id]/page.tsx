import type { Metadata } from "next";
import { CoverageNotice } from "@/features/dashboards/CoverageNotice";
import { canArrangeLayout } from "@/features/dashboards/layout/model";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LockedPages } from "@/features/dashboards/LockedPages";
import { EmptyState } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { parseCreativesQuery } from "@/features/analytics/creatives/query";
import { creativesLanding } from "@/features/analytics/creatives/tabs";
import { parseFilters } from "@/features/analytics/filters";
import { sampleCreatives, sampleExtras } from "@/features/analytics/creatives/sample";
import { LiveDashboard, LiveDashboardSkeleton } from "@/features/analytics/LiveDashboard";
import { brandVars } from "@/features/dashboards/brand";
import { DashboardActions } from "@/features/dashboards/DashboardActions";
import { periodFromQuery } from "@/features/dashboards/model";
import { BrandMark } from "@/features/dashboards/DashboardBody";
import { DASHBOARD_CREDIT, pickDashboardLogo } from "@/features/dashboards/logo";
import { PeriodNav } from "@/features/dashboards/PeriodNav";
import { SampleDashboard } from "@/features/dashboards/SampleDashboard";
import { DashboardSkeleton } from "@/features/dashboards/BuildingDashboard";
import { anyDashboardTemplate } from "@/features/templates/live";
import { FocusBarActions } from "@/features/workspace/FocusBarActions";
import { hasRole } from "@/features/workspace/session";
import { requireWorkspace } from "@/server/auth/workspace";
import { getDashboard } from "@/server/dashboards/queries";
import { loadDashboardData } from "@/server/dashboards/real-data";
import { getMyGuides } from "@/server/guides/queries";
import { createServerSupabase } from "@/server/supabase/server";
import { tourPending } from "@/features/onboarding/guides";
import { DashboardTour } from "@/features/onboarding/DashboardTour";
import { SampleNotice } from "@/features/dashboards/SampleNotice";
import { SyncStamp } from "@/features/dashboards/SyncStamp";
import { isSamePageNavigation } from "@/server/http/request";
import { logActivity } from "@/server/history/log";
import { hasCoverSkin } from "@/features/dashboards/skins/blocks";
import { loadCoverData } from "@/server/dashboards/cover";
import { TrackingChip } from "@/features/tracking/TrackingChip";
import { loadDashboardTracking } from "@/server/tracking/queries";
import { IntelligencePanel } from "@/features/intelligence/IntelligencePanel";
import { PortalMilestonesAndGoals } from "@/features/portal/PortalMilestonesAndGoals";
import { loadDashboardIntelligenceBundle, loadDashboardPortalBundle } from "@/server/portal/queries";

export const metadata: Metadata = { title: "Dashboard" };

/** Horas desde a sincronização mais antiga das contas (na hora de abrir a página). */
function hoursSince(iso: string): number {
  return Math.max(0, (Date.now() - Date.parse(iso)) / 3_600_000);
}

export default function Page({ params, searchParams }: PageProps<"/painel/dashboards/[id]">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Ver params={params} searchParams={searchParams} />
    </Suspense>
  );
}

// Sessão, banco e ?periodo= são dados da requisição. Trocar o período navega
// (?periodo=…&dias=…) e o servidor desenha de novo; os números vêm do cache por conta.
async function Ver({ params, searchParams }: Pick<PageProps<"/painel/dashboards/[id]">, "params" | "searchParams">) {
  await connection();
  const { id } = await params;
  const session = await requireWorkspace({ next: `/painel/dashboards/${id}` });
  const [d, query] = await Promise.all([getDashboard(id), searchParams]);
  if (!d)
    return (
      <EmptyState
        title="Dashboard não encontrado"
        text="Ele pode ter sido apagado ou ser de outra organização."
        action={
          <Link href="/painel/dashboards" className={btn.small}>
            Ver meus dashboards
          </Link>
        }
      />
    );

  const { period, customDays, range } = periodFromQuery(query, d.settings);
  const filters = parseFilters(query);
  // só a abertura da página conta: filtrar, limpar e trocar o período não
  if (!(await isSamePageNavigation(`/painel/dashboards/${d.id}`))) {
    await logActivity({
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      event: "dashboard.viewed",
      entityType: "dashboard",
      entityId: d.id,
      metadata: { period, live: d.live },
    });
  }
  const canEdit = hasRole(session.role, "member");
  // tour do primeiro dashboard: uma vez por pessoa (user_guides); sem a tabela no banco, não aparece
  const tour = tourPending(await getMyGuides(session.user.id));
  const ws = session.workspace;
  const whiteLabel = !!session.access.entitlements?.whiteLabel;
  // logo e cor da empresa em todos os planos; cor própria por dashboard e "ocultar VYZ" só no Personalizado
  const color = (whiteLabel && d.brand?.color) || ws.brandColor || null;
  // a logo: a do próprio dashboard, senão a do workspace (cliente) dele, senão a da organização
  const clientLogo = (d.projectId && session.projects?.find((p) => p.id === d.projectId)?.logoUrl) || null;
  const brand = { color: color ?? "", logo: pickDashboardLogo(d.logoUrl, clientLogo, ws.brandLogoUrl) ?? undefined, hideVyz: whiteLabel && (ws.hideVyzBrand || !!d.brand?.hideVyz) };
  // o link antigo de uma página que hoje mora em Criativos (?pagina=conteudo) abre Criativos na aba certa
  const q = creativesLanding(d.pages, parseCreativesQuery(query));
  const access = { tier: session.access.tier, tab: q.tab, ads: q.ads, upsell: true };
  const actions = canEdit ? <DashboardActions dashboard={{ id: d.id, name: d.name, live: d.live }} period={period} pages={d.pages.length} editInPlace /> : undefined;

  // páginas do layout que o plano ainda não libera: vitrine borrada no fim
  const [portalBundle, intelligenceBundle] = await Promise.all([
    loadDashboardPortalBundle(d.id).catch(() => ({ annotations: [], goals: [], actuals: { spend: null, leads: null, conversions: null, revenue: null, cpa: null, roas: null, ctr: null, clicks: null } })),
    loadDashboardIntelligenceBundle(d.id).catch(() => ({ periodSpend: 0, periodStart: new Date().toISOString().slice(0, 10), periodEnd: new Date().toISOString().slice(0, 10), today: new Date().toISOString().slice(0, 10), dailySeries: [], mmmChannels: [] })),
  ]);
  const monthlyBudget = d.settings.budget != null && d.settings.budget > 0 ? d.settings.budget / 100 : null;
  const onda3Extras = (
    <div className="mt-6 space-y-6 print:hidden">
      <IntelligencePanel
        monthlyBudget={monthlyBudget}
        periodSpend={intelligenceBundle.periodSpend}
        periodStart={intelligenceBundle.periodStart}
        periodEnd={intelligenceBundle.periodEnd}
        today={intelligenceBundle.today}
        dailySeries={intelligenceBundle.dailySeries}
        mmmChannels={intelligenceBundle.mmmChannels}
      />
      <PortalMilestonesAndGoals
        dashboardId={d.id}
        initialAnnotations={portalBundle.annotations}
        initialGoals={portalBundle.goals}
        actuals={portalBundle.actuals}
        canEdit={canEdit}
      />
    </div>
  );
  const upsell = <LockedPages templateId={d.templateId} tier={session.access.tier} pagesTier={session.access.entitlements?.pages ?? null} />;

  if (d.live) {
    // selo "Rastreamento" na barra do topo (a apresentação é em tela cheia do dashboard: a barra não aparece)
    const liveTracking = await loadDashboardTracking(session.workspace.id, d.id);
    return (
      <div style={brandVars(color)}>
        {/* editar, compartilhar e exportar ficam na barra do topo da tela, não no dashboard */}
        <FocusBarActions>
          {liveTracking && <TrackingChip status={liveTracking.status} canEdit={canEdit} dashboard={{ id: d.id, showToClient: liveTracking.show }} />}
          {actions}
        </FocusBarActions>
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
            filters={filters}
            canCustomize={canEdit}
            toolbar={<PeriodNav period={period} customDays={customDays} range={range} />}
            logo={<BrandMark brand={brand} />}
            autoRefresh
          />
        </Suspense>
        {/* o rodapé de todo dashboard (some só com a marca VYZ oculta, no Personalizado) */}
        {!brand.hideVyz && <p className="mt-4 text-right text-[11.5px] text-fg-2 print:hidden">{DASHBOARD_CREDIT}</p>}
        {onda3Extras}
        {upsell}
        {tour && <DashboardTour />}
      </div>
    );
  }

  const template = anyDashboardTemplate(d.templateId);
  // contas ligadas: o modelo desenha com os dados reais delas; sem nenhuma, a amostra (com o aviso fixo)
  const { realData, linkedPlatforms, sourceExtras, sync, mmm, coverage } = await loadDashboardData(d, template, { period, customDays, range });
  const sample = !realData;
  // selo "Rastreamento": só com dados reais (contas Meta ligadas ao dashboard)
  const tracking = realData ? await loadDashboardTracking(session.workspace.id, d.id) : null;
  // "Conectar" no aviso: com conta ativa no workspace, liga ao dashboard (editar); sem nenhuma, conecta em Contas
  const hasEnabledAccounts = sample ? await workspaceHasEnabledAccounts(session.workspace.id) : false;
  // visuais com capa: a imagem, o endereço e a planilha do lançamento
  // a planilha do lançamento: a capa dos visuais com capa e a tela do MMM (resultado independente)
  const coverData = hasCoverSkin(template?.skin) || d.pages.includes("mmm") ? await loadCoverData(await createServerSupabase(), d.id, session.workspace.id) : undefined;
  return (
    <>
      <CoverageNotice coverage={coverage} />
      {sample && <SampleNotice connectHref={hasEnabledAccounts ? `/painel/dashboards/${d.id}/editar` : "/painel/contas"} canConnect={canEdit} />}
      <SampleDashboard
        realData={realData}
        sampleOnly={sample}
        linkedPlatforms={linkedPlatforms}
        sourceExtras={sourceExtras}
        mmmReadiness={mmm}
        syncStamp={sync?.lastSyncedAt ? <SyncStamp dashboardId={d.id} lastSyncedAt={sync.lastSyncedAt} timeZone={sync.timeZone} autoRefresh /> : undefined}
        syncHours={sync?.lastSyncedAt ? hoursSince(sync.lastSyncedAt) : undefined}
        trackingChip={tracking ? <TrackingChip status={tracking.status} canEdit={canEdit} dashboard={{ id: d.id, showToClient: tracking.show }} /> : undefined}
        trackingInPresent={tracking?.show}
        trackingAlerts={tracking?.status.alerts}
        syncedAt={sync?.lastSyncedAt ?? undefined}
        timeZone={sync?.timeZone}
        dashboard={{
          id: d.id,
          templateId: d.templateId,
          name: d.name,
          client: d.client,
          pages: d.pages,
          pageTitles: d.pageTitles,
          settings: { ...d.settings, period, customDays, range },
          metricPrefs: d.metricPrefs,
          layout: d.layout,
          metricGoals: d.metricGoals,
        }}
        brand={brand}
        canEdit={canEdit}
        coverData={coverData}
        canArrange={canArrangeLayout(session.access.tier)}
        assemble={query.novo === "1"}
        initialPage={q.page}
        initialFilters={filters}
        backHref="/painel/dashboards"
        creatives={
          template && !realData ? sampleCreatives(template, { name: d.name, client: d.client, settings: d.settings }, d.pages, access, { period, customDays, range, filters }) : undefined
        }
        creativesAccess={{ tier: access.tier, upsell: true, tab: q.tab }}
        extraMetrics={template && !realData ? sampleExtras(template, { name: d.name, client: d.client, settings: d.settings }, { period, customDays, range, filters }) : undefined}
      />
      {/* no modelo que toma a tela toda, a vitrine ganha de volta o respiro da página (globals.css) */}
      <div className="focus-extra space-y-6">{onda3Extras}{upsell}</div>
      {tour && <DashboardTour />}
    </>
  );
}

/** O workspace tem alguma conta ativa (só para o destino do "Conectar" do aviso de dados de exemplo). */
async function workspaceHasEnabledAccounts(workspaceId: string): Promise<boolean> {
  const db = await createServerSupabase();
  const { count } = await db.from("ad_accounts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("is_enabled", true).not("connection_id", "is", null);
  return (count ?? 0) > 0;
}
