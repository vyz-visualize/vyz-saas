// Extração pura de alcance e frequência deduplicados do período na Meta Ads
// (sem "server-only" para poder ser importada e testada diretamente em unit tests).

import type { AccountPeriodSummary } from "./dataset";

export type MetaPeriodInsight = {
  reach?: string | number | null;
  frequency?: string | number | null;
  impressions?: string | number | null;
};

/**
 * Lê o alcance e a frequência reais do período diretamente da resposta agregada
 * da Meta (sem time_increment=1), nunca somando alcance diário entre dias.
 */
export function parseMetaPeriodInsights(rows: readonly MetaPeriodInsight[] | null | undefined, range: { from: string; to: string }): AccountPeriodSummary | null {
  const row = rows?.[0];
  if (!row) return null;
  const toNum = (v: string | number | null | undefined) => {
    if (v == null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const reach = toNum(row.reach);
  const impressions = toNum(row.impressions);
  const rawFrequency = toNum(row.frequency);
  const frequency = rawFrequency ?? (impressions != null && reach != null && reach > 0 ? Math.round((impressions / reach) * 100) / 100 : null);
  if (reach === null && frequency === null) return null;
  return { from: range.from, to: range.to, reach, frequency, impressions };
}
