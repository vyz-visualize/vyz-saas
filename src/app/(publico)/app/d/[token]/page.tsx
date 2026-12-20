import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { parseCreativesQuery } from "@/features/analytics/creatives/query";
import { creativesLanding } from "@/features/analytics/creatives/tabs";
import { parseFilters } from "@/features/analytics/filters";
import { LiveDashboard, LiveDashboardSkeleton } from "@/features/analytics/LiveDashboard";
import { CoverageNotice } from "@/features/dashboards/CoverageNotice";
import { hasCoverSkin } from "@/features/dashboards/skins/blocks";
import { periodFromQuery } from "@/features/dashboards/model";
import { PeriodNav } from "@/features/dashboards/PeriodNav";
import { SampleDashboard } from "@/features/dashboards/SampleDashboard";
import { showsSampleData } from "@/features/dashboards/sample-gate";
import { PublicShell, ShareMessage } from "@/features/share/SharedDashboard";
import { anyDashboardTemplate } from "@/features/templates/live";
import { loadCoverData } from "@/server/dashboards/cover";
import { loadDashboardData } from "@/server/dashboards/real-data";
import { openAppView } from "@/server/share/app-view";

// O dashboard dentro do app Vyzualize: a mesma tela do visual escolhido no site, sem a
// moldura do painel, sem rodapé e sem registro de visita (quem abre é da equipe, ou o
// cliente, cuja visita o app já registra). O código na URL é assinado e vale poucas horas.
export const metadata: Metadata = { title: "Dashboard", referrer: "no-referrer", robots: { index: false, follow: false } };

// Sem zoom de pinça: a tela se ajusta à largura do celular, e tocar num campo não amplia a página.
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false };

// Bloqueante, como o link público: o código é conferido antes de a resposta começar.
export const instant = false;

// O app lê data-app-expired e pede um código novo sozinho (a pessoa nem vê esta tela).
function AppMessage({ title, text, expired }: { title: string; text: string; expired?: boolean }) {
  return (
    <div data-app-view data-app-expired={expired || undefined} className="flex min-h-dvh items-center justify-center bg-bg px-6 text-center text-fg">
      <div>
        <h1 className="title text-xl">{title}</h1>
        <p className="mx-auto mt-2 max-w-sm text-[14px] text-fg-2">{text}</p>
      </div>
    </div>
  );
}

export default async function Page({ params, searchParams }: PageProps<"/app/d/[token]">) {
  await connection();
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const view = await openAppView(token);
  if (view.kind === "expired") return <AppMessage title="Abra o dashboard de novo" text="Esta tela ficou aberta por muito tempo. Volte e toque no dashboard para carregar os números atualizados." expired />;
  if (view.kind === "invalid") return <AppMessage title="Dashboard não encontrado" text="Ele pode ter sido apagado, ou o seu acesso foi retirado. Volte para a lista de dashboards." />;
  if (view.kind !== "ok") return <ShareMessage kind={view.kind} />;

  const d = view.dashboard;
  const { period, customDays, range } = periodFromQuery(query, d.settings);
  const q = creativesLanding(d.pages, parseCreativesQuery(query));
  const filters = parseFilters(query);
  const access = { tier: view.tier, tab: q.tab, ads: q.ads, upsell: false };

  if (d.live) {
    return (
      <div data-app-view>
        <PublicShell brand={view.brand}>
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
              hideSpend={view.hideSpend}
              filters={filters}
              db={view.db}
              toolbar={<PeriodNav period={period} customDays={customDays} range={range} />}
            />
          </Suspense>
        </PublicShell>
      </div>
    );
  }

  const template = anyDashboardTemplate(d.templateId);
  const { realData, linkedPlatforms, sourceExtras, mmm, coverage } = showsSampleData(d) ? {} : await loadDashboardData(d, template, { period, customDays, range, db: view.db });
  if (!realData) return <ShareMessage kind="sample" />;
  // mesmas metas e mesma capa do painel: a capa dos visuais com capa (Fachada) e a planilha do lançamento (capa e MMM)
  const cover = hasCoverSkin(template?.skin) || d.pages.includes("mmm") ? await loadCoverData(view.db, d.id, view.workspaceId) : undefined;
  // só leitura: o código e o e-mail de serviço da planilha servem para conectar a planilha no painel, e não vão para quem só vê
  const coverData = cover ? { ...cover, code: "", serviceEmail: null } : undefined;
  return (
    <div data-app-view>
      <PublicShell brand={view.brand} bleed>
        <CoverageNotice coverage={coverage} />
        <SampleDashboard
          dashboard={{ id: d.id, templateId: d.templateId, name: d.name, client: d.client, pages: d.pages, pageTitles: d.pageTitles, settings: { ...d.settings, period, customDays, range }, metricPrefs: d.metricPrefs, layout: d.layout, metricGoals: d.metricGoals }}
          brand={{ color: view.brand.color ?? "", logo: view.brand.logoUrl ?? undefined, hideVyz: view.brand.hideVyz }}
          fullScreen
          embedded
          hideSpend={view.hideSpend}
          initialPage={q.page}
          creativesAccess={{ tier: view.tier, upsell: false, tab: q.tab }}
          initialFilters={filters}
          realData={realData}
          linkedPlatforms={linkedPlatforms}
          sourceExtras={sourceExtras}
          mmmReadiness={mmm}
          coverData={coverData}
        />
      </PublicShell>
    </div>
  );
}
