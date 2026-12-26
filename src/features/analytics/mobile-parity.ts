// Paridade Desktop ↔ Mobile: aplica metric_prefs (KPIs visíveis e ordem)
// e a ordem dos cards/widgets configurada no desktop (dashboards.layout) na API
// mobile (/api/v1/dashboards/:id) e no app React Native.

import type { DashboardView, Kpi, LivePlatform } from "@/features/analytics/types";
import { parseMetricCardId, type DashboardLayout, type LayoutItem } from "@/features/dashboards/layout/model";
import { GOOGLE_CATALOG, IMPORT_CATALOG, META_CATALOG, parseMetricPrefs, visibleIds, type MetricPrefs } from "@/features/dashboards/metric-prefs";
import { anyDashboardTemplate } from "@/features/templates/live";
import type { PageId, WidgetSpec } from "@/features/templates/types";

export const DEFAULT_MOBILE_SECTIONS = [
  "insights",
  "campaigns",
  "funnel",
  "site",
  "creatives",
  "audience",
  "placements",
  "channels",
  "impressionShare",
  "searchTerms",
  "products",
  "hours",
  "regions",
  "devices",
] as const;

export type MobileSectionId = (typeof DEFAULT_MOBILE_SECTIONS)[number];

const catalogFor = (platform: LivePlatform) => (platform === "google" ? GOOGLE_CATALOG : platform === "import" ? IMPORT_CATALOG : META_CATALOG);

const sortGrid = (items: readonly LayoutItem[]): LayoutItem[] => [...items].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

/**
 * Filtra e ordena os KPIs do dashboard para o mobile seguindo metric_prefs do
 * desktop (e eventuais cards de métrica m:<plataforma>:<id> adicionados no
 * layout), respeitando hideSpend e mantendo pelo menos 1 KPI.
 */
export function applyMobileMetricPrefs<T extends DashboardView>(
  view: T,
  platform: LivePlatform,
  rawMetricPrefs: unknown,
  opts: { hideSpend?: boolean; layout?: unknown } = {},
): T {
  const prefs: MetricPrefs = parseMetricPrefs(rawMetricPrefs);
  const catalog = catalogFor(platform);
  const scopePrefs = prefs[platform]?.kpis ?? prefs.sample?.kpis;
  const visible = visibleIds(catalog, "kpis", scopePrefs, { hideSpend: opts.hideSpend });

  // Mapeia todos os KPIs disponíveis (principais + extras)
  const byId = new Map<string, Kpi>();
  for (const k of view.kpis) byId.set(k.id, k);
  for (const k of view.extraKpis ?? []) if (!byId.has(k.id)) byId.set(k.id, k);

  // Se o layout do desktop tiver cards de métrica m:<platform>:<id>, respeita a ordem deles
  const layoutCards: string[] = [];
  if (opts.layout && typeof opts.layout === "object") {
    const pages = opts.layout as DashboardLayout;
    const grid = pages["visao-geral"] ?? Object.values(pages).find((g) => Array.isArray(g) && g.length > 0);
    if (Array.isArray(grid)) {
      for (const item of sortGrid(grid)) {
        const parsed = parseMetricCardId(item.id);
        if (parsed && (parsed.platform === platform || parsed.platform === "all") && byId.has(parsed.metric)) {
          if (!layoutCards.includes(parsed.metric)) layoutCards.push(parsed.metric);
        }
      }
    }
  }

  const orderedIds: string[] = [];
  for (const id of visible) {
    if (byId.has(id) && !orderedIds.includes(id)) orderedIds.push(id);
  }
  for (const id of layoutCards) {
    if (byId.has(id) && !orderedIds.includes(id)) orderedIds.push(id);
  }

  const nextKpis = orderedIds.map((id) => byId.get(id)!).filter(Boolean);
  if (!nextKpis.length) return view;
  return { ...view, kpis: nextKpis };
}

function widgetToMobileSections(spec: WidgetSpec | undefined): MobileSectionId[] {
  if (!spec) return [];
  switch (spec.type) {
    case "alerts":
    case "audio":
      return ["insights"];
    case "table":
    case "ranking":
    case "rank":
    case "compare":
    case "scatter":
      return ["campaigns"];
    case "funnel":
      return ["funnel"];
    case "creatives":
    case "videos":
      return ["creatives"];
    case "audience":
      return ["audience"];
    case "searchTerms":
      return ["searchTerms"];
    case "breakdown": {
      const title = (spec.title ?? "").toLowerCase();
      if (title.includes("posic")) return ["placements"];
      if (title.includes("regi")) return ["regions"];
      if (title.includes("dispos")) return ["devices"];
      if (title.includes("hor")) return ["hours"];
      if (title.includes("canal") || title.includes("site")) return ["channels", "site"];
      if (title.includes("produt")) return ["products"];
      return ["placements", "regions", "devices"];
    }
    case "bars":
    case "split":
    case "platforms":
      return ["channels", "site"];
    default:
      return [];
  }
}

/**
 * Converte a ordem dos blocos configurados no desktop (dashboards.layout) na
 * ordem das seções do app mobile. Se não houver layout personalizado, mantém a
 * ordem padrão do mobile.
 */
export function resolveMobileSectionOrder(rawLayout: unknown, templateId?: string | null): MobileSectionId[] {
  if (!rawLayout || typeof rawLayout !== "object") return [...DEFAULT_MOBILE_SECTIONS];
  const pages = rawLayout as DashboardLayout;
  const pageKey = (pages["visao-geral"] ? "visao-geral" : Object.keys(pages).find((k) => Array.isArray(pages[k as keyof DashboardLayout]) && (pages[k as keyof DashboardLayout]?.length ?? 0) > 0)) as keyof DashboardLayout | undefined;
  const grid = pageKey ? pages[pageKey] : undefined;
  if (!Array.isArray(grid) || grid.length === 0) return [...DEFAULT_MOBILE_SECTIONS];

  const tpl = templateId ? anyDashboardTemplate(templateId) : null;
  const widgets: WidgetSpec[] = tpl && "layouts" in tpl && tpl.layouts
    ? ((tpl.layouts as Partial<Record<PageId, { widgets?: WidgetSpec[] }>>)[pageKey as PageId]?.widgets ?? [])
    : [];

  const ordered: MobileSectionId[] = [];
  const push = (id: MobileSectionId) => {
    if (!ordered.includes(id)) ordered.push(id);
  };

  for (const item of sortGrid(grid)) {
    if (/^w\d+$/.test(item.id)) {
      const idx = Number(item.id.slice(1));
      const spec = widgets[idx];
      for (const sec of widgetToMobileSections(spec)) push(sec);
    } else if (item.id.startsWith("c:")) {
      if (item.id.includes(":products:")) push("products");
      else if (item.id.includes(":campaigns:")) push("campaigns");
      else if (item.id.includes(":creatives:")) push("creatives");
    }
  }

  for (const sec of DEFAULT_MOBILE_SECTIONS) push(sec);
  return ordered;
}
