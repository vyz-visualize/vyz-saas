// Prévias da lista de dashboards na bancada: no lugar do servidor, linhas fictícias no formato
// do armazém, pelo mesmo caminho dos dados reais (datasetFromWarehouse). Só para conferir a
// miniatura e o popup sem banco. Um id com "vazio" responde que não há o que mostrar (o cartão
// fica com a faixa neutra).

import { sampleRows } from "@/features/analytics/preview";
import type { DashboardListItem } from "@/features/dashboards/model";
import type { LoadPreviews } from "@/features/dashboards/preview/CardPreview";
import type { DashboardPreviewData } from "@/features/dashboards/preview/model";
import { datasetFromWarehouse } from "@/features/metrics/warehouse-dataset";
import { anyDashboardTemplate } from "@/features/templates/live";

const TODAY = "2026-11-13";

function build(d: DashboardListItem): DashboardPreviewData | null {
  const t = anyDashboardTemplate(d.templateId);
  if (!t || d.id.includes("vazio")) return null;
  const platforms = [...new Set(d.sources.filter((s) => s.isEnabled).map((s) => s.platformId))].filter((p): p is "meta" | "google" => p === "meta" || p === "google");
  const sets = platforms.map((p) => sampleRows(p, { period: d.settings.period, customDays: d.settings.customDays, today: TODAY }));
  if (!sets.length) return null;
  return {
    // sem a meta de custo dos cartões da bancada (R$ 120 mil por venda, só para a amostra): ela achataria o gráfico
    dataset: datasetFromWarehouse(sets, { profile: t.profile, today: TODAY, current: sets[0].current, previous: sets[0].previous, margin: d.settings.margin || undefined, budget: d.settings.budget || undefined }),
    linkedPlatforms: platforms,
    syncedAt: `${TODAY}T12:00:00.000Z`,
    syncHours: 3,
    timeZone: "America/Sao_Paulo",
    metricPrefs: {},
    grid: null,
    metricGoals: [],
    brand: { color: "#4B5320", hideVyz: false },
  };
}

/** delay: cada lote demora isso (para ver a faixa neutra e o "Carregando a prévia…"). fail: todo pedido falha (a lista fica como era). */
export function benchPreviews(items: readonly DashboardListItem[], delay: number, fail = false): LoadPreviews {
  return async (ids) => {
    await new Promise((r) => setTimeout(r, delay));
    if (fail) throw new Error("bancada: falha pedida");
    return Object.fromEntries(
      ids.map((id) => {
        const d = items.find((x) => x.id === id);
        return [id, d ? build(d) : null];
      }),
    );
  };
}
