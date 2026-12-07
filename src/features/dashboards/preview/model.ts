// Prévia de um dashboard na lista (miniatura do cartão e popup ao passar o mouse): o que ela
// mostra e de onde vêm os números. Regra do produto: dashboard com conta ligada nunca aparece
// com números de exemplo. Ou a prévia desenha os números reais dele, ou fica a faixa neutra.

import type { PlatformId } from "@/features/accounts/platforms";
import type { LaunchRow, LaunchSummary } from "@/features/import/launch-sheet";
import type { Dataset } from "@/features/metrics/source";
import { isCustomPage } from "@/features/templates/custom-pages";
import type { DashboardTemplate, PageId } from "@/features/templates/types";
import type { Brand } from "@/features/workspace/workspace";
import type { MetricGoal } from "../goals";
import type { PageGrid } from "../layout/model";
import type { MetricPrefs } from "../metric-prefs";
import { showsSampleData } from "../sample-gate";
import type { SourceExtras } from "../SourcePages";

/** Quantos dashboards vão num pedido só (o servidor lê os do lote em paralelo). */
export const PREVIEW_BATCH = 4;

/** Abas das fontes (GA4, CRM, orgânico) que a prévia desenha quando a conta delas está ligada. */
const SOURCE_PAGES = ["site", "canais-site", "crm", "instagram", "pagina-facebook", "conteudo"] as const;
export type SourcePageId = (typeof SOURCE_PAGES)[number];
/** Recursos do Avançado com tela própria (rolam por dentro, pedem leituras à parte): sem prévia. */
const FEATURE_PAGES: readonly string[] = ["criativos-ao-vivo", "previsao", "mmm"];

export type PreviewTab =
  /** A primeira aba é a do visual do modelo (Lavanda, Pulso...). */
  | { kind: "skin"; page: PageId }
  /** Aba de blocos padrão (cards e gráficos na grade). */
  | { kind: "grid"; page: PageId }
  /** Aba de uma fonte (site, CRM, orgânico). */
  | { kind: "source"; page: SourcePageId }
  /** A prévia não desenha esta aba (recursos do Avançado): fica a faixa neutra. */
  | { kind: "none"; page: PageId };

/** A primeira aba do dashboard (a que abre ao clicar) e como a prévia a desenha. */
export function previewTab(t: Pick<DashboardTemplate, "pages" | "skin" | "composed">, pages: readonly PageId[]): PreviewTab {
  const page = pages[0] ?? t.pages[0];
  // página personalizada na frente: a prévia não desenha a grade dela (fica a faixa neutra)
  if (isCustomPage(page)) return { kind: "none", page };
  if (t.skin && page === t.pages[0]) return { kind: "skin", page };
  if (t.composed) {
    if ((SOURCE_PAGES as readonly string[]).includes(page)) return { kind: "source", page: page as SourcePageId };
    if (FEATURE_PAGES.includes(page)) return { kind: "none", page };
  }
  return { kind: "grid", page };
}

/**
 * De onde vêm os números da prévia de um cartão:
 *   - "sample": sem conta ativa ligada, a amostra do modelo (com o selo "Amostra");
 *   - "real": com conta ativa, só os números reais (carregados do servidor);
 *   - "neutral": dashboard "ao vivo" antigo, sem prévia (a faixa das contas).
 */
export type PreviewSource = "sample" | "real" | "neutral";

export function previewSource(d: { live: boolean; sources: readonly { isEnabled: boolean }[] }): PreviewSource {
  if (showsSampleData(d)) return "sample";
  return d.live ? "neutral" : "real";
}

/** O que o servidor entrega para desenhar a primeira aba com os números reais (tudo serializável). */
export type DashboardPreviewData = {
  dataset: Dataset;
  linkedPlatforms: PlatformId[];
  /** GA4, CRM e orgânico reais (modelos novos, quando há conta deles ligada). */
  sourceExtras?: SourceExtras;
  /** Última sincronização (a mais antiga das contas), há quantas horas, e o fuso. */
  syncedAt: string | null;
  syncHours: number | null;
  timeZone: string;
  /** O que a pessoa personalizou: cards visíveis, a disposição da primeira aba e as metas. */
  metricPrefs: MetricPrefs;
  grid: PageGrid | null;
  metricGoals: MetricGoal[];
  brand: Brand;
  /** Visuais com capa: a imagem, o endereço e a planilha do lançamento (os números dela entram no funil). */
  cover?: unknown;
  sheet?: { link: string | null; rows: LaunchRow[]; summary: LaunchSummary; error: string | null } | null;
};

/**
 * Há algum número para mostrar? Conta ligada que ainda não sincronizou nada (ou sem movimento
 * nos dois períodos) não vira prévia: um dashboard todo zerado parece erro, a faixa neutra não.
 */
export function hasNumbers(data: Pick<DashboardPreviewData, "dataset" | "sourceExtras">): boolean {
  const day = (d: Dataset["current"][number]) => d.spend > 0 || d.impressions > 0 || d.clicks > 0 || d.conversions > 0 || d.revenue > 0 || d.leads > 0 || d.sessions > 0 || d.views > 0;
  if (data.dataset.current.some(day) || data.dataset.previous.some(day)) return true;
  const x = data.sourceExtras;
  if (!x) return false;
  return x.analytics.some((r) => r.sessions > 0) || (x.crm?.length ?? 0) > 0 || !!x.organic.all?.hasData || !!x.organic.instagram?.hasData || !!x.organic.facebook?.hasData;
}

/** A prévia desta aba depende de uma fonte que precisa estar ligada (senão o dashboard mostraria exemplo nela). */
export function sourceReady(tab: PreviewTab, extras: SourceExtras | undefined): boolean {
  if (tab.kind !== "source") return true;
  if (!extras) return false;
  if (tab.page === "site" || tab.page === "canais-site") return extras.analytics.length > 0;
  if (tab.page === "crm") return (extras.crm?.length ?? 0) > 0;
  if (tab.page === "instagram") return !!extras.organic.instagram;
  if (tab.page === "pagina-facebook") return !!extras.organic.facebook;
  return !!extras.organic.all;
}
