"use client";

// Dashboard de template com dados de exemplo: a configuração vem do banco e os
// números do gerador de amostra (mesmos para o mesmo nome + cliente). O PDF
// imprime todas as páginas, uma por folha.

import type { TrackingAlertDTO } from "@/features/tracking/types";
import type { MmmReadinessData } from "@/features/mmm/readiness";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { RefreshingOverlay } from "./RefreshingOverlay";
import type { DashFilters } from "@/features/analytics/filters";
import type { CreativesData, CreativesTab, SampleExtraMetric } from "@/features/analytics/types";
import type { Tier } from "@/features/pricing/entitlements";
import type { PageId } from "@/features/templates/types";
import type { Brand } from "@/features/workspace/workspace";
import { saveDashboardLayout, setDashboardPageHidden, saveDashboardMetricPrefs, saveDashboardCreativeCards } from "@/server/dashboards/actions";
import { askLayout } from "@/server/dashboards/ask";
import { connectLaunchSheet, disconnectLaunchSheet, saveDashboardCover, uploadDashboardCover } from "@/server/dashboards/cover-actions";
import type { CoverData } from "@/server/dashboards/cover";
import type { CoverHost } from "./useDashboardCover";
import { useMemo } from "react";
import { DashboardActions } from "./DashboardActions";
import type { Dataset } from "@/features/metrics/source";
import type { SourceExtras } from "./SourcePages";
import type { PlatformId } from "@/features/accounts/platforms";
import { DashboardBody, type DashboardSpec } from "./DashboardBody";
import { periodQuery } from "./model";

type Props = {
  dashboard: DashboardSpec & { id: string };
  /** Só dados de exemplo (sem conta ligada): compartilhar, PDF e relatório ficam bloqueados. */
  sampleOnly?: boolean;
  brand?: Brand;
  /** Botões do painel (member+). Sem isso, só leitura (link público, viewer). */
  canEdit?: boolean;
  hideSpend?: boolean;
  /** Montagem com scanner (logo depois de gerar). */
  assemble?: boolean;
  /** Mover e redimensionar blocos no Personalizar (Avançado). */
  canArrange?: boolean;
  /** Modelos que usam a Meta: a página de Criativos por plano. */
  creatives?: CreativesData;
  /** Contas ligadas: o plano de quem vê (libera ou trava a aba Comparativo de Criativos), se há oferta de plano (painel) e a aba pedida no endereço. */
  creativesAccess?: { tier?: Tier | null; upsell?: boolean; tab?: CreativesTab };
  /** Métricas novas do Personalizar, na escala do modelo. */
  extraMetrics?: readonly SampleExtraMetric[];
  initialPage?: PageId;
  /** Filtros que vieram na URL. */
  initialFilters?: DashFilters;
  /** No painel: para onde o voltar leva (o modelo com visual próprio toma a tela toda e traz o voltar nele). */
  backHref?: string;
  /** Link público: o dashboard ocupa a tela toda, sem o voltar. */
  fullScreen?: boolean;
  /** Texto à esquerda do rodapé (o aviso de só leitura do link público). */
  footnote?: ReactNode;
  /** Dentro do app (/app/d/<código>): sem rodapé; o app já é a Vyzualize. */
  embedded?: boolean;
  /** Dados reais das contas ligadas: trocar o período navega e o servidor lê de novo. */
  realData?: Dataset;
  /** GA4 e orgânico reais (modelos novos). */
  sourceExtras?: SourceExtras;
  linkedPlatforms?: PlatformId[];
  /** Selo "atualizado em" / "Atualizando…" (só no painel, com dados reais). */
  syncStamp?: ReactNode;
  trackingChip?: ReactNode;
  trackingInPresent?: boolean;
  trackingAlerts?: TrackingAlertDTO[];
  /** Horas desde a última sincronização (no servidor, na hora de abrir): o Pulso avisa quando atrasa. */
  syncHours?: number;
  /** O que falta para o MMM de cada cliente (dados reais com a aba de MMM). */
  mmmReadiness?: MmmReadinessData | null;
  /** Hora da última sincronização (ISO) e o fuso da conta. */
  syncedAt?: string;
  timeZone?: string;
  /** Visuais com capa: a capa e a planilha do lançamento salvas. */
  coverData?: CoverData;
};

export function SampleDashboard({ dashboard, brand, canEdit, canArrange, hideSpend, assemble, creatives, creativesAccess, extraMetrics, initialPage, initialFilters, backHref, fullScreen, footnote, embedded, realData, sourceExtras, linkedPlatforms, syncStamp, trackingChip, trackingInPresent, trackingAlerts, syncHours, syncedAt, timeZone, mmmReadiness, sampleOnly = false, coverData }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [printing, setPrinting] = useState(false);
  const dashboardId = dashboard.id;
  // capa e planilha: gravam pelas ações do servidor (só quem edita); no link público, só leitura
  const coverHost = useMemo<CoverHost | undefined>(() => {
    if (!coverData) return undefined;
    const sheet = coverData.sheet ? { link: coverData.sheet.link, rows: coverData.sheet.rows, summary: coverData.sheet.summary, error: coverData.sheet.error } : null;
    if (!canEdit) return { sheet, code: coverData.code, serviceEmail: coverData.serviceEmail };
    return {
      sheet,
      code: coverData.code,
      serviceEmail: coverData.serviceEmail,
      save: async (c) => {
        const r = await saveDashboardCover(dashboardId, { image: c.image, fit: c.fit, address: c.address });
        return r.ok ? { ok: true } : { ok: false, error: r.error.message };
      },
      upload: async (file) => {
        const form = new FormData();
        form.set("capa", file);
        const r = await uploadDashboardCover(dashboardId, form);
        return r.ok ? { ok: true, url: r.data.url } : { ok: false, error: r.error.message };
      },
      readSheet: async (link) => {
        const r = await connectLaunchSheet(dashboardId, link);
        return r.ok ? { ok: true, rows: r.data.rows, summary: r.data.summary } : { ok: false, error: r.error.message };
      },
      dropSheet: () => disconnectLaunchSheet(dashboardId),
    };
  }, [canEdit, coverData, dashboardId]);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done, { once: true });
    // espera os gráficos medirem a largura do A4 (ResizeObserver + 1 quadro) e as imagens dos
    // anúncios chegarem (as que estavam fora da tela ficam para depois: no PDF, saem todas; até 4 s)
    let cancelled = false;
    const t = window.setTimeout(async () => {
      const imgs = [...document.querySelectorAll<HTMLImageElement>("img[loading=lazy]")];
      for (const img of imgs) img.loading = "eager";
      const pending = imgs.filter((img) => !img.complete).map((img) => new Promise<void>((r) => { img.addEventListener("load", () => r(), { once: true }); img.addEventListener("error", () => r(), { once: true }); }));
      await Promise.race([Promise.all(pending), new Promise((r) => window.setTimeout(r, 4000))]);
      if (!cancelled) window.print();
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  // trocar o período ou um filtro pede ao servidor os números novos (alguns segundos): até chegarem,
  // a tela antiga fica coberta, para nunca mostrar o período novo com os números do antigo
  const [refreshing, startRefresh] = useTransition();
  const go = (href: string, replace = false) => startRefresh(() => (replace ? router.replace(href, { scroll: false }) : router.push(href, { scroll: false })));

  return (
    <RefreshingOverlay active={refreshing}>
    <DashboardBody
      spec={{ ...dashboard, brand, cover: coverData?.cover }}
      dataset={realData}
      sourceExtras={sourceExtras}
      linkedPlatforms={linkedPlatforms}
      syncStamp={syncStamp}
      trackingChip={trackingChip}
      trackingInPresent={trackingInPresent}
      trackingAlerts={trackingAlerts}
      syncHours={syncHours}
      mmmReadiness={mmmReadiness}
      syncedAt={syncedAt}
      timeZone={timeZone}
      hideSpend={hideSpend}
      assemble={assemble}
      printing={printing}
      creatives={creatives}
      creativesAccess={creativesAccess}
      extraMetrics={extraMetrics}
      initialPage={initialPage}
      initialFilters={initialFilters}
      backHref={backHref}
      fullScreen={fullScreen}
      footnote={footnote}
      embedded={embedded}
      coverHost={coverHost}
      onFilterNavigate={creatives || extraMetrics?.length || realData ? (search) => go(`${pathname}${search}`, true) : undefined}
      onPeriodChange={
        creatives || extraMetrics?.length || realData
          ? (period, customDays, days, range) => {
              // o endereço de agora (os filtros mudam a URL sem navegar): nada de filtro que já saiu voltar
              const q = new URLSearchParams(typeof window === "undefined" ? (params?.toString() ?? "") : window.location.search);
              q.delete("periodo");
              q.delete("dias");
              q.delete("inicio");
              q.delete("fim");
              q.delete("de");
              q.delete("ate");
              // "Mês anterior fechado": o período e o trecho do mês vão juntos
              if (days) {
                q.set("de", days.from);
                q.set("ate", days.to);
              }
              const rest = q.toString();
              go(`${pathname}?${periodQuery({ period, customDays, range })}${rest ? `&${rest}` : ""}`);
            }
          : undefined
      }
      customizeId={canEdit ? dashboard.id : undefined}
      saveMetrics={canEdit ? saveDashboardMetricPrefs : undefined}
      saveCards={canEdit ? saveDashboardCreativeCards : undefined}
      saveLayout={canEdit ? saveDashboardLayout : undefined}
      hidePage={
        canEdit
          ? async (id, page, hidden) => {
              const r = await setDashboardPageHidden(id, page, hidden);
              // a lista de abas vem do servidor: atualiza para a página sumir das abas
              if (r.ok) router.refresh();
              return r;
            }
          : undefined
      }
      askLayout={canEdit ? askLayout : undefined}
      canArrange={canEdit && canArrange}
      actions={
        canEdit ? (
          <DashboardActions dashboard={{ id: dashboard.id, name: dashboard.name, live: !sampleOnly }} period={dashboard.settings.period} pages={dashboard.pages.length} onExport={() => setPrinting(true)} sampleOnly={sampleOnly} editInPlace />
        ) : undefined
      }
    />
    </RefreshingOverlay>
  );
}
