"use client";

import { Activity, AlertTriangle, ArrowRight, CheckCircle2, Gauge, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { calculateBudgetPacing } from "./pacing";
import { detectPredictiveAnomalies, type DailyKpiPoint } from "./anomalies";
import { buildMmmReallocationPlan, type MmmChannelInput } from "./mmm-advisor";

type Props = {
  /** Orçamento mensal configurado no dashboard (em reais) ou null. */
  monthlyBudget: number | null;
  /** Total gasto no período atual (em reais). */
  periodSpend: number;
  periodStart: string;
  periodEnd: string;
  today: string;
  /** Série diária para detecção de anomalias preditivas. */
  dailySeries: DailyKpiPoint[];
  /** Canais ativos para o recomendador de MMM acionável. */
  mmmChannels: MmmChannelInput[];
};

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export function IntelligencePanel({
  monthlyBudget,
  periodSpend,
  periodStart,
  periodEnd,
  today,
  dailySeries,
  mmmChannels,
}: Props) {
  const [customBudget, setCustomBudget] = useState<string>(monthlyBudget ? String(Math.round(monthlyBudget)) : "");
  const effectiveBudget = monthlyBudget ?? (Number(customBudget) > 0 ? Number(customBudget) : null);

  const pacing = useMemo(
    () =>
      effectiveBudget
        ? calculateBudgetPacing({
            budget: effectiveBudget,
            spent: periodSpend,
            periodStart,
            periodEnd,
            today,
          })
        : null,
    [effectiveBudget, periodSpend, periodStart, periodEnd, today],
  );

  const anomalies = useMemo(() => detectPredictiveAnomalies(dailySeries), [dailySeries]);
  const mmmPlan = useMemo(() => buildMmmReallocationPlan(mmmChannels), [mmmChannels]);

  return (
    <section aria-label="Inteligência preditiva e verba" className="grid gap-4 lg:grid-cols-3">
      {/* 1. Pacing de Verba (Burn Rate) */}
      <div className="rounded-card border border-line bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-fg">
            <Gauge size={15} className="text-accent" aria-hidden /> Pacing de Verba
          </h3>
          {pacing && (
            <span
              className={`rounded-chip px-2 py-0.5 text-[11px] font-semibold ${
                pacing.status === "overpacing"
                  ? "bg-error-soft text-error-fg"
                  : pacing.status === "underpacing"
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              }`}
            >
              {pacing.label}
            </span>
          )}
        </div>

        {!pacing ? (
          <div className="space-y-2">
            <p className="text-[12.5px] text-fg-2">
              Defina o orçamento previsto do período para acompanhar o burn rate diário e a projeção de fechamento.
            </p>
            <input
              type="number"
              min={1}
              step={100}
              value={customBudget}
              onChange={(e) => setCustomBudget(e.target.value)}
              placeholder="Simular orçamento (R$)"
              className="h-8 w-full rounded-control border border-line bg-field px-2.5 text-[13px] text-fg outline-none focus:border-accent"
            />
          </div>
        ) : (
          <div className="space-y-3 text-[12.5px]">
            <div className="space-y-1.5">
              <div className="flex justify-between text-fg-2">
                <span>Verba gasta ({Math.round(pacing.spentPct * 100)}%)</span>
                <span className="font-semibold text-fg tnum">{brl(pacing.spent)} / {brl(pacing.budget)}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className={`h-full rounded-full ${pacing.status === "overpacing" ? "bg-error" : pacing.status === "underpacing" ? "bg-amber-500" : "bg-accent"}`}
                  style={{ width: `${Math.min(100, Math.round(pacing.spentPct * 100))}%` }}
                />
              </div>
              <div className="flex justify-between text-[11.5px] text-fg-2">
                <span>Período decorrido: {Math.round(pacing.elapsedPct * 100)}%</span>
                <span>{pacing.daysElapsed}/{pacing.daysTotal} dias</span>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2 rounded-control bg-surface p-2.5 tnum">
              <div>
                <dt className="text-[11px] text-fg-2">Burn rate diário</dt>
                <dd className="font-semibold text-fg">{brl(pacing.dailyBurnRate)}/dia</dd>
              </div>
              <div>
                <dt className="text-[11px] text-fg-2">Projeção final</dt>
                <dd className="font-semibold text-fg">{brl(pacing.projectedSpend)}</dd>
              </div>
            </dl>
            <p className="text-[12px] leading-snug text-fg-2">{pacing.summary}</p>
          </div>
        )}
      </div>

      {/* 2. Anomalias Preditivas */}
      <div className="rounded-card border border-line bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-fg">
            <Activity size={15} className="text-accent" aria-hidden /> Anomalias Preditivas
          </h3>
          <span className="text-[11.5px] text-fg-2 tnum">{anomalies.length} detectada(s)</span>
        </div>

        {anomalies.length === 0 ? (
          <div className="flex items-start gap-2 rounded-control bg-surface p-3 text-[12.5px] text-fg-2">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden />
            <p>Nenhuma anomalia estatística relevante (z-score) detectada em CPA, ROAS, CTR, verba ou conversões nos últimos dias.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {anomalies.slice(0, 3).map((a) => (
              <li
                key={`${a.metric}-${a.date}`}
                className={`rounded-control border p-2.5 text-[12px] ${
                  a.severity === "critical"
                    ? "border-error/40 bg-error-soft/60"
                    : a.severity === "warning"
                      ? "border-amber-500/40 bg-amber-500/10"
                      : "border-emerald-500/40 bg-emerald-500/10"
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold text-fg">
                  <span className="inline-flex items-center gap-1">
                    {a.severity === "positive" ? (
                      <TrendingUp size={13} className="text-emerald-600" aria-hidden />
                    ) : a.severity === "critical" ? (
                      <AlertTriangle size={13} className="text-error-fg" aria-hidden />
                    ) : (
                      <TrendingDown size={13} className="text-amber-600" aria-hidden />
                    )}
                    {a.label}
                  </span>
                  <span className="text-[11px] tnum">z = {a.zScore > 0 ? `+${a.zScore}` : a.zScore}</span>
                </div>
                <p className="mt-1 leading-snug text-fg-2">{a.explanation}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 3. MMM Acionável */}
      <div className="rounded-card border border-line bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-fg">
            <Sparkles size={15} className="text-accent" aria-hidden /> MMM Acionável
          </h3>
          <span className="text-[11px] text-fg-2">Próximo mês</span>
        </div>

        {!mmmPlan.ready ? (
          <div className="space-y-2 text-[12.5px] text-fg-2">
            <p>{mmmPlan.reason}</p>
            <ul className="list-disc space-y-1 pl-4 text-[12px]">
              {mmmPlan.missingItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-2.5 text-[12.5px]">
            <p className="font-medium text-fg">Para onde mover verba no próximo mês:</p>
            {mmmPlan.moves.length === 0 ? (
              <p className="rounded-control bg-surface p-2.5 text-fg-2">{mmmPlan.summary}</p>
            ) : (
              <ul className="space-y-2">
                {mmmPlan.moves.map((m) => (
                  <li key={`${m.fromChannelId}-${m.toChannelId}`} className="rounded-control bg-surface p-2.5 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-fg">
                      <span>{m.fromChannelName}</span>
                      <ArrowRight size={13} className="text-accent" aria-hidden />
                      <span>{m.toChannelName}</span>
                      <span className="ml-auto rounded-chip bg-accent-soft px-1.5 py-0.5 text-[11px] text-accent tnum">
                        {brl(m.shiftAmount)} ({Math.round(m.shiftPctOfTotal * 100)}%)
                      </span>
                    </div>
                    <p className="text-[12px] text-fg-2">{m.rationale}</p>
                    {m.estimatedIncrementalRevenue != null && m.estimatedIncrementalRevenue > 0 && (
                      <p className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300 tnum">
                        Impacto incremental estimado: +{brl(m.estimatedIncrementalRevenue)}/mês
                      </p>
                    )}
                    {m.estimatedIncrementalConversions != null && m.estimatedIncrementalConversions > 0 && (
                      <p className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300 tnum">
                        Impacto incremental estimado: +{m.estimatedIncrementalConversions} conversões/mês
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
