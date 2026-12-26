// Anomalias Preditivas: detector estatístico por z-score sobre baseline móvel
// para os principais KPIs (CPA, ROAS, CTR, Investimento, Conversões).

export type AnomalyMetricId = "cpa" | "roas" | "ctr" | "spend" | "conversions";
export type AnomalySeverity = "critical" | "warning" | "positive";

export type DailyKpiPoint = {
  date: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
};

export type PredictiveAnomaly = {
  metric: AnomalyMetricId;
  label: string;
  date: string;
  currentValue: number;
  baselineMean: number;
  baselineStdDev: number;
  zScore: number;
  changePct: number;
  direction: "up" | "down";
  severity: AnomalySeverity;
  explanation: string;
  action: string;
};

type MetricSpec = {
  id: AnomalyMetricId;
  label: string;
  better: "up" | "down" | "neutral";
  extract: (d: DailyKpiPoint) => number | null;
  format: (v: number) => string;
};

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });

const SPECS: readonly MetricSpec[] = [
  {
    id: "cpa",
    label: "CPA",
    better: "down",
    extract: (d) => (d.conversions > 0 && d.spend > 0 ? d.spend / d.conversions : null),
    format: brl,
  },
  {
    id: "roas",
    label: "ROAS",
    better: "up",
    extract: (d) => (d.spend > 0 && d.revenue > 0 ? d.revenue / d.spend : null),
    format: (v) => `${v.toFixed(2).replace(".", ",")}x`,
  },
  {
    id: "ctr",
    label: "CTR",
    better: "up",
    extract: (d) => (d.impressions >= 200 ? d.clicks / d.impressions : null),
    format: (v) => `${(v * 100).toFixed(2).replace(".", ",")}%`,
  },
  {
    id: "spend",
    label: "Investimento diário",
    better: "neutral",
    extract: (d) => (d.spend > 0 ? d.spend : null),
    format: brl,
  },
  {
    id: "conversions",
    label: "Conversões",
    better: "up",
    extract: (d) => d.conversions,
    format: (v) => Math.round(v).toLocaleString("pt-BR"),
  },
];

function meanAndStdDev(values: readonly number[]): { mean: number; stdDev: number } {
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return { mean, stdDev: Math.sqrt(variance) };
}

export type AnomalyDetectorOptions = {
  /** Quantidade mínima de dias na baseline para avaliar z-score (padrão: 7). */
  minBaselineDays?: number;
  /** Limiar de |z| para alerta (padrão: 1.8). */
  warningZ?: number;
  /** Limiar de |z| para anomalia crítica (padrão: 2.5). */
  criticalZ?: number;
};

/**
 * Detecta anomalias estatísticas comparando o dia mais recente (ou janela final)
 * contra a baseline móvel dos dias anteriores.
 */
export function detectPredictiveAnomalies(
  series: readonly DailyKpiPoint[],
  options: AnomalyDetectorOptions = {},
): PredictiveAnomaly[] {
  const minBaselineDays = options.minBaselineDays ?? 7;
  const warningZ = options.warningZ ?? 1.8;
  const criticalZ = options.criticalZ ?? 2.5;

  if (series.length < minBaselineDays + 1) return [];

  const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const baselineDays = sorted.slice(Math.max(0, sorted.length - 29), sorted.length - 1);

  const anomalies: PredictiveAnomaly[] = [];

  for (const spec of SPECS) {
    const currentValue = spec.extract(latest);
    if (currentValue == null || !Number.isFinite(currentValue)) continue;

    const history = baselineDays
      .map((d) => spec.extract(d))
      .filter((v): v is number => v != null && Number.isFinite(v));

    if (history.length < minBaselineDays) continue;

    const { mean, stdDev } = meanAndStdDev(history);
    if (mean <= 0) continue;

    // Se a série histórica for quase constante (stdDev ~ 0), usa 5% da média como piso de desvio
    const effectiveStd = Math.max(stdDev, mean * 0.05);
    const zScore = (currentValue - mean) / effectiveStd;
    const absZ = Math.abs(zScore);
    if (absZ < warningZ) continue;

    const changePct = (currentValue - mean) / mean;
    const direction: "up" | "down" = zScore >= 0 ? "up" : "down";
    const isGood =
      (spec.better === "up" && direction === "up") ||
      (spec.better === "down" && direction === "down");

    const severity: AnomalySeverity = isGood ? "positive" : absZ >= criticalZ ? "critical" : "warning";
    const pctText = `${Math.abs(Math.round(changePct * 100))}%`;
    const dirVerb = direction === "up" ? "subiu" : "caiu";

    const explanation = `${spec.label} ${dirVerb} ${pctText} em ${latest.date} (${spec.format(currentValue)} vs. média móvel de ${spec.format(mean)}, z=${zScore.toFixed(1)}).`;
    const action = isGood
      ? `Movimento positivo fora do padrão em ${spec.label}: avalie escalar os conjuntos/criativos que puxaram esse ganho.`
      : spec.id === "cpa"
        ? "Revise anúncios em fadiga, termos de pesquisa e página de destino para conter a alta no custo."
        : spec.id === "roas"
          ? "Verifique queda de conversão, oferta ou aumento de CPC nas campanhas de maior gasto."
          : spec.id === "ctr"
            ? "Teste novos ganchos/criativos ou amplie a segmentação para recuperar a taxa de cliques."
            : spec.id === "spend"
              ? "Confira se houve alteração de lance, orçamento diário ou pausas inesperadas na conta."
              : "Audite o pixel/evento de conversão e a entrega dos principais conjuntos de anúncios.";

    anomalies.push({
      metric: spec.id,
      label: spec.label,
      date: latest.date,
      currentValue,
      baselineMean: mean,
      baselineStdDev: stdDev,
      zScore: Math.round(zScore * 100) / 100,
      changePct: Math.round(changePct * 1000) / 1000,
      direction,
      severity,
      explanation,
      action,
    });
  }

  const weight: Record<AnomalySeverity, number> = { critical: 3, warning: 2, positive: 1 };
  return anomalies.sort((a, b) => weight[b.severity] - weight[a.severity] || Math.abs(b.zScore) - Math.abs(a.zScore));
}
