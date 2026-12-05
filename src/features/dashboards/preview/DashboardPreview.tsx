"use client";

// A primeira aba de um dashboard, só para olhar (lista de dashboards): na miniatura do cartão
// ("thumb", o topo da aba) e no popup ao passar o mouse ("screen", a primeira tela encaixada em
// 16:9, como na tela do dashboard: o que não cabe vira outra tela, nada rola). Desenha com os
// mesmos blocos do dashboard (visual do modelo, grade, páginas das fontes) e com o que a pessoa
// personalizou. Os números vêm de quem chama: os reais (do servidor) ou a amostra do modelo.

import { useCallback, useMemo, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { PLATFORMS } from "@/features/accounts/platforms";
import { cardIds, fromDataset } from "@/features/analytics/creatives/card-metrics";
import { CardPrefsProvider } from "@/features/analytics/creatives/CardMetrics";
import { NO_FILTERS } from "@/features/analytics/filters";
import { metric as metricDefinition } from "@/features/metrics/definitions";
import { filterDataset } from "@/features/metrics/filter-dataset";
import { withLaunchSheet } from "@/features/metrics/launch-dataset";
import { resultNotice } from "@/features/metrics/result-notice";
import type { Dataset } from "@/features/metrics/source";
import { DEFAULT_TIME_ZONE, localDate } from "@/features/sync/dates";
import { dashboardTemplate } from "@/features/templates/dashboards";
import { PAGE_PLATFORM } from "@/features/templates/dashboards/composed";
import { PAGES } from "@/features/templates/pages";
import type { PageId, PageLayout } from "@/features/templates/types";
import { PERIODS } from "@/features/workspace/types";
import type { Brand } from "@/features/workspace/workspace";
import { brandVars } from "../brand";
import { BrandMark, sampleLayout } from "../DashboardBody";
import { DashboardNav } from "../DashboardNav";
import { pageLayout, sampleDefaultKpis } from "../data";
import { GridPage } from "../layout/GridPage";
import { pageRules } from "../layout/page-rules";
import { useDashboardLayout } from "../layout/useDashboardLayout";
import { isSampleMetric, pageCatalog, pageKpiIds, sampleCatalog, visibleIds } from "../metric-prefs";
import type { DashboardListItem } from "../model";
import { PageIcon } from "../PageIcon";
import { SkinView } from "../skins";
import { hasCoverSkin, isFramedSkin, skinTabs } from "../skins/blocks";
import { ChannelsPage, CrmPage, FitFrame, OrganicSourcePage, SitePage, type SourceExtras } from "../SourcePages";
import { useDashboardCover } from "../useDashboardCover";
import { PageView } from "../widgets/PageView";
import { makeContext } from "../widgets/Widgets";
import { previewTab, sourceReady, type DashboardPreviewData, type PreviewTab } from "./model";

export type PreviewSpec = Pick<DashboardListItem, "templateId" | "name" | "client" | "pages" | "settings">;

/** Os números da prévia: os reais com tudo o que veio do servidor, ou só a amostra do modelo. */
export type PreviewNumbers = ({ real: true } & DashboardPreviewData) | { real: false; dataset: Dataset; brand?: Brand };

/** Largura em que a miniatura é desenhada antes de ser reduzida (a mesma das miniaturas de exemplo). */
export function thumbWidth(d: Pick<PreviewSpec, "templateId">): number {
  return dashboardTemplate(d.templateId)?.skin ? 1100 : 760;
}

/** Dá para desenhar a prévia deste dashboard? (senão, o cartão fica como está) extras: as fontes reais que vieram do servidor. */
export function canPreview(d: Pick<PreviewSpec, "templateId" | "pages">, extras?: SourceExtras): boolean {
  const t = dashboardTemplate(d.templateId);
  if (!t) return false;
  const tab = previewTab(t, d.pages);
  return tab.kind !== "none" && sourceReady(tab, extras);
}

function SourcePage({ tab, extras, ds, profile }: { tab: Extract<PreviewTab, { kind: "source" }>; extras: SourceExtras; ds: Dataset; profile: Dataset["spec"]["profile"] }) {
  switch (tab.page) {
    case "site":
      return <SitePage extras={extras} profile={profile} />;
    case "canais-site":
      return <ChannelsPage extras={extras} profile={profile} ds={ds} />;
    case "crm":
      return <CrmPage extras={extras} ds={ds} />;
    case "instagram":
      return <OrganicSourcePage extras={extras} which="instagram" />;
    case "pagina-facebook":
      return <OrganicSourcePage extras={extras} which="facebook" />;
    default:
      return <OrganicSourcePage extras={extras} which="conteudo" />;
  }
}

export function DashboardPreview({ d, numbers, mode }: { d: PreviewSpec; numbers: PreviewNumbers; mode: "thumb" | "screen" }) {
  const t = dashboardTemplate(d.templateId);
  const real = numbers.real ? numbers : null;
  const today = useMemo(() => localDate(new Date(), DEFAULT_TIME_ZONE), []);
  // visuais com capa: a planilha do lançamento entra por cima dos números das plataformas, como no dashboard
  const coverSkin = hasCoverSkin(t?.skin);
  const capa = useDashboardCover({ initial: real?.cover, editable: false, host: real?.sheet ? { sheet: real.sheet } : undefined, today });
  const ds = useMemo(
    () => (capa.launch && coverSkin ? withLaunchSheet(numbers.dataset, capa.launch.rows, { today, missing: capa.launch.missing }) : numbers.dataset),
    [capa.launch, coverSkin, numbers.dataset, today],
  );
  // a disposição salva da primeira aba (ou a do modelo), pelas mesmas regras do dashboard
  const templateOf = useCallback((p: PageId): PageLayout => (t ? pageLayout(t, p) : { kpis: [], widgets: [] }), [t]);
  const accept = useCallback((p: PageId) => (t ? pageRules(t, p).accept : () => false), [t]);
  const baseOf = useCallback((p: PageId) => (t ? pageRules(t, p).base() : []), [t]);
  const tab = t ? previewTab(t, d.pages) : null;
  const grid = useDashboardLayout({ initial: tab && real?.grid ? { [tab.page]: real.grid } : undefined, pages: d.pages, templateOf, accept, baseOf });
  if (!t || !tab || tab.kind === "none") return null;
  const extras = real?.sourceExtras;
  if (tab.kind === "source" && !sourceReady(tab, extras)) return null;

  const page = tab.page;
  const fit = mode === "screen";
  // os cards da aba: os do modelo que seguem visíveis e os que a pessoa adicionou
  const catalog = sampleCatalog(t.profile, sampleDefaultKpis(t, d.pages), t.sources);
  const pageKpis = pageLayout(t, page).kpis.map((k) => k.metric as string);
  const prefs = real?.metricPrefs.sample;
  const layout = sampleLayout(pageLayout(t, page), pageKpiIds(catalog, pageKpis, prefs?.kpis).filter(isSampleMetric));
  const ctxOptions = { compare: true, showPrevious: true, visibleColumns: new Set(visibleIds(pageCatalog(catalog, pageKpis), "columns", prefs?.columns)), today, goals: real?.metricGoals };
  const ctx = makeContext(ds, ctxOptions);
  // aba de uma plataforma (Meta, Google) num dashboard com mais de uma: só os números dela
  const only = PAGE_PLATFORM[page];
  const scoped = t.composed && only && ds.adPlatforms.length > 1 && ds.adPlatforms.includes(only) ? filterDataset(ds, { ...NO_FILTERS, platforms: [only] }, { today }) : null;
  const pageCtx = scoped ? makeContext(scoped.ds, { ...ctxOptions, base: ctx, chart: scoped.chart, platformsDs: scoped.platforms }) : ctx;
  const periodLabel = PERIODS.find((p) => p.value === d.settings.period)?.label ?? "";
  const tabs = skinTabs(t.skin, d.pages.length ? d.pages : t.pages, ds);
  const framed = isFramedSkin(t.skin);
  const brand = numbers.brand;

  // o miolo das abas que o visual não desenha
  const content: ReactNode =
    tab.kind === "skin" ? null : tab.kind === "source" && extras ? (
      <FitFrame fit={fit}>
        <SourcePage tab={tab} extras={extras} ds={ds} profile={t.profile} />
      </FitFrame>
    ) : fit ? (
      <GridPage page={page} layout={layout} ctx={pageCtx} grid={grid} fit />
    ) : (
      <PageView layout={layout} ctx={pageCtx} variant="compact" />
    );

  const skinView = t.skin && (tab.kind === "skin" || framed) && (
    <SkinView
      skin={t.skin}
      ctx={ctx}
      pageCtx={pageCtx}
      name={d.name}
      client={d.client}
      pages={tabs}
      active={page}
      periodLabel={periodLabel}
      syncHours={real?.syncHours ?? undefined}
      syncedAt={real?.syncedAt ?? undefined}
      timeZone={real?.timeZone}
      cards={{ source: fromDataset(ctx.ds, metricDefinition("conversions", t.profile).label), level: null }}
      cover={coverSkin ? { value: capa.cover.value } : undefined}
      sheet={coverSkin ? { ...capa.sheet, connect: undefined, disconnect: undefined } : undefined}
      grid={{ items: grid.items(page), fit }}
    >
      {content}
    </SkinView>
  );

  const notice = resultNotice(ds);
  const body = skinView ? (
    skinView
  ) : mode === "thumb" ? (
    <div className="bg-bg p-3">{content}</div>
  ) : (
    <div className="space-y-3 bg-bg p-4">
      <DashboardNav
        locked
        brand={<BrandMark brand={brand} />}
        name={d.name}
        client={d.client}
        chips={
          <>
            {(t.composed ? (real?.linkedPlatforms ?? []) : t.sources).map((s) => (
              <span key={s} className="rounded-full border border-line px-2 py-px text-[11px] text-fg-2">
                {PLATFORMS[s].name}
              </span>
            ))}
            <span className="rounded-full bg-accent-soft px-2 py-px text-[11px] font-medium text-fg">{numbers.real ? "Dados reais" : "Amostra · dados fictícios"}</span>
          </>
        }
        tabs={{ items: tabs.map((p) => ({ value: p, label: PAGES[p].name, icon: <PageIcon page={p} /> })), value: page, onChange: () => {} }}
        period={() => <span className="inline-flex h-9 items-center rounded-control border border-line px-3 text-[13px] text-fg-2">{periodLabel}</span>}
      />
      {notice && <p className="rounded-control border border-line bg-surface-2/60 px-3 py-2 text-[12.5px] text-fg">{notice}</p>}
      {content}
    </div>
  );

  return (
    <TooltipProvider>
      <CardPrefsProvider value={t.skin ? { ids: cardIds(real?.metricPrefs.creatives, t.skin), hideSpend: false } : null}>
        <div className="tokens-brand text-fg" style={brandVars(brand?.color)}>
          {body}
        </div>
      </CardPrefsProvider>
    </TooltipProvider>
  );
}
