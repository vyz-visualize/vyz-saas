import { fatigueFromCreative } from "./intelligence";
// Ordenação dos criativos por métrica de performance, igual em todos os dashboards e visuais.
// Cada métrica começa na direção natural de quem analisa (Investimento, CTR, ROAS, resultados:
// maior primeiro; CPM, CPC, custo por resultado: menor primeiro) e o botão ao lado inverte.
// Criativo sem o dado (null, ou denominador zero na conta) fica sempre no fim, nas duas direções.

export type CreativeSortId =
  | "spend"
  | "impressions"
  | "reach"
  | "frequency"
  | "cpm"
  | "clicks"
  | "ctr"
  | "cpc"
  | "results"
  | "costPerResult"
  | "convRate"
  | "revenue"
  | "roas"
  | "thruplays"
  | "hookRate"
  | "holdRate"
  | "fatigue"
  | "p25"
  | "p50"
  | "p75"
  | "p100";

export type SortDir = "desc" | "asc";

/** Os números de um criativo já normalizados (taxas em fração; null = sem o dado). */
export type SortMetrics = {
  spend: number | null;
  impressions: number | null;
  reach: number | null;
  frequency: number | null;
  cpm: number | null;
  /** Cliques (no link, quando a plataforma separa). */
  clicks: number | null;
  ctr: number | null;
  cpc: number | null;
  results: number | null;
  /** Nome do resultado do objetivo ("vendas confirmadas", "leads"). */
  resultLabel: string;
  costPerResult: number | null;
  revenue: number | null;
  roas: number | null;
  thruplays: number | null;
  hookRate: number | null;
  holdRate?: number | null;
  fatigue?: number | null;
  p25: number | null;
  p50: number | null;
  p75: number | null;
  p100: number | null;
};

export type SortOption = { id: CreativeSortId; label: string; natural: SortDir };

const num = (v: number | null | undefined): number | null => (v == null || !Number.isFinite(v) ? null : v);
/** Divisão que devolve null quando falta o dado ou o denominador é zero. */
export const ratio = (a: number | null | undefined, b: number | null | undefined, mult = 1): number | null => {
  const x = num(a);
  const y = num(b);
  return x == null || y == null || y <= 0 ? null : (x / y) * mult;
};

/** Singular de cada palavra: "vendas confirmadas" vira "venda confirmada". */
const singular = (label: string) =>
  label
    .toLowerCase()
    .split(" ")
    .map((w) => (w.endsWith("ões") ? `${w.slice(0, -3)}ão` : w.endsWith("s") && w.length > 3 ? w.slice(0, -1) : w))
    .join(" ");
const title = (label: string) => (label ? label.charAt(0).toUpperCase() + label.slice(1) : "Resultados");

/** Direção natural: custo menor é melhor; o resto, maior primeiro. */
const NATURAL: Record<CreativeSortId, SortDir> = {
  spend: "desc",
  impressions: "desc",
  reach: "desc",
  frequency: "desc",
  cpm: "asc",
  clicks: "desc",
  ctr: "desc",
  cpc: "asc",
  results: "desc",
  costPerResult: "asc",
  convRate: "desc",
  revenue: "desc",
  roas: "desc",
  thruplays: "desc",
  hookRate: "desc",
  holdRate: "desc",
  fatigue: "desc",
  p25: "desc",
  p50: "desc",
  p75: "desc",
  p100: "desc",
};
export const naturalDir = (id: CreativeSortId): SortDir => NATURAL[id];

const SPEND_METRICS = new Set<CreativeSortId>(["spend", "cpm", "cpc", "costPerResult", "revenue", "roas"]);
const VIDEO_METRICS = new Set<CreativeSortId>(["thruplays", "hookRate", "holdRate", "p25", "p50", "p75", "p100"]);

const ORDER: CreativeSortId[] = ["spend", "results", "costPerResult", "ctr", "cpc", "cpm", "impressions", "clicks", "reach", "frequency", "convRate", "revenue", "roas", "thruplays", "hookRate", "holdRate", "fatigue", "p25", "p50", "p75", "p100"];

export function metricValue(m: SortMetrics, id: CreativeSortId): number | null {
  switch (id) {
    case "spend":
      return num(m.spend);
    case "impressions":
      return num(m.impressions);
    case "reach":
      return num(m.reach);
    case "frequency":
      return num(m.frequency);
    case "cpm":
      return num(m.cpm) ?? ratio(m.spend, m.impressions, 1000);
    case "clicks":
      return num(m.clicks);
    case "ctr":
      return num(m.ctr) ?? ratio(m.clicks, m.impressions);
    case "cpc":
      return num(m.cpc) ?? ratio(m.spend, m.clicks);
    case "results":
      return num(m.results);
    case "costPerResult":
      return m.results ? (num(m.costPerResult) ?? ratio(m.spend, m.results)) : null;
    case "convRate":
      return ratio(m.results, m.clicks);
    case "revenue":
      return num(m.revenue);
    case "roas":
      return num(m.roas) ?? (m.revenue != null ? ratio(m.revenue, m.spend) : null);
    case "thruplays":
      return num(m.thruplays);
    case "hookRate":
      return num(m.hookRate);
    case "holdRate":
      return num(m.holdRate);
    case "fatigue":
      return num(m.fatigue);
    case "p25":
      return num(m.p25);
    case "p50":
      return num(m.p50);
    case "p75":
      return num(m.p75);
    case "p100":
      return num(m.p100);
  }
}

/**
 * As opções do dropdown: só as métricas que algum criativo tem. Com o investimento oculto
 * (amostra), saem as métricas de dinheiro. Receita e ROAS só quando há receita.
 */
export function sortOptions(list: readonly SortMetrics[], opts: { hideSpend?: boolean } = {}): SortOption[] {
  const label = list.find((m) => m.resultLabel)?.resultLabel ?? "resultados";
  const names: Record<CreativeSortId, string> = {
    spend: "Investimento",
    impressions: "Impressões",
    reach: "Alcance",
    frequency: "Frequência",
    cpm: "CPM",
    clicks: "Cliques",
    ctr: "CTR",
    cpc: "CPC",
    results: title(label),
    costPerResult: `Custo por ${singular(label)}`,
    convRate: "Taxa de conversão",
    revenue: "Receita",
    roas: "ROAS",
    thruplays: "ThruPlays",
    hookRate: "Hook Rate (3 s)",
    holdRate: "Hold Rate",
    fatigue: "Fadiga criativa",
    p25: "Retenção 25%",
    p50: "Retenção 50%",
    p75: "Retenção 75%",
    p100: "Retenção 100%",
  };
  return ORDER.filter((id) => {
    if (opts.hideSpend && SPEND_METRICS.has(id)) return false;
    if (VIDEO_METRICS.has(id) || id === "reach" || id === "revenue" || id === "roas" || id === "convRate" || id === "fatigue") return list.some((m) => metricValue(m, id) != null);
    return list.length > 0 && (list.some((m) => metricValue(m, id) != null) || id === "results");
  }).map((id) => ({ id, label: names[id], natural: NATURAL[id] }));
}

/** Ordena sem mexer na lista original; empate mantém a ordem de antes; sem dado vai para o fim. */
export function sortCreatives<T>(items: readonly T[], read: (item: T) => SortMetrics, id: CreativeSortId, dir: SortDir): T[] {
  return items
    .map((item, i) => ({ item, i, v: metricValue(read(item), id) }))
    .sort((a, b) => {
      if (a.v == null && b.v == null) return a.i - b.i;
      if (a.v == null) return 1;
      if (b.v == null) return -1;
      const d = dir === "desc" ? b.v - a.v : a.v - b.v;
      return d !== 0 ? d : a.i - b.i;
    })
    .map((x) => x.item);
}

// ---- adaptadores: cada formato de criativo vira SortMetrics ------------------------------------

type DatasetCreative = { spend: number; impressions: number; clicks: number; conversions: number; frequency: number; video?: { views: number; p25: number; p50: number; p75: number; p100: number } };

/** Criativo do conjunto do dashboard ("Anúncios do período"). Não traz receita por criativo. */
export function metricsOfDataset(c: DatasetCreative, resultLabel: string): SortMetrics {
  const v = c.video;
  return {
    spend: c.spend,
    impressions: c.impressions,
    reach: null,
    frequency: c.frequency || null,
    cpm: ratio(c.spend, c.impressions, 1000),
    clicks: c.clicks,
    ctr: ratio(c.clicks, c.impressions),
    cpc: ratio(c.spend, c.clicks),
    results: c.conversions,
    resultLabel,
    costPerResult: c.conversions > 0 ? ratio(c.spend, c.conversions) : null,
    revenue: null,
    roas: null,
    thruplays: v ? v.p100 : null,
    hookRate: v ? ratio(v.views, c.impressions) : null,
    holdRate: v ? ratio(v.p100, v.views) : null,
    fatigue: null,
    p25: v ? ratio(v.p25, v.views) : null,
    p50: v ? ratio(v.p50, v.views) : null,
    p75: v ? ratio(v.p75, v.views) : null,
    p100: v ? ratio(v.p100, v.views) : null,
  };
}

type GalleryCreative = {
  spend: number | null;
  value: number;
  conversions: number;
  roas: number | null;
  linkCtr: number | null;
  frequency: number | null;
  result: { label: string; value: number | null };
  costPerResult: number | null;
  hasRevenue: boolean;
  hookRate: number | null;
  holdRate?: number | null;
  fatigue?: { frequencyChange: number; ctrChange: number } | null;
  raw?: { impressions: number; reach: number | null; clicks: number; linkClicks: number | null; cpm: number | null; cpc: number | null; thruplays: number | null; p25: number | null; p50: number | null; p75: number | null; p100: number | null };
};

/** Criativo da galeria (contas ligadas). */
export function metricsOfGallery(c: GalleryCreative): SortMetrics {
  const r = c.raw;
  const clicks = r ? (r.linkClicks ?? r.clicks) : null;
  const results = c.result.value ?? c.conversions;
  return {
    spend: c.spend,
    impressions: r?.impressions ?? null,
    reach: r?.reach ?? null,
    frequency: c.frequency,
    cpm: r?.cpm ?? ratio(c.spend, r?.impressions, 1000),
    clicks,
    ctr: c.linkCtr ?? ratio(clicks, r?.impressions),
    cpc: r?.cpc ?? ratio(c.spend, clicks),
    results,
    resultLabel: c.result.label,
    costPerResult: results ? (c.costPerResult ?? ratio(c.spend, results)) : null,
    revenue: c.hasRevenue ? c.value : null,
    roas: c.hasRevenue ? c.roas : null,
    thruplays: r?.thruplays ?? null,
    hookRate: c.hookRate,
    holdRate: c.holdRate ?? null,
    fatigue: fatigueFromCreative({ fatigue: c.fatigue ?? null, frequency: c.frequency, linkCtr: c.linkCtr, raw: r ? { impressions: r.impressions } as never : undefined }).score,
    p25: r?.p25 ?? null,
    p50: r?.p50 ?? null,
    p75: r?.p75 ?? null,
    p100: r?.p100 ?? null,
  };
}

type CardLike = {
  spend: number | null;
  impressions: number | null;
  reach: number | null;
  frequency: number | null;
  linkClicks: number | null;
  linkCtr: number | null;
  cpc: number | null;
  cpm: number | null;
  thruplays: number | null;
  p25: number | null;
  p50: number | null;
  p75: number | null;
  p100: number | null;
  hookRate: number | null;
  holdRate?: number | null;
  fatigue?: { frequencyChange: number; ctrChange: number } | null;
  result: { label: string; value: number | null };
  costPerResult: number | null;
  revenue: number | null;
  roas: number | null;
};

/** Card de criativo dos visuais (Pulso, Noturno, Areia, Fachada, Lavanda). */
export function metricsOfCard(c: CardLike): SortMetrics {
  return {
    spend: c.spend,
    impressions: c.impressions,
    reach: c.reach,
    frequency: c.frequency,
    cpm: c.cpm ?? ratio(c.spend, c.impressions, 1000),
    clicks: c.linkClicks,
    ctr: c.linkCtr ?? ratio(c.linkClicks, c.impressions),
    cpc: c.cpc ?? ratio(c.spend, c.linkClicks),
    results: c.result.value,
    resultLabel: c.result.label,
    costPerResult: c.result.value ? (c.costPerResult ?? ratio(c.spend, c.result.value)) : null,
    revenue: c.revenue,
    roas: c.roas ?? (c.revenue != null ? ratio(c.revenue, c.spend) : null),
    thruplays: c.thruplays,
    hookRate: c.hookRate,
    holdRate: c.holdRate ?? null,
    fatigue: fatigueFromCreative({ fatigue: c.fatigue ?? null, frequency: c.frequency, linkCtr: c.linkCtr, raw: c.impressions != null ? { impressions: c.impressions } as never : undefined }).score,
    p25: c.p25,
    p50: c.p50,
    p75: c.p75,
    p100: c.p100,
  };
}

/** Linha da lista simples (plano Básico): nome, investimento e resultado. */
export function metricsOfList(c: { spend: number | null; result: { label: string; value: number | null } }): SortMetrics {
  return {
    spend: c.spend,
    impressions: null,
    reach: null,
    frequency: null,
    cpm: null,
    clicks: null,
    ctr: null,
    cpc: null,
    results: c.result.value,
    resultLabel: c.result.label,
    costPerResult: c.result.value ? ratio(c.spend, c.result.value) : null,
    revenue: null,
    roas: null,
    thruplays: null,
    hookRate: null,
    p25: null,
    p50: null,
    p75: null,
    p100: null,
  };
}
