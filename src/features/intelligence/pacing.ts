// Pacing de Verba (Burn Rate): ritmo de consumo do orçamento no período.
// Módulo puro: usado no painel de inteligência do dashboard e nos testes unitários.

export type PacingStatus = "on_track" | "underpacing" | "overpacing";

export type BudgetPacingInput = {
  /** Orçamento total planejado para o período (em reais). */
  budget: number;
  /** Valor já gasto no período até hoje (em reais). */
  spent: number;
  /** Data inicial do período (AAAA-MM-DD). */
  periodStart: string;
  /** Data final do período (AAAA-MM-DD). */
  periodEnd: string;
  /** Data de referência (AAAA-MM-DD). */
  today: string;
};

export type BudgetPacingResult = {
  budget: number;
  spent: number;
  daysTotal: number;
  daysElapsed: number;
  daysRemaining: number;
  /** Fração do período decorrido (0..1). */
  elapsedPct: number;
  /** Fração da verba gasta (0..∞). */
  spentPct: number;
  /** Ritmo diário atual (spent / daysElapsed). */
  dailyBurnRate: number;
  /** Ritmo diário ideal para fechar exatamente na meta de verba. */
  idealDailyRate: number;
  /** Ritmo diário recomendado para os dias restantes. */
  recommendedDailyRate: number;
  /** Projeção de fechamento ao final do período mantendo o ritmo atual. */
  projectedSpend: number;
  /** Diferença projetada em relação ao orçamento (positivo = estouro, negativo = sobra). */
  projectedVariance: number;
  /** Diferença projetada em percentual do orçamento. */
  projectedVariancePct: number;
  status: PacingStatus;
  label: "No ritmo" | "Abaixo do ritmo" | "Risco de estouro";
  summary: string;
};

const MS_PER_DAY = 86_400_000;

function parseIsoDay(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export const PACING_LABELS: Record<PacingStatus, BudgetPacingResult["label"]> = {
  on_track: "No ritmo",
  underpacing: "Abaixo do ritmo",
  overpacing: "Risco de estouro",
};

/**
 * Calcula pacing de verba (burn rate), projeção de fechamento e status.
 * Retorna null se o orçamento for <= 0 ou o período for inválido.
 */
export function calculateBudgetPacing(input: BudgetPacingInput): BudgetPacingResult | null {
  if (!Number.isFinite(input.budget) || input.budget <= 0) return null;
  const spent = Math.max(0, Number.isFinite(input.spent) ? input.spent : 0);

  const startMs = parseIsoDay(input.periodStart);
  const endMs = parseIsoDay(input.periodEnd);
  const todayMs = parseIsoDay(input.today);
  if (endMs < startMs) return null;

  const daysTotal = Math.max(1, Math.round((endMs - startMs) / MS_PER_DAY) + 1);
  const rawElapsed = Math.round((todayMs - startMs) / MS_PER_DAY) + 1;
  const daysElapsed = Math.min(daysTotal, Math.max(1, rawElapsed));
  const daysRemaining = Math.max(0, daysTotal - daysElapsed);

  const elapsedPct = daysElapsed / daysTotal;
  const spentPct = spent / input.budget;

  const dailyBurnRate = spent / daysElapsed;
  const idealDailyRate = input.budget / daysTotal;
  const remainingBudget = Math.max(0, input.budget - spent);
  const recommendedDailyRate = daysRemaining > 0 ? remainingBudget / daysRemaining : 0;

  const projectedSpend = dailyBurnRate * daysTotal;
  const projectedVariance = projectedSpend - input.budget;
  const projectedVariancePct = projectedVariance / input.budget;

  let status: PacingStatus = "on_track";
  if (projectedVariancePct >= 0.1 || spentPct > 1) {
    status = "overpacing";
  } else if (projectedVariancePct <= -0.15) {
    status = "underpacing";
  }

  const label = PACING_LABELS[status];
  const pctDiff = Math.abs(Math.round(projectedVariancePct * 100));
  const summary =
    status === "overpacing"
      ? `No ritmo atual (burn rate), a verba fecha ${pctDiff}% acima do orçamento previsto. Considere reduzir o investimento diário.`
      : status === "underpacing"
        ? `O ritmo atual fecha ${pctDiff}% abaixo da verba planejada. Há espaço para acelerar campanhas vencedoras.`
        : "Consumo alinhado ao calendário do período, com projeção dentro da margem planejada.";

  return {
    budget: input.budget,
    spent,
    daysTotal,
    daysElapsed,
    daysRemaining,
    elapsedPct,
    spentPct,
    dailyBurnRate,
    idealDailyRate,
    recommendedDailyRate,
    projectedSpend,
    projectedVariance,
    projectedVariancePct,
    status,
    label,
    summary,
  };
}
