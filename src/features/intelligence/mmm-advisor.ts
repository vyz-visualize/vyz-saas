// MMM Acionável: "Para onde mover verba no próximo mês".
// Deriva recomendações concretas de realocação de verba entre canais a partir
// da eficiência marginal (ROAS / conversões + curva de saturação), indicando
// de forma transparente quando ainda falta histórico para modelagem robusta.

export type MmmChannelInput = {
  channelId: string;
  channelName: string;
  /** Investimento mensal atual no canal (em reais). */
  monthlySpend: number;
  /** Receita atribuída mensal no canal (em reais). */
  monthlyRevenue: number;
  /** Conversões mensais no canal. */
  monthlyConversions: number;
  /** Meses de histórico disponíveis nesse canal. */
  monthsOfHistory: number;
  /** ROI marginal opcional vindo do modelo MMM treinado. */
  marginalRoi?: number | null;
};

export type MmmReallocationMove = {
  fromChannelId: string;
  fromChannelName: string;
  toChannelId: string;
  toChannelName: string;
  /** Percentual da verba total a realocar (0..1). */
  shiftPctOfTotal: number;
  /** Valor em reais a realocar no próximo mês. */
  shiftAmount: number;
  /** Impacto incremental estimado em receita (reais) ou null se foco for conversões. */
  estimatedIncrementalRevenue: number | null;
  /** Impacto incremental estimado em conversões. */
  estimatedIncrementalConversions: number | null;
  rationale: string;
};

export type MmmReallocationPlan =
  | {
      ready: false;
      reason: string;
      missingItems: string[];
    }
  | {
      ready: true;
      confidence: "high" | "medium";
      totalMonthlyBudget: number;
      objective: "revenue" | "conversions";
      moves: MmmReallocationMove[];
      totalIncrementalRevenue: number | null;
      totalIncrementalConversions: number | null;
      summary: string;
    };

/**
 * Gera recomendações concretas de realocação de verba para o próximo mês.
 * - Exige pelo menos 2 canais ativos com investimento > 0.
 * - Limita o deslocamento máximo a 20% da verba do canal doador para manter segurança operacional.
 */
export function buildMmmReallocationPlan(channels: readonly MmmChannelInput[]): MmmReallocationPlan {
  const active = channels.filter((c) => c.monthlySpend > 0);
  const missingItems: string[] = [];

  if (active.length < 2) {
    missingItems.push("Conectar e investir em pelo menos 2 canais ativos (ex.: Meta Ads + Google Ads) para comparar eficiência marginal.");
  }

  const minHistory = active.length > 0 ? Math.min(...active.map((c) => c.monthsOfHistory)) : 0;
  if (minHistory < 2) {
    missingItems.push("Acumular pelo menos 2 meses de histórico por canal (ideal: 6 meses para confiança alta no MMM).");
  }

  const totalRevenue = active.reduce((s, c) => s + Math.max(0, c.monthlyRevenue), 0);
  const totalConversions = active.reduce((s, c) => s + Math.max(0, c.monthlyConversions), 0);
  if (totalRevenue <= 0 && totalConversions <= 0) {
    missingItems.push("Registrar receita ou conversões nos canais ativos para calcular retorno marginal.");
  }

  if (missingItems.length > 0) {
    return {
      ready: false,
      reason: "Ainda faltam dados históricos suficientes para recomendar realocação de verba entre canais com segurança.",
      missingItems,
    };
  }

  const totalMonthlyBudget = active.reduce((s, c) => s + c.monthlySpend, 0);
  const objective: "revenue" | "conversions" = totalRevenue > 0 ? "revenue" : "conversions";
  const confidence: "high" | "medium" = minHistory >= 6 ? "high" : "medium";

  // Eficiência marginal (usa marginalRoi do modelo quando disponível; senão estima com fator de saturação 0.85)
  const scored = active.map((c) => {
    const baseEfficiency =
      objective === "revenue"
        ? c.marginalRoi != null && c.marginalRoi > 0
          ? c.marginalRoi
          : c.monthlyRevenue / c.monthlySpend
        : c.monthlyConversions / c.monthlySpend;
    return { ...c, efficiency: baseEfficiency };
  });

  scored.sort((a, b) => b.efficiency - a.efficiency);
  const best = scored[0];
  const worst = scored[scored.length - 1];

  const moves: MmmReallocationMove[] = [];
  // Só sugere mover verba se o canal líder tiver pelo menos 15% mais eficiência que o último
  if (best.channelId !== worst.channelId && best.efficiency >= worst.efficiency * 1.15) {
    const gapRatio = Math.min(0.2, Math.max(0.08, (best.efficiency - worst.efficiency) / (best.efficiency + worst.efficiency)));
    const shiftAmount = Math.round(worst.monthlySpend * gapRatio);
    const shiftPctOfTotal = shiftAmount / totalMonthlyBudget;

    // Fator conservador de saturação (0.85) ao incrementar o canal receptor
    const gainEfficiency = best.efficiency * 0.85;
    const deltaPerReal = Math.max(0, gainEfficiency - worst.efficiency);

    const estimatedIncrementalRevenue =
      objective === "revenue" ? Math.round(shiftAmount * deltaPerReal) : null;
    const estimatedIncrementalConversions =
      objective === "conversions" ? Math.round(shiftAmount * deltaPerReal * 10) / 10 : null;

    const brlShift = shiftAmount.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
    moves.push({
      fromChannelId: worst.channelId,
      fromChannelName: worst.channelName,
      toChannelId: best.channelId,
      toChannelName: best.channelName,
      shiftPctOfTotal: Math.round(shiftPctOfTotal * 1000) / 1000,
      shiftAmount,
      estimatedIncrementalRevenue,
      estimatedIncrementalConversions,
      rationale: `Mover ${brlShift} (${Math.round(shiftPctOfTotal * 100)}% da verba total) de ${worst.channelName} para ${best.channelName}, que entrega retorno marginal superior.`,
    });
  }

  const totalIncrementalRevenue =
    objective === "revenue" ? moves.reduce((s, m) => s + (m.estimatedIncrementalRevenue ?? 0), 0) : null;
  const totalIncrementalConversions =
    objective === "conversions" ? moves.reduce((s, m) => s + (m.estimatedIncrementalConversions ?? 0), 0) : null;

  const summary =
    moves.length > 0
      ? `Realocar verba para ${best.channelName} pode elevar o retorno mantendo o mesmo orçamento mensal.`
      : "A distribuição atual de verba entre os canais já está equilibrada — sem necessidade de realocação imediata.";

  return {
    ready: true,
    confidence,
    totalMonthlyBudget,
    objective,
    moves,
    totalIncrementalRevenue,
    totalIncrementalConversions,
    summary,
  };
}
