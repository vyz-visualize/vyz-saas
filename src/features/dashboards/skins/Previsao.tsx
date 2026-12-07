"use client";

// Previsão de KPIs: tendência linear + sazonalidade da semana sobre os dias do
// período, projetada até o fim do mês com faixa de 95%, chance de bater a meta,
// simulador de verba (retorno decrescente) e dias fora do padrão. Dados de exemplo.

import { AlertTriangle, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import type { MetricId } from "@/features/metrics/definitions";
import type { DayRow } from "@/features/metrics/source";
import {
  chrono,
  dayLabel,
  int,
  label,
  money,
  normCdf,
  Panel,
  pct,
  Stat,
  value,
  type SkinProps,
} from "./shared";
import { SkinGrid } from "./SkinGrid";

type Target = "revenue" | "conversions" | "spend";
/** Elasticidade das conversões à verba (retorno decrescente). */
const ELASTICITY = 0.72;

import { monthClose, monthLeft, type Forecast } from "./insights";
import { MonthCloseChart } from "./extras";

export function PrevisaoSkin({ ctx, grid }: SkinProps) {
  const current = ctx.ds.current;
  const days = useMemo(() => chrono(current), [current]);
  const { budget } = ctx.ds;
  // a mesma projeção do Noturno ("Onde o mês fecha"): monthClose, com os dias do mês pela data
  const horizon = Math.max(1, monthLeft(current, budget));
  const [target, setTarget] = useState<Target>(
    ctx.cur.revenue > 0 ? "revenue" : "conversions",
  );
  const [budgetChange, setBudgetChange] = useState(0);
  const pick = (d: DayRow, t: Target) =>
    t === "revenue" ? d.revenue : t === "spend" ? d.spend : d.conversions;
  const mc = useMemo(() => monthClose(current, (d) => pick(d, target), budget, 2), [current, budget, target]);
  const mcConv = useMemo(() => monthClose(current, (d) => d.conversions, budget, 2), [current, budget]);
  const mcSpend = useMemo(() => monthClose(current, (d) => d.spend, budget, 2), [current, budget]);
  const f: Forecast = mc?.forecast ?? { hist: [], fit: [], future: [], lo: [], hi: [], sd: 0, anomalies: [] };
  const fConv = mcConv?.forecast ?? f;

  // mês: o que já foi (os dias do mês) + o previsto; o simulador mexe só no que falta
  const doneConv = mcConv?.done.at(-1) ?? 0;
  const doneSpend = mcSpend?.done.at(-1) ?? 0;
  const futureConv = (mcConv?.total ?? doneConv) - doneConv;
  const futureSpend = (mcSpend?.total ?? doneSpend) - doneSpend;
  const scale = (1 + budgetChange / 100) ** ELASTICITY;
  const projConv = doneConv + futureConv * scale;
  const projSpend = doneSpend + futureSpend * (1 + budgetChange / 100);
  const projCpa = projSpend / Math.max(1, projConv);
  const goalCpa = ctx.ds.goal;
  // chance de o CPA do mês ficar abaixo da meta (variância somada dos dias que faltam)
  const convSd = fConv.sd * Math.sqrt(horizon) * scale;
  const convNeeded = goalCpa > 0 ? projSpend / goalCpa : 0;
  const chance =
    goalCpa > 0
      ? 1 - normCdf((convNeeded - projConv) / Math.max(1e-9, convSd))
      : null;
  const monthBudget = budget.monthly;

  const fmt = (v: number, t: Target = target) =>
    t === "conversions" ? int(v) : money(ctx, v, true);
  const metricId: MetricId = target;

  return (
    <div className="@container space-y-4">
      <SkinGrid
        skin="previsao"
        ctx={ctx}
        grid={grid}
        nodes={{
          "s-stat0": (
            <Stat
              title={`${label(ctx, "conversions")} previstas no mês`}
              v={int(projConv)}
              sub={`${int(doneConv)} até hoje · faltam ${horizon} dias`}
            />
          ),
          "s-stat1": (
            <Stat
              title={`${label(ctx, "cpa")} previsto`}
              v={ctx.hideSpend ? "•••" : money(ctx, projCpa)}
              sub={
                goalCpa > 0
                  ? `meta ${money(ctx, goalCpa)}`
                  : "sem meta definida"
              }
              tone={goalCpa > 0 ? (projCpa <= goalCpa ? "good" : "bad") : null}
            />
          ),
          "s-stat2": (
            <Stat
              title="Chance de bater a meta"
              v={
                chance == null
                  ? "sem meta"
                  : pct(Math.min(0.99, Math.max(0.01, chance)), 0)
              }
              sub="pela faixa de variação dos dias"
              tone={chance == null ? null : chance >= 0.6 ? "good" : "bad"}
            />
          ),
          "s-stat3": (
            <Stat
              title="Investimento previsto"
              v={money(ctx, projSpend, true)}
              sub={
                monthBudget > 0
                  ? `${pct(projSpend / monthBudget, 0)} da verba do mês`
                  : "sem verba definida"
              }
              tone={
                monthBudget > 0
                  ? projSpend <= monthBudget * 1.02
                    ? "good"
                    : "bad"
                  : null
              }
            />
          ),
          "s-projecao": (
            <Panel
              fill
              title="Projeção até o fim do mês"
              aside={
                <div className="flex gap-1 rounded-full border border-line p-0.5 text-[11.5px]">
                  {(["revenue", "conversions", "spend"] as Target[])
                    .filter((t) => t !== "revenue" || ctx.cur.revenue > 0)
                    .map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTarget(t)}
                        className={`rounded-full px-2.5 py-1 ${t === target ? "bg-accent text-on-accent" : "text-fg-2"}`}
                      >
                        {label(ctx, t)}
                      </button>
                    ))}
                </div>
              }
            >
              <span hidden data-fecha={mc?.total} data-fecha-alvo={target} />
              {mc ? (
                <>
                  {/* o número primeiro: onde o mês fecha, a faixa e quanto já foi */}
                  <div className="flex shrink-0 flex-wrap items-end gap-x-6 gap-y-2">
                    <div>
                      <p className="text-[11.5px] text-fg-2">Previsto para o fim do mês</p>
                      <p className="text-[28px] leading-tight font-bold tnum">{fmt(mc.total)}</p>
                    </div>
                    <div className="pb-1 text-[12px] text-fg-2">
                      <p className="tnum">
                        até hoje <b className="text-fg">{fmt(mc.done.at(-1) ?? 0)}</b> · faltam {mc.left} {mc.left === 1 ? "dia" : "dias"}
                      </p>
                      <p className="tnum">
                        deve ficar entre <b className="text-fg">{fmt(mc.totalLo)}</b> e <b className="text-fg">{fmt(mc.totalHi)}</b>
                      </p>
                    </div>
                  </div>
                  <MonthCloseChart
                    m={mc}
                    color="var(--accent)"
                    tone={{ fg: "var(--fg)", fg2: "var(--fg-2)", line: "var(--line)", accent: "var(--accent)", good: "var(--accent)", bad: "var(--error-fg)" }}
                    format={(v) => fmt(v)}
                    label={`${label(ctx, metricId)} no mês: ${fmt(mc.done.at(-1) ?? 0)} até hoje; previsto ${fmt(mc.total)} no fim do mês.`}
                    className="mt-4 min-h-[120px] flex-[1_1_200px] pr-1 pl-0"
                  />
                  <p className="mt-2 shrink-0 text-[11px] text-fg-2">Somado no mês. Linha cheia: o que já aconteceu · tracejada: a previsão · sombra: onde deve ficar (95% de chance)</p>
                </>
              ) : (
                <p className="m-auto text-center text-[12.5px] text-fg-2">Ainda poucos dias com dados para prever o mês (precisa de pelo menos 2).</p>
              )}
            </Panel>
          ),
          "s-simulador": (
            <Panel
              title="Simulador de verba"
              aside={<TrendingUp size={15} className="text-accent" />}
            >
              <label
                className="block text-[12px] text-fg-2"
                htmlFor="sim-budget"
              >
                Mudar a verba dos dias que faltam em{" "}
                <b className="text-fg tnum">
                  {budgetChange > 0 ? "+" : ""}
                  {budgetChange}%
                </b>
              </label>
              <input
                id="sim-budget"
                type="range"
                min={-50}
                max={100}
                step={5}
                value={budgetChange}
                onChange={(e) => setBudgetChange(Number(e.target.value))}
                className="mt-2 w-full accent-[var(--accent)]"
              />
              <dl className="mt-3 grid grid-cols-3 gap-3 text-[12px]">
                <div>
                  <dt className="text-fg-2">{label(ctx, "conversions")}</dt>
                  <dd className="text-[18px] font-bold tnum">
                    {int(projConv)}
                  </dd>
                </div>
                <div>
                  <dt className="text-fg-2">{label(ctx, "cpa")}</dt>
                  <dd className="text-[18px] font-bold tnum">
                    {ctx.hideSpend ? "•••" : money(ctx, projCpa)}
                  </dd>
                </div>
                <div>
                  <dt className="text-fg-2">Custo da próxima</dt>
                  <dd className="text-[18px] font-bold tnum">
                    {ctx.hideSpend
                      ? "•••"
                      : money(
                          ctx,
                          (futureSpend * (1 + budgetChange / 100)) /
                            (ELASTICITY *
                              Math.max(1, futureConv * scale)),
                        )}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-[11px] text-fg-2">
                Estimativa com elasticidade padrão (
                {String(ELASTICITY).replace(".", ",")}), não calculada para
                este cliente: cada real a mais rende menos que o anterior.
              </p>
            </Panel>
          ),
          "s-anomalias": (
            <Panel
              title="Dias fora do padrão"
              aside={<AlertTriangle size={15} className="text-error-fg" />}
            >
              {f.anomalies.length === 0 ? (
                <p className="text-[12px] text-fg-2">
                  Nenhum dia saiu da faixa esperada em{" "}
                  {label(ctx, metricId).toLowerCase()}.
                </p>
              ) : (
                <ul className="space-y-2">
                  {f.anomalies.slice(-5).map((i) => {
                    const diff = f.hist[i] - f.fit[i];
                    return (
                      <li
                        key={i}
                        className="flex items-center justify-between gap-2 text-[12px]"
                      >
                        <span>{dayLabel(days[i].ago, ctx.today)}</span>
                        <span className="text-fg-2 tnum">
                          esperado {fmt(f.fit[i])}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] tnum ${diff > 0 ? "bg-accent-soft" : "bg-error-soft text-error-fg"}`}
                        >
                          {diff > 0 ? "acima" : "abaixo"}{" "}
                          {pct(Math.abs(diff) / Math.max(1e-9, f.fit[i]), 0)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-3 text-[11px] text-fg-2">
                Mais de 2 desvios do esperado para o dia da semana. Vale olhar o
                que mudou nesses dias.
              </p>
              <p className="mt-3 text-[12px]">
                Período: <b className="tnum">{value(ctx, metricId)}</b> em{" "}
                {label(ctx, metricId).toLowerCase()}.
              </p>
            </Panel>
          ),
        }}
      />
    </div>
  );
}
