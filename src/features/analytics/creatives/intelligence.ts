// Creative Intelligence (estilo Motion): Hook Rate, Hold Rate e Fadiga Criativa.
// Módulo puro: usado na galeria de criativos, no detalhe do anúncio, na ordenação,
// nos cards personalizáveis e no servidor MCP.

import type { CreativeDay, CreativeVM } from "../types";

export type CreativeFatigueStatus = "healthy" | "attention" | "fatigued";

export type CreativeFatigueAssessment = {
  status: CreativeFatigueStatus;
  label: "Saudável" | "Atenção" | "Em fadiga";
  /** 0 = Saudável, 1 = Atenção, 2 = Em fadiga (para ordenação). */
  score: 0 | 1 | 2;
  reason: string;
  ctrChange: number | null;
  frequencyChange: number | null;
  cpaChange: number | null;
};

export const FATIGUE_LABELS: Record<CreativeFatigueStatus, CreativeFatigueAssessment["label"]> = {
  healthy: "Saudável",
  attention: "Atenção",
  fatigued: "Em fadiga",
};

/**
 * Hook Rate = visualizações de 3 s ÷ impressões.
 * Retorna null quando o criativo não é de vídeo ou não há impressões.
 */
export function computeHookRate(
  video3sViews: number | null | undefined,
  impressions: number | null | undefined,
): number | null {
  if (video3sViews == null || impressions == null) return null;
  if (!Number.isFinite(video3sViews) || !Number.isFinite(impressions)) return null;
  if (video3sViews < 0 || impressions <= 0) return null;
  return video3sViews / impressions;
}

/**
 * Hold Rate = ThruPlays ÷ visualizações de 3 s.
 * Retorna null quando indisponível ou sem visualizações de 3 s.
 */
export function computeHoldRate(
  thruplays: number | null | undefined,
  video3sViews: number | null | undefined,
): number | null {
  if (thruplays == null || video3sViews == null) return null;
  if (!Number.isFinite(thruplays) || !Number.isFinite(video3sViews)) return null;
  if (thruplays < 0 || video3sViews <= 0) return null;
  return thruplays / video3sViews;
}

export type FatigueWindow = {
  impressions: number;
  ctr: number | null;
  frequency: number | null;
  cpa?: number | null;
};

export type FatigueInput = {
  /** Janela anterior vs. janela recente (quando há série diária ou comparação). */
  prior?: FatigueWindow | null;
  recent?: FatigueWindow | null;
  /** Variação já calculada (ex.: CreativeVM.fatigue). */
  knownChange?: { frequencyChange: number; ctrChange: number; cpaChange?: number | null } | null;
  /** Fallback de janela única quando não há divisão temporal. */
  single?: {
    impressions?: number | null;
    ctr?: number | null;
    frequency?: number | null;
  } | null;
};

const relChange = (prev: number | null | undefined, cur: number | null | undefined): number | null => {
  if (prev == null || cur == null || !Number.isFinite(prev) || !Number.isFinite(cur) || prev <= 0) return null;
  return (cur - prev) / prev;
};

/**
 * Avalia Fadiga Criativa em 3 níveis: Saudável, Atenção ou Em fadiga.
 * - Com duas janelas (recente vs. anterior): analisa queda de CTR + alta de frequência/CPA.
 * - Sem divisão temporal: usa limiares de frequência e CTR da janela única.
 */
export function evaluateCreativeFatigue(input: FatigueInput): CreativeFatigueAssessment {
  let ctrChange: number | null = input.knownChange?.ctrChange ?? null;
  let frequencyChange: number | null = input.knownChange?.frequencyChange ?? null;
  let cpaChange: number | null = input.knownChange?.cpaChange ?? null;

  const hasTwoWindows =
    input.prior != null &&
    input.recent != null &&
    input.prior.impressions >= 500 &&
    input.recent.impressions >= 500;

  if (hasTwoWindows && input.prior && input.recent) {
    ctrChange = ctrChange ?? relChange(input.prior.ctr, input.recent.ctr);
    frequencyChange = frequencyChange ?? relChange(input.prior.frequency, input.recent.frequency);
    cpaChange = cpaChange ?? relChange(input.prior.cpa, input.recent.cpa);
  }

  // 1) Avaliação por duas janelas (ou variação conhecida)
  if (ctrChange != null || frequencyChange != null || cpaChange != null) {
    const ctrDrop = ctrChange != null ? -ctrChange : 0;
    const freqRise = frequencyChange ?? 0;
    const cpaRise = cpaChange ?? 0;

    if (
      (ctrDrop >= 0.15 && (freqRise >= 0.15 || cpaRise >= 0.2)) ||
      ctrDrop >= 0.3
    ) {
      const reasons: string[] = [];
      if (ctrDrop >= 0.15) reasons.push(`CTR caiu ${Math.round(ctrDrop * 100)}%`);
      if (freqRise >= 0.15) reasons.push(`frequência subiu ${Math.round(freqRise * 100)}%`);
      if (cpaRise >= 0.2) reasons.push(`CPA subiu ${Math.round(cpaRise * 100)}%`);
      return {
        status: "fatigued",
        label: FATIGUE_LABELS.fatigued,
        score: 2,
        reason: `Sinais claros de fadiga na janela recente (${reasons.join(" e ")}). Hora de testar novos criativos.`,
        ctrChange,
        frequencyChange,
        cpaChange,
      };
    }

    if (ctrDrop >= 0.08 || freqRise >= 0.12 || cpaRise >= 0.12) {
      const reasons: string[] = [];
      if (ctrDrop >= 0.08) reasons.push(`CTR recuou ${Math.round(ctrDrop * 100)}%`);
      if (freqRise >= 0.12) reasons.push(`frequência subiu ${Math.round(freqRise * 100)}%`);
      if (cpaRise >= 0.12) reasons.push(`CPA subiu ${Math.round(cpaRise * 100)}%`);
      return {
        status: "attention",
        label: FATIGUE_LABELS.attention,
        score: 1,
        reason: `Sinal inicial de desgaste (${reasons.join(" e ")}). Vale preparar variações.`,
        ctrChange,
        frequencyChange,
        cpaChange,
      };
    }

    return {
      status: "healthy",
      label: FATIGUE_LABELS.healthy,
      score: 0,
      reason: "Entrega estável entre as metades do período, sem queda relevante de CTR.",
      ctrChange,
      frequencyChange,
      cpaChange,
    };
  }

  // 2) Fallback por janela única (frequência + CTR)
  const freq = input.single?.frequency ?? null;
  const ctr = input.single?.ctr ?? null;
  const impressions = input.single?.impressions ?? 0;

  if (freq != null && freq >= 4.5) {
    return {
      status: "fatigued",
      label: FATIGUE_LABELS.fatigued,
      score: 2,
      reason: `Frequência elevada (${freq.toFixed(1)}x), indicando saturação do público.`,
      ctrChange: null,
      frequencyChange: null,
      cpaChange: null,
    };
  }
  if (freq != null && freq >= 3.5 && ctr != null && ctr < 0.008) {
    return {
      status: "fatigued",
      label: FATIGUE_LABELS.fatigued,
      score: 2,
      reason: `Frequência alta (${freq.toFixed(1)}x) combinada com CTR baixo (${(ctr * 100).toFixed(2)}%).`,
      ctrChange: null,
      frequencyChange: null,
      cpaChange: null,
    };
  }
  if ((freq != null && freq >= 2.5) || (impressions >= 2000 && ctr != null && ctr < 0.007)) {
    return {
      status: "attention",
      label: FATIGUE_LABELS.attention,
      score: 1,
      reason:
        freq != null && freq >= 2.5
          ? `Frequência em ${freq.toFixed(1)}x — acompanhe a retenção e o CTR nos próximos dias.`
          : `CTR abaixo de 0,7% com ${impressions.toLocaleString("pt-BR")} impressões — teste novo gancho.`,
      ctrChange: null,
      frequencyChange: null,
      cpaChange: null,
    };
  }

  return {
    status: "healthy",
    label: FATIGUE_LABELS.healthy,
    score: 0,
    reason: "Frequência e engajamento dentro da faixa saudável.",
    ctrChange: null,
    frequencyChange: null,
    cpaChange: null,
  };
}

/** Constrói duas janelas (1ª metade vs. 2ª metade) a partir da série diária do criativo. */
function splitDailyWindows(daily: readonly CreativeDay[] | undefined): { prior: FatigueWindow; recent: FatigueWindow } | null {
  if (!daily || daily.length < 4) return null;
  const mid = Math.floor(daily.length / 2);
  const first = daily.slice(0, mid);
  const second = daily.slice(mid);
  const agg = (rows: readonly CreativeDay[]): FatigueWindow => {
    const impressions = rows.reduce((s, r) => s + r.impressions, 0);
    const clicks = rows.reduce((s, r) => s + r.linkClicks, 0);
    const spend = rows.reduce((s, r) => s + r.spend, 0);
    const results = rows.reduce((s, r) => s + r.result, 0);
    const ctr = impressions > 0 ? clicks / impressions : null;
    const cpa = results > 0 && spend > 0 ? spend / results : null;
    return { impressions, ctr, frequency: null, cpa };
  };
  return { prior: agg(first), recent: agg(second) };
}

/** Avalia a fadiga diretamente a partir de um CreativeVM (galeria do servidor). */
export function fatigueFromCreative(
  c: Pick<CreativeVM, "fatigue" | "frequency" | "linkCtr" | "daily" | "raw">,
): CreativeFatigueAssessment {
  const split = splitDailyWindows(c.daily);
  return evaluateCreativeFatigue({
    knownChange: c.fatigue ?? null,
    prior: split?.prior ?? null,
    recent: split?.recent ?? null,
    single: {
      impressions: c.raw?.impressions ?? null,
      ctr: c.linkCtr,
      frequency: c.frequency,
    },
  });
}
