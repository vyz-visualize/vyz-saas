"use client";

// Painéis da primeira aba do Astro. Cada um responde uma pergunta: como foi o período por dia
// (empilhado por plataforma, o anterior tracejado), qual plataforma rende mais, onde o funil
// perde, quais campanhas são fortes, quanto o site confirma e, na tabela, o detalhe da
// campanha escolhida no painel "em foco".

import { curveMonotoneX } from "d3-shape";
import { Activity, ArrowUpRight, Filter, Megaphone, Scale, Swords, Target, Trophy } from "lucide-react";
import { useState } from "react";
import { Area } from "@/components/bklit/charts/area";
import { ComposedChart } from "@/components/bklit/charts/composed-chart";
import { FunnelChart } from "@/components/bklit/charts/funnel-chart";
import { Grid } from "@/components/bklit/charts/grid";
import { Line } from "@/components/bklit/charts/line";
import { ChartTooltip } from "@/components/bklit/charts/tooltip";
import { XAxis } from "@/components/bklit/charts/x-axis";
import { YAxis } from "@/components/bklit/charts/y-axis";
import { FitChart } from "@/components/charts/FitChart";
import { textWidth } from "@/components/charts/labels";
import type { PlatformId } from "@/features/accounts/platforms";
import { platformPart, type Totals } from "@/features/metrics/compute";
import { metric } from "@/features/metrics/definitions";
import type { Campaign, DayRow } from "@/features/metrics/source";
import type { WidgetContext } from "../widgets/Widgets";
import { dayDates, Spark } from "./bklit-blocks";
import { chrono, dayLabel, goalOf, HIDDEN } from "./shared";
import { ASTRO, BRAND, DeltaBadge, Empty, fmt, GRADIENT, InlineLegend, Panel, PanelFootnote, PlatformChip, platformColor, platformLabel, Seg, StrengthBadge, strengthBand, variation, type AstroTheme, type Strength } from "./AstroParts";

type Ctx = WidgetContext;
type T = (typeof ASTRO)[AstroTheme];

/** As plataformas de anúncio do período, da que mais investiu para a que menos. */
export function adPlatforms(ctx: Ctx): PlatformId[] {
  const spend = (id: PlatformId) => ctx.ds.current.reduce((a, d) => a + (d.byPlatform[id]?.spend ?? 0), 0);
  return [...ctx.ds.adPlatforms].filter((id) => spend(id) > 0 || ctx.ds.campaigns.some((c) => c.platform === id)).sort((a, b) => spend(b) - spend(a));
}

const money = (ctx: Ctx, cents: number, kind: "money" | "money2" | "moneyCompact" = "money") => (ctx.hideSpend ? HIDDEN : fmt[kind](cents));

// ---- tendência ------------------------------------------------------------------------

type TrendMetric = "spend" | "conv" | "clicks" | "cost";

export function TrendPanel({ ctx, t }: { ctx: Ctx; t: T }) {
  const g = goalOf(ctx.profile, ctx.cur.leads);
  const resultName = metric(g.conv, ctx.profile).label;
  const costName = metric(g.cost, ctx.profile).label;
  const options: { value: TrendMetric; label: string }[] = [
    ...(ctx.hideSpend ? [] : [{ value: "spend" as const, label: "Investimento" }]),
    { value: "conv", label: resultName },
    { value: "clicks", label: "Cliques" },
    ...(ctx.hideSpend ? [] : [{ value: "cost" as const, label: costName.replace(/^Custo por /, "C/ ") }]),
  ];
  const [chosen, setChosen] = useState<TrendMetric>(options[0].value);
  const m = options.some((o) => o.value === chosen) ? chosen : options[0].value;
  const platforms = adPlatforms(ctx);
  const showPrev = ctx.compare !== false && ctx.ds.previous.length > 0;
  const days = chrono(ctx.ds.current);
  const prevDays = chrono(ctx.ds.previous);

  const pick = (d: DayRow, id: PlatformId | null): number => {
    const p = id ? d.byPlatform[id] : null;
    if (m === "spend") return id ? (p?.spend ?? 0) : d.spend;
    if (m === "clicks") return id ? (p?.clicks ?? 0) : d.clicks;
    if (m === "conv") return id ? (p?.conv ?? 0) : d[g.conv];
    const spend = id ? (p?.spend ?? 0) : d.spend;
    const conv = id ? (p?.conv ?? 0) : d[g.conv];
    return conv > 0 ? spend / conv : NaN;
  };

  // aditivas: empilhadas à mão (a de cima é a soma das de baixo), para caber a linha do anterior
  const stacked = m !== "cost" && platforms.length > 1;
  const points = days.map((d, i) => {
    const row: Record<string, number> = {};
    let acc = 0;
    platforms.forEach((id, k) => {
      const v = pick(d, id);
      row[`v${k}`] = v;
      acc += Number.isFinite(v) ? v : 0;
      row[`s${k}`] = acc;
    });
    row.total = platforms.length ? acc : pick(d, null);
    if (m === "cost") {
      const spend = platforms.reduce((a, id) => a + (d.byPlatform[id]?.spend ?? 0), 0);
      const conv = platforms.reduce((a, id) => a + (d.byPlatform[id]?.conv ?? 0), 0);
      row.total = conv > 0 ? spend / conv : NaN;
    }
    const pd = prevDays[i];
    if (showPrev) row.prev = pd ? pick(pd, null) : NaN;
    return row;
  });
  const dates = dayDates(days.map((d) => d.ago), ctx.today);
  const labels = days.map((d) => dayLabel(d.ago, ctx.today));
  const format = (v: number) => (!Number.isFinite(v) ? "—" : m === "spend" ? money(ctx, v) : m === "cost" ? money(ctx, v, "money2") : fmt.int(v));
  const formatY = (v: number) => (m === "spend" || m === "cost" ? fmt.moneyCompact(v) : fmt.compact(v));
  const name = options.find((o) => o.value === m)?.label ?? "";
  const title = m === "cost" ? `${costName} por dia` : `${m === "spend" ? "Investimento" : m === "clicks" ? "Cliques" : resultName} por dia`;
  const subtitle = m === "cost" ? "Por plataforma · total anterior tracejado" : platforms.length > 1 ? `${platforms.map(platformLabel).join(" e ")} empilhados · total do período anterior tracejado` : "No período · o anterior tracejado";
  const legend = [
    ...(platforms.length ? platforms.map((id, k) => ({ label: platformLabel(id), color: platformColor(t, id, k) })) : [{ label: name, color: t.violet }]),
    ...(showPrev ? [{ label: "Período anterior (total)", color: t.compare, dashed: true }] : []),
  ];
  const total = points.reduce((a, p) => a + (Number.isFinite(p.total) ? p.total : 0), 0);

  return (
    <Panel icon={Activity} title={title} subtitle={subtitle} actions={<Seg label="Métrica do gráfico" value={m} options={options} onChange={setChosen} />}>
      <div className="shrink-0 px-4 pb-1">
        <InlineLegend items={legend} />
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col px-3 pb-3" role="img" aria-label={`${title}: ${m === "cost" ? "" : `${format(total)} no período`}`}>
        {days.length < 2 ? (
          <Empty />
        ) : (
          <FitChart className="flex-1" minHeight={180}>
            {({ width, height }) => {
              const peak = Math.max(1, ...points.flatMap((p) => [p.total, p.prev ?? 0].filter(Number.isFinite)));
              const left = Math.ceil(textWidth(formatY(peak), 12)) + 18;
              const ticks = Math.max(2, Math.min(6, Math.floor((width - left - 14) / 70)));
              const series = platforms.length ? platforms : [];
              return (
                <ComposedChart data={points.map((p, i) => ({ date: dates[i], ...p }))} margin={{ top: 14, right: 14, bottom: 30, left }} aspectRatio="" style={{ width, height, touchAction: "pan-y" }} animationDuration={900}>
                  <Grid horizontal numTicksRows={4} strokeDasharray="3 5" />
                  {m === "cost" ? (
                    series.length ? (
                      series.map((id, k) => <Line key={id} dataKey={`v${k}`} stroke={platformColor(t, id, k)} strokeWidth={2} curve={curveMonotoneX} fadeEdges={false} />)
                    ) : (
                      <Line dataKey="total" stroke={t.violet} strokeWidth={2} curve={curveMonotoneX} fadeEdges={false} />
                    )
                  ) : stacked ? (
                    // do topo para a base: cada área cobre a de baixo e a faixa visível é a parte da plataforma
                    [...series.keys()].reverse().map((k) => <Area key={k} dataKey={`s${k}`} fill={platformColor(t, series[k], k)} fillOpacity={k === 0 ? 0.34 : 0.26} stroke={platformColor(t, series[k], k)} strokeWidth={2} curve={curveMonotoneX} fadeEdges={false} />)
                  ) : (
                    <Area dataKey="total" fill={series.length ? platformColor(t, series[0], 0) : t.violet} fillOpacity={0.3} stroke={series.length ? platformColor(t, series[0], 0) : t.violet} strokeWidth={2} curve={curveMonotoneX} fadeEdges={false} />
                  )}
                  {showPrev && <Line dataKey="prev" stroke={t.compare} strokeWidth={1.6} curve={curveMonotoneX} fadeEdges={false} showHighlight={false} dashFromIndex={0} dashArray="4,4" />}
                  <YAxis formatValue={(v) => (v === 0 ? "" : formatY(v))} numTicks={4} />
                  <XAxis labels={labels} numTicks={ticks} />
                  <ChartTooltip
                    showDatePill={false}
                    rows={(p) => [
                      ...(series.length
                        ? series.map((id, k) => ({ color: platformColor(t, id, k), label: platformLabel(id), value: format(Number(p[`v${k}`])) }))
                        : []),
                      ...(series.length !== 1 ? [{ color: t.fg, label: "Total", value: format(Number(p.total)) }] : []),
                      ...(showPrev ? [{ color: t.compare, label: "Período anterior", value: format(Number(p.prev)) }] : []),
                    ]}
                  />
                </ComposedChart>
              );
            }}
          </FitChart>
        )}
      </div>
    </Panel>
  );
}

// ---- plataforma contra plataforma -----------------------------------------------------

export function DuelPanel({ ctx, t, a, b }: { ctx: Ctx; t: T; a: PlatformId; b: PlatformId }) {
  const g = goalOf(ctx.profile, ctx.cur.leads);
  const A = platformPart(ctx.ds, a, "current");
  const B = platformPart(ctx.ds, b, "current");
  const Ap = platformPart(ctx.ds, a, "previous");
  const Bp = platformPart(ctx.ds, b, "previous");
  const ca = platformColor(t, a, 0);
  const cb = platformColor(t, b, 1);
  const compare = ctx.compare !== false;
  type Row = { label: string; key: keyof Totals; kind: "share" | "rate"; better?: "up" | "down"; format: (v: number) => string; money?: boolean };
  const rows: Row[] = [
    { label: "Investimento", key: "spend", kind: "share", format: (v) => money(ctx, v, "moneyCompact"), money: true },
    { label: metric(g.conv, ctx.profile).label, key: g.conv === "leads" ? "leads" : "conversions", kind: "share", format: fmt.int },
    { label: "Cliques", key: "clicks", kind: "share", format: fmt.compact },
    { label: "Impressões", key: "impressions", kind: "share", format: fmt.compact },
    { label: metric(g.cost, ctx.profile).label, key: g.cost, kind: "rate", better: "down", format: (v) => money(ctx, v, "money2"), money: true },
    { label: "CTR", key: "ctr", kind: "rate", better: "up", format: fmt.pct },
    { label: "CPC", key: "cpc", kind: "rate", better: "down", format: (v) => money(ctx, v, "money2"), money: true },
    g.sales ? { label: "ROAS", key: "roas", kind: "rate", better: "up", format: fmt.multiple, money: true } : { label: "Conversão", key: "convRate", kind: "rate", better: "up", format: fmt.pct },
  ];
  // conta das plataformas: o que cada uma atribui a si (as conversões confirmadas não se dividem por plataforma)
  const val = (tt: Totals, key: keyof Totals) => (key === "conversions" || key === "leads" ? tt.conversions : tt[key]);
  return (
    <Panel icon={Swords} title={`${platformLabel(a)} × ${platformLabel(b)}`} subtitle="Participação no volume e eficiência comparada">
      <div className="flex shrink-0 items-center justify-between px-4 pb-1.5 text-[12px] font-semibold">
        <span className="flex items-center gap-1.5">
          <PlatformChip id={a} color={ca} /> {platformLabel(a)}
        </span>
        <span className="flex items-center gap-1.5">
          {platformLabel(b)} <PlatformChip id={b} color={cb} />
        </span>
      </div>
      <div className="a-scroll flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-2 pb-2">
        {rows.map((r) => {
          const va = val(A, r.key);
          const vb = val(B, r.key);
          const hidden = r.money && ctx.hideSpend;
          const da = compare ? variation(va, val(Ap, r.key)) : null;
          const db = compare ? variation(vb, val(Bp, r.key)) : null;
          const invert = r.better === "down";
          const winner = r.kind === "rate" && va > 0 && vb > 0 && !hidden ? ((r.better === "up" ? va > vb : va < vb) ? "a" : va === vb ? null : "b") : null;
          const share = va + vb > 0 ? va / (va + vb) : 0.5;
          return (
            <div key={r.label} className="grid grid-cols-[1fr_clamp(84px,9vw,140px)_1fr] items-center gap-2 rounded-[12px] px-2 py-1 hover:bg-[var(--a-muted)]">
              <span className={`flex items-center gap-1.5 text-[12.5px] tnum ${r.kind === "rate" && winner !== "a" ? "text-fg/80" : "font-semibold"}`}>
                {hidden ? HIDDEN : r.format(va)}
                <span className="hidden @[1536px]:inline-flex">
                  <DeltaBadge value={da} invert={invert} />
                </span>
              </span>
              <span className="flex flex-col items-center gap-1">
                <span className="text-[10.5px] text-fg-2">{r.label}</span>
                {r.kind === "share" ? (
                  <span className="flex h-1.5 w-full gap-0.5" title={`${platformLabel(a)} ${fmt.pct(share).replace(/,\d+%/, "%")} · ${platformLabel(b)} ${fmt.pct(1 - share).replace(/,\d+%/, "%")}`}>
                    <span className="rounded-full" style={{ width: `${share * 100}%`, background: ca }} />
                    <span className="flex-1 rounded-full" style={{ background: cb }} />
                  </span>
                ) : (
                  <span className="text-[9.5px] font-semibold tracking-wide text-fg-2 uppercase">{winner === "a" ? "◀ melhor" : winner === "b" ? "melhor ▶" : "—"}</span>
                )}
              </span>
              <span className={`flex items-center justify-end gap-1.5 text-[12.5px] tnum ${r.kind === "rate" && winner !== "b" ? "text-fg/80" : "font-semibold"}`}>
                <span className="hidden @[1536px]:inline-flex">
                  <DeltaBadge value={db} invert={invert} />
                </span>
                {hidden ? HIDDEN : r.format(vb)}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

// ---- funil cruzado --------------------------------------------------------------------

export function FunnelPanel({ ctx, t }: { ctx: Ctx; t: T }) {
  const g = goalOf(ctx.profile, ctx.cur.leads);
  const compare = ctx.compare !== false;
  const steps = [
    { label: "Cliques", now: ctx.cur.clicks, before: ctx.prev.clicks },
    ...(ctx.cur.sessions > 0 ? [{ label: "Sessões (site)", now: ctx.cur.sessions, before: ctx.prev.sessions }] : ctx.cur.visits > 0 ? [{ label: "Visitas", now: ctx.cur.visits, before: ctx.prev.visits }] : []),
    { label: metric(g.conv, ctx.profile).label, now: ctx.cur[g.conv], before: ctx.prev[g.conv] },
    ...(ctx.cur.qualified > 0 && !g.sales ? [{ label: "Qualificados", now: ctx.cur.qualified, before: ctx.prev.qualified }] : []),
  ];
  const [hover, setHover] = useState<number | null>(null);
  // o desenho é sempre decrescente (as etapas vêm de fontes diferentes); os números reais ficam embaixo
  const shape: number[] = [];
  steps.forEach((s, i) => shape.push(i ? Math.min(s.now, shape[i - 1]) : s.now));
  const top = Math.max(1, ...shape);
  const data = steps.map((s, i) => ({ label: s.label, value: Math.max(top * 0.04, shape[i]), color: t.seq[Math.min(i, 3)] }));
  return (
    <Panel icon={Filter} title="Funil cruzado" subtitle={`Cliques nas plataformas → ${steps.length > 2 ? `${steps[1].label.toLowerCase()} → ` : ""}${steps.at(-1)?.label.toLowerCase()}`}>
      <div className="relative min-h-0 flex-1 px-3" role="img" aria-label={steps.map((s) => `${s.label}: ${fmt.int(s.now)}`).join("; ")}>
        {ctx.cur.clicks <= 0 ? (
          <Empty />
        ) : (
          <FitChart className="h-full" minHeight={70}>
            {({ width, height }) => (
              <div style={{ width, height }}>
                <FunnelChart data={data} orientation="horizontal" layers={3} gap={3} edges="curved" showValues={false} showPercentage={false} showLabels={false} hoveredIndex={hover} onHoverChange={setHover} style={{ width, height }} />
              </div>
            )}
          </FitChart>
        )}
      </div>
      <div className="grid shrink-0 gap-1 px-3 pt-1 pb-3" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => {
          const prev = i ? steps[i - 1].now : 0;
          const rate = i ? (prev > 0 ? s.now / prev : null) : null;
          return (
            <div key={s.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className={`min-w-0 rounded-[12px] px-2 py-1.5 transition-colors ${hover === i ? "bg-[var(--a-muted)]" : ""}`}>
              <p className="flex items-center gap-1 truncate text-[10px] text-fg-2">
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: data[i].color }} />
                {s.label}
              </p>
              <p className="text-[13px] font-semibold tnum">{fmt.compact(s.now)}</p>
              <p className="truncate text-[10px] text-fg-2 tnum">{i === 0 ? "topo" : rate == null ? "—" : `${rate > 1 ? "> 100%" : (rate < 0.01 ? fmt.pct(rate) : rate.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 }))} da etapa`}</p>
              <DeltaBadge value={compare ? variation(s.now, s.before) : null} />
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

// ---- campanhas mais fortes ------------------------------------------------------------

export function TopCampaignsPanel({ ctx, t, strength, onPick, onAll }: { ctx: Ctx; t: T; strength: Map<string, Strength | null>; onPick: (id: string) => void; onAll?: () => void }) {
  const g = goalOf(ctx.profile, ctx.cur.leads);
  const platforms = adPlatforms(ctx);
  const top = ctx.ds.campaigns
    .filter((c) => c.spend > 0)
    .sort((x, y) => (strength.get(y.id)?.score ?? -1) - (strength.get(x.id)?.score ?? -1))
    .slice(0, 7);
  return (
    <Panel
      icon={Trophy}
      title="Campanhas mais fortes"
      subtitle="Índice de força: eficiência, volume, retorno e tendência"
      actions={
        onAll && (
          <button type="button" onClick={onAll} className="inline-flex items-center gap-0.5 rounded-[12px] px-1.5 py-1 text-[11.5px] font-medium text-[var(--a-pink)] hover:bg-[var(--a-accent)]">
            Ver todas <ArrowUpRight size={13} aria-hidden />
          </button>
        )
      }
    >
      {top.length ? (
        <ol className="a-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
          {top.map((c, i) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c.id)} className="flex w-full items-center gap-2.5 rounded-[12px] px-2 py-1.5 text-left hover:bg-[var(--a-muted)]">
                <span className="w-3 shrink-0 text-[11px] text-fg-2 tnum">{i + 1}</span>
                <PlatformChip id={c.platform} color={platformColor(t, c.platform, platforms.indexOf(c.platform))} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium">{c.name}</span>
                  <span className="block truncate text-[11px] text-fg-2 tnum">
                    {fmt.int(c.conversions)} {metric(g.conv, ctx.profile).label.toLowerCase()} · {g.cost === "cpl" ? "CPL" : "CPA"} {c.conversions > 0 ? money(ctx, c.spend / c.conversions, "money2") : "—"} · {money(ctx, c.spend, "moneyCompact")}
                  </span>
                </span>
                <StrengthBadge s={strength.get(c.id)} showLabel={false} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <Empty>Sem campanhas com investimento no período.</Empty>
      )}
    </Panel>
  );
}

// ---- plataforma × site ----------------------------------------------------------------

export function SitePanel({ ctx, t }: { ctx: Ctx; t: T }) {
  const platforms = adPlatforms(ctx);
  const reported = platforms.map((id) => ({ id, v: ctx.ds.current.reduce((a, d) => a + (d.byPlatform[id]?.conv ?? 0), 0) }));
  const sum = reported.reduce((a, r) => a + r.v, 0);
  const confirmed = ctx.cur.conversions;
  const share = sum > 0 ? confirmed / sum : null;
  const max = Math.max(1, sum, confirmed);
  return (
    <Panel icon={Scale} title="Plataforma × site" subtitle="Conversões reportadas contra as confirmadas no site">
      <div className="shrink-0 px-4 pb-1">
        <InlineLegend items={[{ label: "Reportado pela plataforma", color: t.blue }, { label: "Confirmado no site", color: t.teal }]} />
      </div>
      <div className="a-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-1">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-[12px] bg-[var(--a-muted)] px-2.5 py-1.5">
            <p className="text-[10px] text-fg-2">Reportadas</p>
            <p className="text-[13px] font-semibold tnum">{fmt.int(sum)}</p>
          </div>
          <div className="rounded-[12px] bg-[var(--a-muted)] px-2.5 py-1.5">
            <p className="text-[10px] text-fg-2">Confirmadas no site</p>
            <p className="text-[13px] font-semibold tnum">
              {fmt.int(confirmed)} <span className="text-[10.5px] font-normal text-fg-2">{share == null ? "" : `${Math.round(share * 100)}%`}</span>
            </p>
          </div>
        </div>
        <ul className="flex flex-1 flex-col justify-center gap-2.5">
          {reported.map((r, k) => (
            <li key={r.id} className="space-y-1">
              <p className="flex items-center justify-between text-[11.5px]">
                <span className="flex items-center gap-1.5">
                  <PlatformChip id={r.id} color={platformColor(t, r.id, k)} /> {platformLabel(r.id)}
                </span>
                <span className="font-semibold tnum">{fmt.int(r.v)}</span>
              </p>
              <span className="block h-2 rounded-full" style={{ width: `${Math.max(1.5, (r.v / max) * 100)}%`, background: t.blue }} />
            </li>
          ))}
          <li className="space-y-1">
            <p className="flex items-center justify-between text-[11.5px]">
              <span>Confirmadas no site</span>
              <span className="font-semibold tnum">{fmt.int(confirmed)}</span>
            </p>
            <span className="block h-2 rounded-full" style={{ width: `${Math.max(1.5, (confirmed / max) * 100)}%`, background: t.teal }} />
          </li>
        </ul>
      </div>
      <PanelFootnote>Diferenças são esperadas: as plataformas contam visualização e janelas de 7 dias; o site conta a sessão. Conversas no WhatsApp não geram sessão no site.</PanelFootnote>
    </Panel>
  );
}

// ---- todas as campanhas e o detalhe ---------------------------------------------------

type SortKey = "spend" | "conv" | "cost" | "ctr" | "strength";

export function CampaignsPanel({ ctx, t, strength, selected, onPick }: { ctx: Ctx; t: T; strength: Map<string, Strength | null>; selected: string | null; onPick: (id: string) => void }) {
  const g = goalOf(ctx.profile, ctx.cur.leads);
  const platforms = adPlatforms(ctx);
  const [only, setOnly] = useState<string>("todas");
  const [sort, setSort] = useState<SortKey>("spend");
  const cost = (c: Campaign) => (c.conversions > 0 ? c.spend / c.conversions : Infinity);
  const ctr = (c: Campaign) => (c.impressions > 0 ? c.clicks / c.impressions : 0);
  const list = ctx.ds.campaigns
    .filter((c) => only === "todas" || c.platform === only)
    .sort((a, b) =>
      sort === "spend" ? b.spend - a.spend : sort === "conv" ? b.conversions - a.conversions : sort === "cost" ? cost(a) - cost(b) : sort === "ctr" ? ctr(b) - ctr(a) : (strength.get(b.id)?.score ?? -1) - (strength.get(a.id)?.score ?? -1),
    );
  const head = (key: SortKey, text: string, cls = "") => (
    <th scope="col" className={`px-2 py-2 text-right font-medium ${cls}`} aria-sort={sort === key ? "descending" : undefined}>
      <button type="button" onClick={() => setSort(key)} className={`uppercase ${sort === key ? "text-fg" : "hover:text-fg"}`}>
        {text}
      </button>
    </th>
  );
  return (
    <Panel
      icon={Megaphone}
      title="Todas as campanhas"
      subtitle={`${list.length} ${list.length === 1 ? "campanha" : "campanhas"} · clique para ver o detalhe`}
      actions={platforms.length > 1 && <Seg label="Plataforma" value={only} options={[{ value: "todas", label: "Todas" }, ...platforms.map((id) => ({ value: id as string, label: platformLabel(id) }))]} onChange={setOnly} />}
    >
      {list.length ? (
        <div className="a-scroll @container min-h-0 flex-1 overflow-auto px-2 pb-2">
          <div className="flex items-center justify-end gap-1.5 px-2 pb-1.5 text-[11px] text-fg-2 @[440px]:hidden">
            <label className="flex items-center gap-1.5">
              Ordenar por
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                className="h-7 rounded-full border border-line bg-[var(--a-muted)] px-2 text-[12px] text-fg outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-violet)]"
              >
                <option value="spend">Investimento</option>
                <option value="conv">{metric(g.conv, ctx.profile).label}</option>
                <option value="cost">{g.cost === "cpl" ? "CPL" : "CPA"}</option>
                <option value="ctr">CTR</option>
                <option value="strength">Força</option>
              </select>
            </label>
          </div>
          <ul className="space-y-1 @[440px]:hidden">
            {list.map((c) => {
              const on = c.id === selected;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onPick(c.id)}
                    aria-pressed={on}
                    className={`w-full rounded-[12px] px-2 py-2 text-left ${on ? "bg-[var(--a-accent)]/70" : "hover:bg-[var(--a-muted)]"}`}
                  >
                    <span className="flex items-start gap-2">
                      <PlatformChip id={c.platform} color={platformColor(t, c.platform, platforms.indexOf(c.platform))} />
                      <span className="line-clamp-2 min-w-0 flex-1 text-[12.5px] leading-snug font-medium">{c.name}</span>
                      <StrengthBadge s={strength.get(c.id)} showLabel={false} />
                    </span>
                    <span className="mt-1 grid grid-cols-3 gap-2 pl-7 text-[10.5px] text-fg-2">
                      <span className="min-w-0">
                        Invest.
                        <b className="block truncate text-[12px] font-semibold text-fg tnum">{money(ctx, c.spend, "moneyCompact")}</b>
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate">{metric(g.conv, ctx.profile).label}</span>
                        <b className="block truncate text-[12px] font-semibold text-fg tnum">{fmt.int(c.conversions)}</b>
                      </span>
                      <span className="min-w-0">
                        {g.cost === "cpl" ? "CPL" : "CPA"}
                        <b className="block truncate text-[12px] font-semibold text-fg tnum">{c.conversions > 0 ? money(ctx, c.spend / c.conversions, "money2") : "—"}</b>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <table className="hidden w-full border-separate border-spacing-0 text-[12px] @[440px]:table">
            <thead className="sticky top-0 z-[1] bg-card/95 text-[10.5px] tracking-wide text-fg-2 backdrop-blur">
              <tr>
                <th scope="col" className="px-2 py-2 text-left font-medium uppercase">Campanha</th>
                {head("strength", "Força", "text-left")}
                {head("spend", "Invest.")}
                {head("conv", metric(g.conv, ctx.profile).label)}
                {head("cost", g.cost === "cpl" ? "CPL" : "CPA", "hidden @[560px]:table-cell")}
                {head("ctr", "CTR", "hidden @[720px]:table-cell")}
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const on = c.id === selected;
                return (
                  <tr key={c.id} onClick={() => onPick(c.id)} className={`cursor-pointer ${on ? "bg-[var(--a-accent)]/70" : "hover:bg-[var(--a-muted)]"}`} aria-selected={on}>
                    <td className="max-w-0 rounded-l-[12px] px-2 py-1.5">
                      <button type="button" onClick={() => onPick(c.id)} className="flex w-full min-w-0 items-center gap-2 text-left">
                        <PlatformChip id={c.platform} color={platformColor(t, c.platform, platforms.indexOf(c.platform))} />
                        <span className="truncate font-medium">{c.name}</span>
                      </button>
                    </td>
                    <td className="px-2 py-1.5">
                      <StrengthBadge s={strength.get(c.id)} showLabel={false} />
                    </td>
                    <td className="px-2 py-1.5 text-right tnum">{money(ctx, c.spend, "moneyCompact")}</td>
                    <td className="px-2 py-1.5 text-right tnum">{fmt.int(c.conversions)}</td>
                    <td className="hidden px-2 py-1.5 text-right tnum @[560px]:table-cell">{c.conversions > 0 ? money(ctx, c.spend / c.conversions, "money2") : "—"}</td>
                    <td className="hidden rounded-r-[12px] px-2 py-1.5 text-right tnum @[720px]:table-cell">{c.impressions > 0 ? fmt.pct(ctr(c)) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>Sem campanhas no período.</Empty>
      )}
    </Panel>
  );
}

const PARTS: { key: keyof Strength["parts"]; label: string; weight: number }[] = [
  { key: "efficiency", label: "Eficiência", weight: 34 },
  { key: "volume", label: "Volume", weight: 22 },
  { key: "return", label: "Retorno", weight: 20 },
  { key: "momentum", label: "Momento", weight: 14 },
  { key: "quality", label: "Qualidade", weight: 10 },
];

export function CampaignDetail({ ctx, t, campaign, strength }: { ctx: Ctx; t: T; campaign: Campaign | null; strength: Strength | null | undefined }) {
  const g = goalOf(ctx.profile, ctx.cur.leads);
  const [m, setM] = useState<"spend" | "conv">(ctx.hideSpend ? "conv" : "spend");
  if (!campaign) {
    return (
      <Panel focus icon={Target} title="Detalhe da campanha" subtitle="Selecione uma campanha na tabela">
        <Empty>Escolha uma campanha para ver a força, o dia a dia e a parte dela no investimento.</Empty>
      </Panel>
    );
  }
  const c = campaign;
  const compare = ctx.compare !== false;
  const totalSpend = ctx.ds.campaigns.reduce((a, x) => a + x.spend, 0);
  const share = totalSpend > 0 ? c.spend / totalSpend : 0;
  const cost = c.conversions > 0 ? c.spend / c.conversions : null;
  const prevCost = c.prev && c.prev.conversions > 0 ? c.prev.spend / c.prev.conversions : null;
  const stats = [
    { label: "Investimento", value: money(ctx, c.spend), d: compare ? variation(c.spend, c.prev?.spend) : null, invert: false },
    { label: metric(g.conv, ctx.profile).label, value: fmt.int(c.conversions), d: compare ? variation(c.conversions, c.prev?.conversions) : null, invert: false },
    { label: metric(g.cost, ctx.profile).label, value: cost == null ? "—" : money(ctx, cost, "money2"), d: compare && cost != null ? variation(cost, prevCost) : null, invert: true },
    { label: "CTR", value: c.impressions > 0 ? fmt.pct(c.clicks / c.impressions) : "—", d: null, invert: false },
    ...(g.sales ? [{ label: "ROAS", value: ctx.hideSpend ? HIDDEN : c.spend > 0 ? fmt.multiple(c.revenue / c.spend) : "—", d: compare && c.prev && c.prev.spend > 0 && c.spend > 0 ? variation(c.revenue / c.spend, c.prev.revenue / c.prev.spend) : null, invert: false }] : [{ label: "Cliques", value: fmt.compact(c.clicks), d: null, invert: false }]),
    { label: "Impressões", value: fmt.compact(c.impressions), d: null, invert: false },
  ];
  const series = m === "spend" ? c.daily?.spend : c.daily?.conversions;
  const peak = series?.length ? Math.max(...series) : 0;
  return (
    <Panel focus icon={Target} title={c.name} subtitle={<span className="inline-flex items-center gap-1.5"><PlatformChip id={c.platform} color={platformColor(t, c.platform, 0)} showLabel /></span>} data-detalhe={c.id}>
      <div key={c.id} className="a-enter a-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          <StrengthBadge s={strength} />
          <span className="text-[11px] text-fg-2 tnum">{ctx.hideSpend ? "" : `${Math.round(share * 100)}% do investimento`}</span>
        </div>
        {strength && (
          <ul className="space-y-1.5">
            {PARTS.map((p) => (
              <li key={p.key} className="grid grid-cols-[78px_1fr_28px] items-center gap-2 text-[11px]">
                <span className="text-fg-2">{p.label}</span>
                <span className="h-1.5 rounded-full bg-[var(--a-muted)]">
                  <span className="block h-full rounded-full" style={{ width: `${Math.round(strength.parts[p.key] * 100)}%`, background: GRADIENT }} />
                </span>
                <span className="text-right text-fg-2 tnum">{p.weight}%</span>
              </li>
            ))}
          </ul>
        )}
        <dl className="grid grid-cols-2 gap-2 @[360px]:grid-cols-3">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0 rounded-[12px] bg-[var(--a-muted)] px-2 py-1.5">
              <dt className="truncate text-[10px] text-fg-2">{s.label}</dt>
              <dd className="flex flex-wrap items-center gap-1 text-[13px] font-semibold tnum">
                <span className="truncate">{s.value}</span>
                {s.d != null && <DeltaBadge value={s.d} invert={s.invert} />}
              </dd>
            </div>
          ))}
        </dl>
        {series && series.length > 1 && (
          <div className="flex min-h-[110px] flex-1 flex-col">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10.5px] font-medium tracking-wide text-fg-2 uppercase">Dia a dia</p>
              {!ctx.hideSpend && <Seg label="Métrica do dia a dia" value={m} options={[{ value: "spend", label: "Investimento" }, { value: "conv", label: metric(g.conv, ctx.profile).label }]} onChange={setM} />}
            </div>
            <p className="mt-1 text-[11px] text-fg-2 tnum">Pico: {m === "spend" ? money(ctx, peak) : fmt.int(peak)}</p>
            <Spark values={series} color={m === "spend" ? BRAND.pink : BRAND.violet} className="mt-1 min-h-[70px] flex-1" />
          </div>
        )}
      </div>
    </Panel>
  );
}

export { strengthBand };
