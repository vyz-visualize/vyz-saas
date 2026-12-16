"use client";

// Fileira de indicadores do período (Lavanda e Pulso): os números que decidem o mês, cada um com
// a variação contra o período anterior e a minilinha do dia a dia. O conjunto segue o objetivo
// (venda: receita, ROAS e ticket; lead: custo por lead, CTR e taxa de conversão). No link que
// esconde o investimento sai tudo que é dinheiro gasto, e outros números reais entram no lugar.
// Até 720 px os cartões quebram em 2 ou 3 colunas; daí para cima ficam numa linha só.

import type { MetricId } from "@/features/metrics/definitions";
import type { WidgetContext } from "../widgets/Widgets";
import { Spark } from "./bklit-blocks";
import { change, daily, goalOf, label, value } from "./shared";

/** Números de dinheiro gasto: fora do link que esconde o investimento. */
const SPEND = new Set<MetricId>([
  "spend",
  "cpa",
  "cpl",
  "cpc",
  "cpm",
  "roas",
  "cplq",
  "cpv",
]);
const FILL: MetricId[] = ["ctr", "convRate", "clicks", "impressions"];

export function stripKpis(ctx: WidgetContext, max = 6): MetricId[] {
  const g = goalOf(ctx.profile, ctx.cur.leads);
  const base: MetricId[] = g.sales
    ? ["spend", "revenue", g.conv, g.cost, "roas", "ticket"]
    : ["spend", g.conv, g.cost, "ctr", "cpc", "convRate"];
  const ids = base.filter((id) => !(ctx.hideSpend && SPEND.has(id)));
  for (const id of FILL)
    if (ids.length < max && !ids.includes(id)) ids.push(id);
  return ids.slice(0, max);
}

/** Cores do visual: o cartão, a borda, o texto, o destaque (o primeiro cartão) e as variações. */
export type KpiTone = {
  card: string;
  line: string;
  fg: string;
  fg2: string;
  good: string;
  bad: string;
  spark: string;
  radius: number;
  /** O primeiro cartão (o principal), preenchido com a cor do visual. */
  lead: { bg: string; fg: string; fg2: string; spark: string; shadow?: string };
};

export function KpiStrip({ ctx, tone }: { ctx: WidgetContext; tone: KpiTone }) {
  const ids = stripKpis(ctx);
  return (
    // a largura que conta é a do próprio bloco (na grade ou empilhado), não a da página
    <div className="@container h-full min-h-0">
      <div
        data-kpi-strip
        className="grid h-full min-h-0 grid-cols-2 gap-2.5 @[480px]:grid-cols-3 @max-[480px]:[&>:last-child:nth-child(odd)]:col-span-2 @[720px]:auto-cols-fr @[720px]:grid-flow-col @[720px]:grid-cols-none"
      >
        {ids.map((id, i) => {
          const lead = i === 0;
          const d = change(ctx, id);
          const values = daily(ctx, id);
          const fg2 = lead ? tone.lead.fg2 : tone.fg2;
          // no cartão principal (preenchido), a variação fica na cor do texto dele: verde ou vermelho sobre a cor do visual não se lê
          const deltaColor = lead
            ? tone.lead.fg
            : d.good === null
              ? fg2
              : d.good
                ? tone.good
                : tone.bad;
          return (
            <div
              key={id}
              data-kpi={id}
              className="@container relative flex min-w-0 flex-col justify-between overflow-hidden border px-3.5 pt-3 pb-2.5"
              style={{
                borderRadius: tone.radius,
                background: lead ? tone.lead.bg : tone.card,
                borderColor: lead ? "transparent" : tone.line,
                color: lead ? tone.lead.fg : tone.fg,
                boxShadow: lead ? tone.lead.shadow : undefined,
              }}
            >
              <p
                className="truncate text-[11.5px] font-medium"
                style={{ color: fg2 }}
              >
                {label(ctx, id)}
              </p>
              <p className="mt-1 truncate text-[19px] leading-tight font-bold tracking-tight tnum @[170px]:text-[22px]">
                {value(ctx, id)}
              </p>
              <div className="mt-1.5 flex items-end justify-between gap-2">
                <span
                  className="shrink-0 text-[11px] font-semibold tnum"
                  style={{ color: deltaColor }}
                  title="contra o período anterior"
                >
                  {d.text === "—" ? "—" : `${d.up ? "▲" : "▼"} ${d.text}`}
                </span>
                {values.length > 1 && (
                  <div
                    className="-mr-1 -mb-0.5 h-6 w-[46%] max-w-24 @max-[104px]:hidden"
                    aria-hidden
                  >
                    <Spark
                      values={values}
                      color={lead ? tone.lead.spark : tone.spark}
                      className="h-full w-full"
                      endDot={false}
                      strokeWidth={1.6}
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
