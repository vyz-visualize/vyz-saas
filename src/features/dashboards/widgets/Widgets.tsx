// Widgets do dashboard. Os mesmos componentes servem o gerador da LP, o passo 2
// de "Como funciona", as miniaturas, o painel e o link público: só muda o Dataset.

import { GOOD_PILL, GOOD_TEXT } from "@/features/metrics/tone";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { TrendSpark } from "@/components/charts/TrendSpark";
import { CreativesWidget } from "./CreativesWidget";
import { BreakdownWidget, SearchTermsWidget, VideoWidget } from "./Detail";
import { RankWidget } from "./Rank";
import { RankingWidget } from "./Ranking";
import { TrendWidget } from "./Trend";
import type { ChartKind } from "../layout/chart-kind";
import { maturingTail } from "../skins/insights";
import {
  BUDGET_INVITE,
  breakEvenOf,
  GOAL_INVITE,
  hasBudget,
  hasGoal,
  hasMargin,
  MARGIN_INVITE,
  monthInView,
  MONTH_OUT_OF_VIEW,
} from "@/features/metrics/targets";
import type { CSSProperties, ReactNode } from "react";
import { TargetInvite, type TargetField } from "../TargetInvite";
import { BarList } from "@/components/charts/BarList";
import { StageFunnel } from "@/components/charts/StageFunnel";
import { Funnel } from "@/components/charts/Funnel";
import { LineChart } from "@/components/charts/LineChart";
import { Scatter } from "@/components/charts/Scatter";
import { Odometer, zeroed } from "@/components/ui/Odometer";
import { PLATFORMS, type PlatformId } from "@/features/accounts/platforms";
import {
  byPlatform,
  currentTotals,
  delta,
  gappedSeries,
  maturedAverage,
  previousTotals,
  series,
  type Totals,
  valuedDays,
} from "@/features/metrics/compute";
import {
  formatMetric,
  formatValue,
  isGood,
  metric,
  ratio,
  type MetricDef,
  type MetricId,
  type Profile,
  VOCAB,
} from "@/features/metrics/definitions";
import { rankMetric } from "@/features/metrics/rank";
import type { Dataset } from "@/features/metrics/source";
import type { KpiSpec, WidgetSpec } from "@/features/templates/types";
import { brl, brlCompact, decimal, int, pct } from "@/lib/format";
import { formatValue as formatLive } from "@/features/analytics/format";
import type { SampleExtraMetric } from "@/features/analytics/types";
import {
  filterAria,
  filterTone,
  NotFilteredBadge,
  useDashFilters,
  type FilterApi,
} from "@/features/analytics/filter-context";
import {
  activeDims,
  notFilteredText,
  rangeLabel,
  type DashFilters,
  type FilterDim,
} from "@/features/analytics/filters";
import { sampleRowDate } from "@/features/metrics/filter-dataset";
import { HideMetricButton } from "../MetricActions";
import {
  RemoveColumnButton,
  RemoveMetricButton,
  useMetricEditor,
} from "../metric-edit-context";
import { isSampleSpendDerived } from "../metric-prefs";
import { goalStatus, periodLabel, type MetricGoal } from "../goals";

export type WidgetContext = {
  ds: Dataset;
  profile: Profile;
  cur: Totals;
  prev: Totals;
  /** Esconde valores de investimento (links compartilhados). */
  hideSpend?: boolean;
  /** Números zerados antes de rolar (montagem). */
  zero?: boolean;
  /** Marca a linha da meta para a intro da LP. */
  markGoal?: boolean;
  /** Texto no nome de cada card (" · Meta" na aba Criativos dos modelos com outras plataformas). */
  labelSuffix?: string;
  /** Comparação com o período anterior (variações nos KPIs). */
  compare?: boolean;
  /** Linha tracejada do período anterior nos gráficos de linha. */
  showPrevious?: boolean;
  /** Colunas visíveis das tabelas ("Personalizar"). Sem valor, todas. */
  visibleColumns?: ReadonlySet<string>;
  /** Com filtro: os números sem filtro, para o que o filtro não alcança. */
  base?: WidgetContext;
  /** Com filtro: o gráfico por dia mostra o período inteiro e destaca o trecho. */
  chart?: Pick<Dataset, "current" | "previous">;
  /** Com filtro: cartões e barras por plataforma, sem o próprio filtro. */
  platformsDs?: Dataset;
  /** Dia de hoje (YYYY-MM-DD): dá a data de cada ponto do gráfico. */
  today?: string;
  /** Metas por métrica do dashboard: o card mostra se está no alvo. */
  goals?: readonly MetricGoal[];
  /** Sem os convites de configuração ("Defina o alvo", "defina a margem"…): apresentação, link compartilhado e quem só vê. */
  quiet?: boolean;
  /** Dashboard que quem está vendo pode editar (fora da apresentação): os convites viram link para a aba Metas do editor. */
  editId?: string;
};

export function makeContext(
  ds: Dataset,
  opts: Partial<WidgetContext> = {},
): WidgetContext {
  return {
    ds,
    profile: ds.spec.profile,
    cur: currentTotals(ds),
    prev: previousTotals(ds),
    compare: true,
    ...opts,
  };
}

const HIDDEN = "•••";
const short = (id: PlatformId) => PLATFORMS[id].short;

export function Card({
  title,
  children,
  delay = 440,
  className = "",
  aside,
  note,
  fill = false,
}: {
  title?: string;
  children: ReactNode;
  delay?: number;
  className?: string;
  aside?: ReactNode;
  /** Selo "não filtrado por". */ note?: string | null;
  /** O conteúdo (gráfico) ocupa a altura que o bloco tiver na grade. */ fill?: boolean;
}) {
  return (
    <section
      className={`m-in min-w-0 rounded-[14px] border border-line/80 bg-[linear-gradient(170deg,color-mix(in_srgb,var(--fg)_3%,var(--card)),var(--card)_45%)] p-3.5 ${fill ? "flex flex-col" : ""} ${className}`}
      style={{ "--d": `${delay}ms` } as CSSProperties}
    >
      {(title || aside) && (
        <header className="mb-2.5 flex items-baseline justify-between gap-2">
          {title && (
            <h3 className="text-[12.5px] leading-snug font-semibold text-fg">
              {title}
            </h3>
          )}
          {aside}
        </header>
      )}
      {note && (
        <p className="mb-2">
          <NotFilteredBadge text={note} />
        </p>
      )}
      {fill ? (
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      ) : (
        children
      )}
    </section>
  );
}

function Delta({
  cur,
  prev,
  id,
  profile,
  suffix = "",
}: {
  cur: number;
  prev: number;
  id: MetricId;
  profile: Profile;
  suffix?: string;
}) {
  if (!prev) return <span className="font-semibold text-fg-2">—{suffix}</span>;
  const d = delta(cur, prev);
  const good = isGood(d, metric(id, profile).better);
  const color =
    good === null ? "text-fg-2" : good ? GOOD_TEXT : "text-error-fg";
  return (
    <span className={`font-semibold ${color}`}>
      {d >= 0 ? "▲" : "▼"} {pct(Math.abs(d))}
      {suffix}
    </span>
  );
}

/** Convite no lugar de um número que depende de algo ainda não definido no dashboard: abre o campo certo do editor. */
function Invite({ text, field, ctx }: { text: string; field: TargetField; ctx: WidgetContext }) {
  return (
    <TargetInvite editId={ctx.editId} field={field}>
      {text}
    </TargetInvite>
  );
}

// ---- KPI ------------------------------------------------------------------

export function Kpi({
  spec,
  ctx,
  delay,
  size = "md",
  onHide,
  onRemove,
}: {
  spec: KpiSpec;
  ctx: WidgetContext;
  delay: number;
  size?: "md" | "lg";
  /** Atalho de ocultar (só para quem pode editar). */ onHide?: () => void;
  /** Modo personalizar: o ✕. */ onRemove?: () => void;
}) {
  const lg = size === "lg";
  const { cur, prev, ds, profile } = ctx;
  const def = metric(spec.metric, profile);
  const label = `${def.label}${ctx.labelSuffix ?? ""}`;
  const hidden = ctx.hideSpend && spec.metric === "spend";
  const raw = formatMetric(spec.metric, cur[spec.metric], def.format);
  const value = hidden ? HIDDEN : ctx.zero ? zeroed(raw) : raw;
  const strong = spec.highlight;
  const filters = useDashFilters();
  const filtered = !!ctx.base;
  const goal = ctx.goals?.find((g) => g.metric === spec.metric);
  const v = cur[spec.metric];

  // variação contra o período anterior: selo no canto (em todos os cards, com a comparação ligada)
  const d = delta(v, prev[spec.metric]);
  const good = isGood(d, def.better);
  const showDelta =
    ctx.compare && Number.isFinite(d) && prev[spec.metric] > 0 && !hidden;
  const pill = showDelta ? (
    <span
      title={
        filters?.compared
          ? `vs ${rangeLabel(filters.compared)}`
          : "vs período anterior"
      }
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-[2px] text-[10.5px] leading-none font-semibold tnum ${
        strong
          ? "bg-on-accent/15 text-on-accent"
          : good === null
            ? "bg-surface-2 text-fg-2"
            : good
              ? GOOD_PILL
              : "bg-error-fg/12 text-error-fg"
      }`}
    >
      {d >= 0 ? (
        <ArrowUpRight size={11} aria-hidden />
      ) : (
        <ArrowDownRight size={11} aria-hidden />
      )}
      {pct(Math.abs(d))}
    </span>
  ) : null;

  // o pé do card: barra de progresso quando há alvo (verba, custo, equilíbrio), senão a tendência do período
  let foot: ReactNode = null;
  switch (spec.sub) {
    case "budget":
      foot = filtered ? (
        <FootText strong={strong}>no recorte</FootText>
      ) : hasBudget(ds) && !monthInView(ds) ? (
        // a verba é do mês corrente: o período escolhido não chega até ele
        <FootText strong={strong}>verba: mês corrente fora do período</FootText>
      ) : hasBudget(ds) ? (
        <Meter
          strong={strong}
          value={ds.budget.spent / ds.budget.monthly}
          marker={ds.budget.day / ds.budget.daysInMonth}
          tone={
            ds.budget.spent / ds.budget.monthly >
            (ds.budget.day / ds.budget.daysInMonth) * 1.08
              ? "warn"
              : "ok"
          }
          text={
            hidden
              ? `dia ${ds.budget.day} de ${ds.budget.daysInMonth}`
              : `${pct(ds.budget.spent / ds.budget.monthly, 0)} da verba do mês`
          }
          hint="A marca mostra onde o mês deveria estar hoje"
        />
      ) : (
        <FootText strong={strong}>
          {ctx.quiet ? "sem verba definida" : <Invite text={BUDGET_INVITE} field="verba" ctx={ctx} />}
        </FootText>
      );
      break;
    case "goal": {
      if (!hasGoal(ds)) {
        foot = (
          <FootText strong={strong}>
            {ctx.quiet ? "sem alvo definido" : <Invite text={GOAL_INVITE} field="meta" ctx={ctx} />}
          </FootText>
        );
        break;
      }
      // custo: quanto menor, melhor. A barra enche até o alvo; passou dele, fica vermelha
      const ratio = v / ds.goal;
      const gap = Math.abs(1 - ratio);
      foot = (
        <Meter
          strong={strong}
          value={Math.min(1, ratio / 1.5)}
          marker={1 / 1.5}
          tone={ratio <= 1 ? "ok" : "bad"}
          text={`alvo ${brl(ds.goal, { decimals: false })} · ${pct(gap, 0)} ${ratio <= 1 ? "abaixo" : "acima"}`}
          hint="A marca é o alvo de custo"
        />
      );
      break;
    }
    case "breakEven": {
      const be = breakEvenOf(ds);
      const ratio = be > 0 ? v / be : 0;
      foot = (
        <Meter
          strong={strong}
          value={Math.min(1, v / (be * 2))}
          marker={0.5}
          tone={ratio >= 1 ? "ok" : "bad"}
          text={
            <>
              {`equilíbrio ${decimal(be)}${ratio > 0 ? ` · ${decimal(ratio, 1)}× ${ratio >= 1 ? "acima" : "abaixo"}` : ""}`}
              {hasMargin(ds) || ctx.quiet ? null : (
                <>
                  {" · "}
                  <Invite text={MARGIN_INVITE} field="margem" ctx={ctx} />
                </>
              )}
            </>
          }
          hint="A marca é o ROAS de equilíbrio"
        />
      );
      break;
    }
    case "split": {
      const plats = byPlatform(ds);
      const total = plats.reduce((a, p) => a + p.conv, 0) || 1;
      foot =
        plats.length > 1 ? (
          <div className="space-y-1">
            <div
              className="flex h-1.5 gap-[2px] overflow-hidden rounded-full"
              aria-hidden
            >
              {plats.map((p) => (
                <span
                  key={p.id}
                  className="h-full first:rounded-l-full last:rounded-r-full"
                  style={{
                    width: `${(p.conv / total) * 100}%`,
                    background: strong ? "currentColor" : platformColor(p.id),
                    opacity: strong ? 0.6 : 1,
                  }}
                />
              ))}
            </div>
            <FootText strong={strong}>
              {plats.map((p) => `${short(p.id)} ${int(p.conv)}`).join(" · ")}
            </FootText>
          </div>
        ) : (
          <FootText strong={strong}>
            {plats.length
              ? `todas pelo ${PLATFORMS[plats[0].id].name}`
              : "Confirmadas no GA4"}
          </FootText>
        );
      break;
    }
    case "ofLeads": {
      const of = cur.leads || cur.conversions;
      foot = (
        <Meter
          strong={strong}
          value={of ? v / of : 0}
          tone="ok"
          text={`de ${int(of)} leads`}
        />
      );
      break;
    }
    default: {
      const values = ctx.chart?.current ?? ds.current;
      foot = hidden ? (
        <FootText strong={strong}>no período</FootText>
      ) : (
        <TrendSpark
          values={series(valuedDays(values, spec.metric), spec.metric)}
          maturing={
            valuedDays(values, spec.metric)
              .slice(-3)
              .filter((d) => d.maturing).length
          }
          tone={good === false ? "bad" : "good"}
          line
          className={`h-7 ${strong ? "opacity-80" : ""}`}
        />
      );
    }
  }

  return (
    <div
      data-vyz-metric={spec.metric}
      data-edit-metric={spec.metric}
      className={`group/kpi m-in @container relative flex min-w-0 flex-col overflow-hidden rounded-[14px] border transition-[border-color,transform] duration-200 ${lg ? "p-3.5" : "px-3 py-2"} ${
        strong
          ? "border-transparent bg-[linear-gradient(145deg,color-mix(in_srgb,var(--accent)_100%,white_6%),color-mix(in_srgb,var(--accent)_82%,black))] text-on-accent shadow-[0_10px_30px_-14px_var(--accent)]"
          : "border-line/80 bg-[linear-gradient(165deg,color-mix(in_srgb,var(--fg)_4%,var(--card)),var(--card)_55%)] hover:border-fg-2/40"
      }`}
      style={{ "--d": `${delay}ms` } as CSSProperties}
      title={def.help}
    >
      <p
        className={`truncate leading-tight font-medium tracking-[0.06em] uppercase ${lg ? "text-[11px]" : "text-[10px]"} ${strong ? "opacity-85" : "text-fg-2"}`}
      >
        {label}
      </p>
      {/* número e variação numa linha só: no card estreito, a variação sai (o número nunca corta) */}
      <div className="mt-1.5 flex min-w-0 items-center gap-1.5">
        <p
          className={`shrink-0 leading-none font-bold tracking-[-0.02em] whitespace-nowrap tnum ${lg ? "text-[24px] @[760px]:text-[28px]" : value.length > 10 ? "text-[17px]" : "text-[20px]"}`}
        >
          <Odometer value={value} label={hidden ? HIDDEN : raw} />
        </p>
        <span className="hidden min-w-0 overflow-hidden @[150px]:inline-flex">
          {pill}
        </span>
      </div>
      <div className="mt-auto pt-1.5">
        {goal && !hidden ? (
          <GoalLine
            goal={goal}
            value={v}
            profile={profile}
            strong={!!strong}
            lg={lg}
          />
        ) : (
          foot
        )}
      </div>
      {onHide && <HideMetricButton label={label} onClick={onHide} />}
      {onRemove && <RemoveMetricButton label={label} onClick={onRemove} />}
    </div>
  );
}

function FootText({
  children,
  strong,
}: {
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <p
      className={`truncate text-[10.5px] leading-tight ${strong ? "opacity-85 [&_a]:text-inherit [&_span]:text-inherit" : "text-fg-2"}`}
    >
      {children}
    </p>
  );
}

/** Barra de progresso do card: quanto já foi, com a marca do alvo (ou de onde deveria estar). */
function Meter({
  value,
  marker,
  tone,
  text,
  hint,
  strong,
}: {
  value: number;
  marker?: number;
  tone: "ok" | "warn" | "bad";
  text: ReactNode;
  hint?: string;
  strong?: boolean;
}) {
  const fill = strong
    ? "bg-on-accent"
    : tone === "ok"
      ? "bg-accent"
      : tone === "warn"
        ? "bg-warning"
        : "bg-error-fg";
  return (
    <div title={hint}>
      <div
        className={`relative h-1.5 rounded-full ${strong ? "bg-on-accent/20" : "bg-[color-mix(in_srgb,var(--fg)_9%,transparent)]"}`}
        aria-hidden
      >
        <span
          className={`absolute inset-y-0 left-0 rounded-full ${fill} transition-[width] duration-700`}
          style={{ width: `${Math.max(2, Math.min(100, value * 100))}%` }}
        />
        {marker != null && (
          <span
            className={`absolute -top-[3px] -bottom-[3px] w-[2px] -translate-x-1/2 rounded-full ${strong ? "bg-on-accent" : "bg-fg"}`}
            style={{ left: `${Math.min(100, marker * 100)}%` }}
          />
        )}
      </div>
      <p
        className={`mt-1 truncate text-[10.5px] leading-tight ${strong ? "opacity-85 [&_a]:text-inherit" : "text-fg-2"}`}
      >
        {text}
      </p>
    </div>
  );
}

/** Cor de cada plataforma nos gráficos (as mesmas em todo o dashboard). */
export function platformColor(id: PlatformId): string {
  return PLATFORM_COLORS[id] ?? "var(--accent)";
}
const PLATFORM_COLORS: Partial<Record<PlatformId, string>> = {
  meta: "#5B8DEF",
  google: "#E9A23B",
  tiktok: "#E2557F",
  linkedin: "#3E8FC8",
  youtube: "#E5484D",
  mercado: "#E8C93B",
  shopee: "#F26B3A",
  x: "#9AA0A6",
  spotify: "#3DBE6E",
  ga4: "#B07CE0",
};

/** Meta da métrica no card: no alvo ou fora, com a barra do quanto já foi. */
export function GoalLine({
  goal,
  value,
  profile,
  strong = false,
  lg = false,
}: {
  goal: MetricGoal;
  value: number;
  profile: Profile;
  strong?: boolean;
  lg?: boolean;
}) {
  const s = goalStatus(goal, value, profile);
  if (!s) return null;
  const tone = strong ? "" : s.on ? "text-accent" : "text-error-fg";
  return (
    <div
      data-goal={s.on ? "on" : "off"}
      className={`mt-1.5 ${lg ? "text-[11.5px]" : "text-[9.5px]"} leading-tight`}
      title={goal.text ? `Meta: ${goal.text}` : undefined}
    >
      <div
        className={`h-1 overflow-hidden rounded-full ${strong ? "bg-on-accent/25" : "bg-line"}`}
        aria-hidden
      >
        <div
          className={`h-full rounded-full ${strong ? "bg-on-accent" : s.on ? "bg-accent" : "bg-error-fg"}`}
          style={{ width: `${Math.round(s.progress * 100)}%` }}
        />
      </div>
      <p className={`mt-1 font-semibold ${tone}`}>
        {s.text}
        <span className={`font-normal ${strong ? "" : "text-fg-2"}`}>
          {" "}
          · {periodLabel(goal.period)}
        </span>
      </p>
    </div>
  );
}

/** Card de métrica nova nas amostras: o valor vem do servidor, na escala do modelo. */
export function ExtraKpi({
  m,
  ctx,
  delay,
  onHide,
  onRemove,
}: {
  m: SampleExtraMetric;
  ctx: WidgetContext;
  delay: number;
  onHide?: () => void;
  onRemove?: () => void;
}) {
  const d = m.value != null && m.previous ? delta(m.value, m.previous) : null;
  const good =
    d == null || m.better === "neutral"
      ? null
      : m.better === "up"
        ? d >= 0
        : d <= 0;
  const color =
    good === null ? "text-fg-2" : good ? GOOD_TEXT : "text-error-fg";
  return (
    <div
      className="group/kpi m-in relative min-w-0 rounded-[10px] border border-line bg-card p-2.5"
      style={{ "--d": `${delay}ms` } as CSSProperties}
      data-vyz-metric={m.id}
      data-edit-metric={m.id}
    >
      <p className="min-h-[2.3em] text-[9.5px] leading-[1.15] font-medium tracking-[0.08em] text-fg-2 uppercase">
        {m.label}
      </p>
      <p className="mt-1 text-[18px] leading-none font-bold tracking-[-0.02em] tnum">
        {formatLive(m.value, m.format)}
      </p>
      <p className="mt-1.5 text-[10px] leading-tight text-fg-2">
        {ctx.compare && d != null ? (
          <span className={`font-semibold ${color}`}>
            {d >= 0 ? "▲" : "▼"} {pct(Math.abs(d))} vs anterior
          </span>
        ) : (
          "no período"
        )}
      </p>
      {onHide && <HideMetricButton label={m.label} onClick={onHide} />}
      {onRemove && <RemoveMetricButton label={m.label} onClick={onRemove} />}
    </div>
  );
}

// ---- widgets ----------------------------------------------------------------

/** Widgets do modelo sem campanha, anúncio nem dia: ficam no total, com o selo. */
const NO_DIMENSIONS: ReadonlySet<WidgetSpec["type"]> = new Set([
  "funnel",
  "scatter",
  "split",
  "goals",
  "audience",
  "compare",
  "crm",
  "alerts",
  "breakdown",
  "searchTerms",
  "videos",
]);

const isFixed = (spec: WidgetSpec) =>
  NO_DIMENSIONS.has(spec.type) ||
  (spec.type === "table" && spec.source !== "campaigns") ||
  (spec.type === "bars" &&
    spec.source !== "campaigns" &&
    spec.source !== "platforms") ||
  (spec.type === "rank" && spec.entity !== "campaigns");

/** O que o widget não consegue respeitar, entre os filtros ativos. */
function widgetUnfiltered(
  spec: WidgetSpec,
  f: DashFilters,
): ReturnType<typeof activeDims> {
  const on = activeDims(f);
  if (isFixed(spec)) return on;
  // por campanha não há o dia a dia de cada uma: tabela e barras de campanha não recortam o dia da semana (o selo avisa);
  // por plataforma há (as linhas do dia trazem cada plataforma), então elas recortam de verdade
  const byCampaign =
    spec.type === "table" ||
    (spec.type === "bars" && spec.source === "campaigns");
  if (
    spec.type === "table" ||
    spec.type === "bars" ||
    spec.type === "platforms"
  )
    return on.filter((d) => d === "ads" || (d === "weekday" && byCampaign));
  if (spec.type === "rank" && spec.entity === "campaigns")
    return on.filter((d) => d === "weekday");
  if (spec.type === "creatives")
    return on.filter(
      (d) => d === "campaigns" || d === "days" || d === "weekday",
    );
  return [];
}

export function Widget({
  spec,
  ctx: shown,
  delay,
  chart,
}: {
  spec: WidgetSpec;
  ctx: WidgetContext;
  delay: number;
  /** Tipo do gráfico escolhido no editor (blocos de série por dia). */ chart?: ChartKind;
}) {
  const filters = useDashFilters();
  const ctx = isFixed(spec) && shown.base ? shown.base : shown;
  const note = filters
    ? notFilteredText(widgetUnfiltered(spec, filters.filters))
    : null;
  const { ds, cur } = ctx;
  const title = spec.title;

  // investimento oculto: gráfico de custo ou ROAS permitiria recalcular o valor
  if (ctx.hideSpend) {
    if (spec.type === "line" && isSampleSpendDerived(spec.metric)) return null;
    if (spec.type === "bars" && spec.metric !== "conversions") return null;
    if (spec.type === "ranking") return null;
    if (
      spec.type === "rank" &&
      rankMetric(spec.metric, ctx.profile).spendDerived
    )
      return null;
  }

  switch (spec.type) {
    case "line": {
      const d = lineData(spec, ctx);
      return (
        <Card title={title} delay={delay} note={note} fill>
          <LineChart
            height="fill"
            kind={chart}
            {...d}
            {...lineSelection(ctx, filters)}
            previous={
              ctx.showPrevious && prevRows(ctx).length === d.values.length
                ? gappedSeries(prevRows(ctx), spec.metric)
                : undefined
            }
            markGoal={ctx.markGoal}
          />
        </Card>
      );
    }
    case "trend":
      return (
        <Card delay={delay} note={note} fill>
          <TrendWidget
            ctx={ctx}
            metrics={spec.metrics}
            title={title}
            kind={chart}
          />
        </Card>
      );
    case "breakdown":
      return (
        <Card title={title} delay={delay} note={note} fill>
          <BreakdownWidget
            ctx={ctx}
            dimension={spec.dimension}
            platform={spec.platform}
          />
        </Card>
      );
    case "searchTerms":
      return (
        <Card title={title} delay={delay} note={note} fill>
          <SearchTermsWidget ctx={ctx} view={spec.view} />
        </Card>
      );
    case "videos":
      return (
        <Card title={title} delay={delay} note={note} fill>
          <VideoWidget ctx={ctx} platform={spec.platform} />
        </Card>
      );
    case "rank":
      return (
        <Card title={title} delay={delay} note={note} fill>
          <RankWidget ctx={ctx} spec={spec} />
        </Card>
      );
    case "ranking":
      return (
        <Card title={title} delay={delay} note={note} fill>
          <RankingWidget ctx={ctx} by={spec.metric} />
        </Card>
      );
    case "funnel":
      return (
        <Card title={title} delay={delay} note={note} fill>
          <Funnel steps={ds.funnel} title={title ?? "Funil"} fill />
        </Card>
      );
    case "scatter":
      return (
        <Card
          title={title}
          delay={delay}
          note={note}
          aside={
            <span className="text-[11px] text-fg-2">
              1 ponto = 1 empreendimento
            </span>
          }
        >
          <Scatter points={ds.projects} />
        </Card>
      );
    case "bars":
      return (
        <Card
          title={
            spec.reference === "goal" && title && hasGoal(ds)
              ? `${title} ${brl(ds.goal, { decimals: false })}`
              : title
          }
          delay={delay}
          note={note}
          fill
        >
          <BarsWidget spec={spec} ctx={ctx} />
        </Card>
      );
    case "split": {
      const plats = byPlatform(ds);
      const total = plats.reduce((a, p) => a + p.conv, 0);
      const max = Math.max(total, cur.conversions) || 1;
      return (
        <Card title={title} delay={delay} note={note}>
          <div
            className="space-y-2 text-[10.5px]"
            role="img"
            aria-label={`Plataformas atribuem ${int(total)}; confirmadas ${int(cur.conversions)}.`}
          >
            <div aria-hidden>
              <p className="mb-1 flex justify-between text-fg-2">
                <span>Soma do que as plataformas atribuem</span>
                <span className="font-semibold tnum text-fg">{int(total)}</span>
              </p>
              <div
                className="flex h-3 overflow-hidden rounded-[3px]"
                style={{ width: `${(total / max) * 100}%` }}
              >
                {plats.map((p, i) => (
                  <span
                    key={p.id}
                    className="h-full"
                    style={{
                      width: `${(p.conv / (total || 1)) * 100}%`,
                      background: [
                        "var(--seq-b)",
                        "var(--seq-c)",
                        "var(--seq-d)",
                        "var(--muted)",
                      ][i % 4],
                    }}
                  />
                ))}
              </div>
              <p className="mt-1 text-fg-2">
                {plats.map((p) => `${short(p.id)} ${int(p.conv)}`).join(" · ")}
              </p>
            </div>
            <div aria-hidden>
              <p className="mb-1 flex justify-between text-fg-2">
                <span>Confirmadas (sem dupla contagem)</span>
                <span className="font-semibold tnum text-accent">
                  {int(cur.conversions)}
                </span>
              </p>
              <div
                className="h-3 rounded-[3px] bg-accent"
                style={{ width: `${(cur.conversions / max) * 100}%` }}
              />
            </div>
          </div>
        </Card>
      );
    }
    case "platforms":
      return (
        <Card title={title} delay={delay} note={note}>
          <PlatformCards ctx={ctx} />
        </Card>
      );
    case "table":
      return (
        <Card title={title} delay={delay} note={note}>
          <TableWidget source={spec.source} ctx={ctx} />
        </Card>
      );
    case "creatives":
      return (
        // encaixado na tela, o bloco tem altura certa: os anúncios que não cabem viram telas (CreativesWidget)
        <Card title={title} delay={delay} note={note} fill className="fit-fill">
          <CreativesWidget ctx={ctx} />
        </Card>
      );
    case "goals":
      return (
        <Card title={title} delay={delay} note={note}>
          <Goals ctx={ctx} />
        </Card>
      );
    case "audience":
      return (
        <Card title={title} delay={delay} note={note} fill>
          <Audience ctx={ctx} />
        </Card>
      );
    case "compare":
      return (
        <Card title={title} delay={delay} note={note}>
          <Compare ctx={ctx} />
        </Card>
      );
    case "crm":
      return (
        <Card title={title} delay={delay} note={note} fill>
          {/* funil deitado da Bklit UI: etapa, quantidade, valor parado e quanto avança para a próxima */}
          <div data-chart-theme className="flex min-h-[170px] flex-1 flex-col">
            <StageFunnel
              className="flex-1"
              orientation="horizontal"
              color="var(--chart-line-primary)"
              steps={ds.crm.map((s, i) => {
                const pass =
                  i > 0 && ds.crm[i - 1].count > 0
                    ? `${Math.round((s.count / ds.crm[i - 1].count) * 100)}% avançam`
                    : null;
                return {
                  label: s.stage,
                  value: s.count,
                  display: int(s.count),
                  note:
                    [ctx.hideSpend ? null : brlCompact(s.value), pass]
                      .filter(Boolean)
                      .join(" · ") || undefined,
                };
              })}
              summary={`Etapas do CRM: ${ds.crm.map((s) => `${s.stage} ${int(s.count)}`).join(", ")}.`}
            />
          </div>
        </Card>
      );
    case "alerts":
      return (
        <Card title={title} delay={delay} note={note}>
          <ul className="space-y-2">
            {ds.alerts.map((a) => (
              <li
                key={a.title}
                className="flex gap-2.5 rounded-[8px] border border-line bg-bg p-2.5"
              >
                <span
                  className={`mt-1 size-2 shrink-0 rounded-full ${a.level === "erro" ? "bg-error" : a.level === "atencao" ? "bg-warning" : "bg-info"}`}
                  aria-hidden
                />
                <span className="min-w-0">
                  <span className="block text-[11.5px] font-semibold text-fg">
                    {a.title}
                  </span>
                  <span className="block text-[10.5px] text-fg-2">
                    {a.detail}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      );
    case "audio":
      return (
        <Card title={title} delay={delay} note={note}>
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <div
              className="flex h-10 items-center gap-[3px] text-accent"
              aria-hidden
            >
              {Array.from({ length: 24 }, (_, i) => (
                <span
                  key={i}
                  className="w-[3px] rounded-full bg-current"
                  style={{ height: `${20 + ((i * 37) % 70)}%` }}
                />
              ))}
            </div>
            <p className="text-[13px] font-semibold text-fg">Em breve</p>
            <p className="max-w-sm text-[11.5px] text-fg-2">
              Pergunte em voz alta e ouça a leitura dos números do período.
            </p>
          </div>
        </Card>
      );
  }
}

type BarsSpec = Extract<WidgetSpec, { type: "bars" }>;

/** Dados das barras (mesmo cálculo no painel e no "Como funciona" da LP). */
export function barData(spec: BarsSpec, ctx: WidgetContext) {
  const { ds, profile, cur } = ctx;
  let items: { label: string; value: number; display: string }[] = [];
  const fmt = (v: number) =>
    spec.metric === "roas"
      ? decimal(v)
      : spec.metric === "conversions"
        ? int(v)
        : spec.metric === "spend"
          ? ctx.hideSpend
            ? ""
            : brlCompact(v)
          : brl(v);
  if (spec.source === "campaigns") {
    items = ds.campaigns.map((c) => {
      const v =
        spec.metric === "roas"
          ? c.revenue / c.spend
          : spec.metric === "cpa"
            ? c.spend / c.conversions
            : spec.metric === "conversions"
              ? c.conversions
              : c.spend;
      return { id: c.id, label: c.name, value: v, display: fmt(v) };
    });
  } else if (spec.source === "platforms") {
    items = byPlatform(ctx.platformsDs ?? ds).map((p) => {
      const v =
        spec.metric === "cpa"
          ? p.cpa
          : spec.metric === "conversions"
            ? p.conv
            : p.spend;
      return {
        id: p.id,
        label: PLATFORMS[p.id].name,
        value: v,
        display: fmt(v),
      };
    });
  } else {
    items = ds.clients.map((c) => {
      const v =
        spec.metric === "spend"
          ? c.spend
          : spec.metric === "cpa"
            ? c.spend / c.conversions
            : c.conversions;
      return { label: c.name, value: v, display: fmt(v) };
    });
  }
  const reference =
    spec.reference === "breakEven"
      ? {
          value: breakEvenOf(ds),
          label: `equilíbrio ${decimal(breakEvenOf(ds))}`,
        }
      : spec.reference === "goal" && hasGoal(ds)
        ? { value: ds.goal, label: `alvo ${brl(ds.goal, { decimals: false })}` }
        : undefined;
  const better: "up" | "down" = spec.metric === "cpa" ? "down" : "up";
  const def = metric(
    spec.metric === "roas"
      ? "roas"
      : spec.metric === "cpa"
        ? "cpa"
        : spec.metric === "spend"
          ? "spend"
          : "conversions",
    profile,
  );
  const summary = `${def.label} por item: ${items.map((i) => `${i.label} ${i.display}`).join(", ")}.${reference ? ` Referência: ${reference.label}.` : ""} Total do período: ${formatValue(cur[def.id], def.format)}.`;
  return { items, reference, better, summary };
}

const lineRows = (ctx: WidgetContext) => ctx.chart?.current ?? ctx.ds.current;
const prevRows = (ctx: WidgetContext) => ctx.chart?.previous ?? ctx.ds.previous;

/** Arrastar no gráfico filtra o trecho; o trecho filtrado aparece em destaque. */
function lineSelection(ctx: WidgetContext, filters: FilterApi | null) {
  const { today } = ctx;
  if (!filters || !today) return {};
  const dates = lineRows(ctx).map((r) => sampleRowDate(today, r.ago));
  const days = filters.filters.days;
  const from = days ? dates.indexOf(days.from) : -1;
  const to = days ? dates.indexOf(days.to) : -1;
  return {
    selection: from >= 0 && to >= 0 ? { from, to } : null,
    onSelectRange: filters.interactive
      ? (a: number, b: number) =>
          filters.selectDays({ from: dates[a], to: dates[b] })
      : undefined,
  };
}

function BarsWidget({ spec, ctx }: { spec: BarsSpec; ctx: WidgetContext }) {
  const filters = useDashFilters();
  const data = barData(spec, ctx);
  const dim: FilterDim | null =
    spec.source === "campaigns"
      ? "campaigns"
      : spec.source === "platforms" && ctx.ds.spec.sources.length > 1
        ? "platforms"
        : null;
  if (!filters?.interactive || !dim) return <BarList {...data} fill />;
  return (
    <BarList
      {...data}
      fill
      action={{
        label: (it) => filterAria(dim, it.label),
        tone: (it) => filterTone(filters, dim, it.id ?? ""),
        onClick: (it, e) => filters.toggle(dim, it.id ?? "", it.label, e),
      }}
    />
  );
}

/** Dados da linha diária + média móvel (mesmo cálculo no painel e na LP). */
/** Rótulos do eixo Y: curtos, sem centavos. */
function axisFormat(format: MetricDef["format"]): (v: number) => string {
  switch (format) {
    case "brl":
      return (v) => brl(v, { decimals: false });
    case "brlCompact":
      return brlCompact;
    case "int":
      return (v) => int(Math.round(v));
    case "pct":
      return (v) => pct(v, v !== 0 && Math.abs(v) < 0.1 ? 1 : 0);
    case "decimal":
      return (v) => decimal(v, 1);
  }
}

export function lineData(
  spec: Extract<WidgetSpec, { type: "line" }>,
  ctx: WidgetContext,
) {
  const { ds, profile } = ctx;
  const rows = ctx.chart?.current ?? ds.current;
  // razão (custo por lead, CTR...): dia sem denominador fica em branco, não vai a zero
  const values = gappedSeries(rows, spec.metric);
  const avg = maturedAverage(rows, spec.metric);
  const def = metric(spec.metric, profile);
  const goal = spec.goal ? ds.goal : undefined;
  const last = avg.filter(Number.isFinite).at(-1) ?? 0;
  // em maturação só os dias do fim até ontem (contados de hoje): um período no passado não tem nenhum
  const maturingDays = maturingTail(rows, ctx.today);
  const summary = `${def.label} diário dos últimos ${values.length} dias, com média móvel de 7 dias em ${formatValue(last, def.format)}${goal ? `, alvo de ${brl(goal)}` : ""}.${maturingDays ? ` ${maturingDays === 1 ? "O último dia está" : `Os últimos ${maturingDays} dias estão`} em maturação.` : ""}`;
  return {
    values,
    avg,
    goal,
    goalLabel: goal ? brl(goal, { decimals: false }) : undefined,
    maturingDays,
    summary,
    ago: rows.map((r) => r.ago),
    formatY: axisFormat(def.format),
  };
}

function PlatformCards({ ctx }: { ctx: WidgetContext }) {
  const { ds, cur } = ctx;
  const plats = byPlatform(ctx.platformsDs ?? ds);
  const hasGa4 = ds.spec.sources.includes("ga4");
  const filters = useDashFilters();
  const clickable = !!filters?.interactive && plats.length > 1;
  return (
    <div className="grid gap-2 @[460px]:grid-cols-2 @[900px]:grid-cols-3 @[1200px]:grid-cols-4">
      {plats.map((p) => (
        <div
          key={p.id}
          data-filter-tone={filterTone(filters, "platforms", p.id) ?? undefined}
          onClick={
            clickable
              ? (e) =>
                  !(e.target as Element).closest("button") &&
                  filters.toggle("platforms", p.id, PLATFORMS[p.id].name, e)
              : undefined
          }
          className={`rounded-[8px] border bg-bg p-2.5 text-[10.5px] ${clickable ? "cursor-pointer" : ""} ${filterTone(filters, "platforms", p.id) === "selected" ? "border-accent ring-1 ring-accent" : "border-line"} ${filterTone(filters, "platforms", p.id) === "dimmed" ? "opacity-45" : ""}`}
        >
          <p className="mb-1.5 text-[11px] font-semibold">
            {clickable ? (
              <button
                type="button"
                data-filter-item={p.id}
                aria-pressed={
                  filterTone(filters, "platforms", p.id) === "selected"
                }
                aria-label={filterAria("platforms", PLATFORMS[p.id].name)}
                onClick={(e) =>
                  filters.toggle("platforms", p.id, PLATFORMS[p.id].name, e)
                }
                className="cursor-pointer rounded-[4px] text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {PLATFORMS[p.id].name}
              </button>
            ) : (
              PLATFORMS[p.id].name
            )}
          </p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 tnum">
            <dt className="text-fg-2">Investimento</dt>
            <dd className="text-right font-semibold">
              {ctx.hideSpend ? HIDDEN : brlCompact(p.spend)}
            </dd>
            <dt className="text-fg-2">CTR</dt>
            <dd className="text-right font-semibold">{pct(p.ctr, 2)}</dd>
            <dt className="text-fg-2">Atribuídas</dt>
            <dd className="text-right font-semibold">{int(p.conv)}</dd>
            {!ctx.hideSpend && (
              <>
                <dt className="text-fg-2">Custo atribuído</dt>
                <dd className="text-right font-semibold">{brl(p.cpa)}</dd>
              </>
            )}
          </dl>
        </div>
      ))}
      {hasGa4 && (
        <div className="rounded-[8px] border border-line bg-bg p-2.5 text-[10.5px]">
          <p className="mb-1.5 text-[11px] font-semibold">
            GA4 · fonte de verdade
          </p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 tnum">
            <dt className="text-fg-2">Sessões</dt>
            <dd className="text-right font-semibold">{int(cur.sessions)}</dd>
            <dt className="text-fg-2">Conversões</dt>
            <dd className="text-right font-semibold text-accent">
              {int(cur.conversions)}
            </dd>
            <dt className="text-fg-2">Taxa de conversão</dt>
            <dd className="text-right font-semibold">{pct(cur.convRate, 2)}</dd>
          </dl>
        </div>
      )}
    </div>
  );
}

function TableWidget({
  source,
  ctx,
}: {
  source: "campaigns" | "products" | "clients";
  ctx: WidgetContext;
}) {
  const { ds, profile } = ctx;
  const editor = useMetricEditor();
  const filters = useDashFilters();
  const show = (id: string) =>
    (!ctx.hideSpend || !isSampleSpendDerived(id as MetricId)) &&
    (!ctx.visibleColumns || ctx.visibleColumns.has(id));
  const money =
    profile === "ecommerce" ||
    profile === "marketplace" ||
    profile === "executivo" ||
    profile === "infoproduto" ||
    profile === "site";
  // os rótulos variam por nicho: o cabeçalho volta para a métrica por aqui, para o ✕ do modo personalizar
  const columnOf: Record<string, string> = {
    Investimento: "spend",
    "CTR (link)": "ctr",
    ROAS: "roas",
    Receita: "revenue",
    Conversões: "conversions",
    CPA: "cpa",
    [metric("conversions", profile).label]: "conversions",
    [metric("cpa", profile).label]: "cpa",
  };
  let head: string[] = [];
  let rows: ReactNode[][] = [];
  if (source === "campaigns") {
    head = [
      "Campanha",
      "Plataforma",
      show("spend") ? "Investimento" : "",
      show("ctr") ? "CTR (link)" : "",
      show("conversions") ? metric("conversions", profile).label : "",
      show("cpa") ? metric("cpa", profile).label : "",
      money && show("roas") ? "ROAS" : "",
    ].filter(Boolean);
    rows = ds.campaigns.map((c) =>
      [
        c.name,
        PLATFORMS[c.platform]?.short ?? "—",
        show("spend") ? brlCompact(c.spend) : null,
        show("ctr") ? pct(c.clicks / Math.max(1, c.impressions), 2) : null,
        show("conversions") ? int(c.conversions) : null,
        // 0 vendas (ou 0 investimento): "—", pela mesma regra dos cards
        show("cpa")
          ? formatMetric("cpa", ratio(c.spend, c.conversions), "brl")
          : null,
        money && show("roas")
          ? formatMetric("roas", ratio(c.revenue, c.spend), "decimal")
          : null,
      ].filter((v) => v !== null),
    );
  } else if (source === "products") {
    head = [
      "Produto",
      "Vendidos",
      show("revenue") ? "Receita" : "",
      show("roas") ? "ROAS" : "",
    ].filter(Boolean);
    rows = ds.products.map((p) =>
      [
        p.name,
        int(p.sold),
        show("revenue") ? brlCompact(p.revenue) : null,
        show("roas")
          ? formatMetric("roas", ratio(p.revenue, p.spend), "decimal")
          : null,
      ].filter((v) => v !== null),
    );
  } else {
    head = [
      "Cliente",
      show("spend") ? "Investimento" : "",
      show("conversions") ? "Conversões" : "",
      show("cpa") ? "CPA" : "",
      ctx.hideSpend ? "" : "Alvo",
      ctx.hideSpend ? "" : "Status",
    ].filter(Boolean);
    rows = ds.clients.map((c) => {
      const cpa = ratio(c.spend, c.conversions);
      const vsGoal = cpa / c.goal;
      const status = !Number.isFinite(vsGoal)
        ? ["—", "text-fg-2"]
        : vsGoal <= 1
          ? ["Dentro do alvo", "text-accent"]
          : vsGoal <= 1.15
            ? ["Atenção", "text-warning"]
            : ["Fora do alvo", "text-error-fg"];
      return [
        c.name,
        show("spend") ? brlCompact(c.spend) : null,
        show("conversions") ? int(c.conversions) : null,
        show("cpa") ? formatMetric("cpa", cpa, "brl") : null,
        ctx.hideSpend ? null : brl(c.goal, { decimals: false }),
        ctx.hideSpend ? null : (
          <span key="s" className={`font-semibold ${status[1]}`}>
            {status[0]}
          </span>
        ),
      ].filter((v) => v !== null);
    });
  }
  // estreito (celular): cada linha vira um item, com o nome inteiro em cima e os números com rótulo embaixo
  const list = (
    <ul className="divide-y divide-line/60 @[460px]:hidden">
      {rows.map((r, i) => {
        const campaign = source === "campaigns" ? ds.campaigns[i] : undefined;
        const tone = campaign
          ? filterTone(filters, "campaigns", campaign.id)
          : null;
        const clickable = campaign && filters?.interactive ? campaign : null;
        const [name, ...cells] = r;
        return (
          <li
            key={i}
            data-filter-tone={tone ?? undefined}
            className={`py-2.5 first:pt-1 last:pb-0 ${tone === "selected" ? "-mx-2 rounded-[10px] bg-accent-soft/70 px-2" : tone === "dimmed" ? "opacity-45" : ""}`}
          >
            {clickable ? (
              <button
                type="button"
                data-filter-item={clickable.id}
                aria-pressed={tone === "selected"}
                aria-label={filterAria("campaigns", clickable.name)}
                onClick={(e) =>
                  filters!.toggle("campaigns", clickable.id, clickable.name, e)
                }
                className="w-full cursor-pointer rounded-[4px] text-left text-[13px] leading-snug font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {name}
              </button>
            ) : (
              <p className="text-[13px] leading-snug font-medium text-fg">
                {name}
              </p>
            )}
            <dl className="mt-1.5 grid grid-cols-3 gap-x-3 gap-y-1.5 text-[11.5px] tnum">
              {cells.map((cell, j) => (
                <div key={j} className="min-w-0">
                  <dt className="truncate text-[10.5px] text-fg-2">
                    {head[j + 1]}
                  </dt>
                  <dd className="truncate font-medium text-fg">{cell}</dd>
                </div>
              ))}
            </dl>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="@container">
      {list}
      <div className="-mx-1 hidden overflow-x-auto px-1 @[460px]:block">
        <table className="w-full min-w-[420px] text-left text-[10.5px] tnum">
          <thead>
            <tr className="border-b border-line text-fg-2">
              {head.map((h, i) => (
                <th
                  key={h}
                  scope="col"
                  className={`py-1.5 font-medium ${i ? "text-right" : ""}`}
                >
                  {h}
                  {editor?.section === "columns" &&
                    editor.canRemoveColumn &&
                    columnOf[h] && (
                      <RemoveColumnButton
                        label={h}
                        onClick={() => editor.removeColumn(columnOf[h])}
                      />
                    )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const campaign =
                source === "campaigns" ? ds.campaigns[i] : undefined;
              const tone = campaign
                ? filterTone(filters, "campaigns", campaign.id)
                : null;
              const clickable =
                campaign && filters?.interactive ? campaign : null;
              return (
                <tr
                  key={i}
                  data-filter-tone={tone ?? undefined}
                  onClick={
                    clickable
                      ? (e) =>
                          !(e.target as Element).closest("button") &&
                          filters!.toggle(
                            "campaigns",
                            clickable.id,
                            clickable.name,
                            e,
                          )
                      : undefined
                  }
                  className={`border-b border-line/60 last:border-0 ${clickable ? "cursor-pointer" : ""} ${tone === "selected" ? "bg-accent-soft/70" : tone === "dimmed" ? "opacity-45" : ""}`}
                >
                  {r.map((cell, j) => (
                    <td
                      key={j}
                      className={`py-1.5 ${j ? "text-right" : "pr-2 font-medium text-fg"}`}
                    >
                      {clickable && j === 0 ? (
                        <button
                          type="button"
                          data-filter-item={clickable.id}
                          aria-pressed={tone === "selected"}
                          aria-label={filterAria("campaigns", clickable.name)}
                          onClick={(e) =>
                            filters!.toggle(
                              "campaigns",
                              clickable.id,
                              clickable.name,
                              e,
                            )
                          }
                          className="cursor-pointer rounded-[4px] text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          {cell}
                        </button>
                      ) : (
                        cell
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Goals({ ctx }: { ctx: WidgetContext }) {
  const { ds, cur } = ctx;
  const b = ds.budget;
  // sem verba ou sem alvo, o acompanhamento do mês não tem com o que comparar: convite, não zero
  if (!hasBudget(ds) || !hasGoal(ds)) {
    const goalText = `o alvo de ${metric("cpa", ctx.profile).label.toLowerCase()}`;
    const parts: { field: TargetField; text: string }[] = [
      ...(!hasBudget(ds) ? [{ field: "verba" as const, text: "a verba do mês" }] : []),
      ...(!hasGoal(ds) ? [{ field: "meta" as const, text: goalText }] : []),
    ];
    // quem só vê (e o link do cliente): o que falta, sem pedir para definir
    if (ctx.quiet)
      return (
        <p className="text-[12px] leading-relaxed text-fg-2">
          Sem {parts.map((p) => p.text).join(" e ")} definid{parts.length > 1 ? "os" : "a"}: o acompanhamento do mês aparece aqui quando houver.
        </p>
      );
    // cada parte abre o campo dela no editor
    return (
      <p className="text-[12px] leading-relaxed text-fg-2">
        {parts.map((p, i) => (
          <span key={p.field}>
            {i > 0 ? " e " : ""}
            <Invite text={i === 0 ? `Defina ${p.text}` : p.text} field={p.field} ctx={ctx} />
          </span>
        ))}{" "}
        para acompanhar o mês aqui: o quanto já foi usado, a projeção e se o custo está dentro do alvo.
      </p>
    );
  }
  if (!monthInView(ds))
    return (
      <p className="text-[12px] leading-relaxed text-fg-2">
        {MONTH_OUT_OF_VIEW}
      </p>
    );
  const pacing = b.day / b.daysInMonth;
  const used = b.spent / b.monthly;
  const projection = (b.spent / b.day) * b.daysInMonth;
  const targetConv = Math.round(b.monthly / ds.goal);
  const convToDate = Math.round(
    cur.conversions * (b.day / Math.max(1, ds.current.length)),
  );
  const rows = [
    {
      label: "Verba do mês",
      value: used,
      marker: pacing,
      text: ctx.hideSpend
        ? `${pct(used, 0)} usado`
        : `${brlCompact(b.spent)} de ${brlCompact(b.monthly)}`,
      note: ctx.hideSpend
        ? `Dia ${b.day} de ${b.daysInMonth}`
        : `Projeção: ${brlCompact(projection)} · dia ${b.day} de ${b.daysInMonth}`,
      warn: used > pacing * 1.08,
    },
    {
      label: metric("conversions", ctx.profile).label,
      value: Math.min(1, convToDate / targetConv),
      marker: pacing,
      text: `${int(convToDate)} de ${int(targetConv)}`,
      // meta × conversões daria a verba: fica de fora com o investimento oculto
      note: ctx.hideSpend
        ? `Dia ${b.day} de ${b.daysInMonth}`
        : `Alvo de ${brl(ds.goal, { decimals: false })} por ${VOCAB[ctx.profile].one}`,
      warn: convToDate / targetConv < pacing * 0.9,
    },
    {
      hidden: ctx.hideSpend,
      label: metric("cpa", ctx.profile).label,
      value: Math.min(1, ds.goal / Math.max(1, cur.cpa)),
      marker: 1,
      text: `${brl(cur.cpa)} · alvo ${brl(ds.goal, { decimals: false })}`,
      note: cur.cpa <= ds.goal ? "Dentro do alvo" : "Acima do alvo",
      warn: cur.cpa > ds.goal,
    },
  ];
  return (
    <ul className="space-y-3.5">
      {rows
        .filter((r) => !r.hidden)
        .map((r) => (
          <li key={r.label} className="text-[10.5px]">
            <p className="flex justify-between gap-2">
              <span className="font-semibold text-fg">{r.label}</span>
              <span className="tnum text-fg">{r.text}</span>
            </p>
            <div className="relative mt-1.5 h-2.5 rounded-[3px] bg-line">
              <span
                className={`absolute inset-y-0 left-0 rounded-[3px] ${r.warn ? "bg-warning" : "bg-accent"}`}
                style={{ width: `${Math.min(100, r.value * 100)}%` }}
              />
              <span
                className="absolute -inset-y-1 w-0 border-l border-dashed border-fg-2"
                style={{ left: `${Math.min(100, r.marker * 100)}%` }}
                aria-hidden
              />
            </div>
            <p className="mt-1 text-fg-2">{r.note}</p>
          </li>
        ))}
      <li className="text-[10px] text-fg-2">
        A linha tracejada mostra onde o mês deveria estar hoje (pacing).
      </li>
    </ul>
  );
}

/**
 * Quem converte: uma coluna por faixa de idade (altura = parte nas conversões, a maior em
 * destaque, o custo de cada faixa embaixo, em vermelho quando passa do alvo) e, ao lado,
 * a divisão por gênero em barra única com os dois números grandes.
 */
function Audience({ ctx }: { ctx: WidgetContext }) {
  const { ds, profile } = ctx;
  const max = Math.max(...ds.audience.map((a) => a.share), 0) || 1;
  const top = ds.audience.reduce(
    (a, b) => (b.share > a.share ? b : a),
    ds.audience[0],
  );
  const conv = metric("conversions", profile).label.toLowerCase();
  const over = (cpa: number) => hasGoal(ds) && cpa > ds.goal * 1.15;
  return (
    <div className="grid min-h-0 flex-1 gap-5 @[640px]:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
      <div className="flex min-h-[170px] flex-col">
        <ul
          className="grid min-h-0 flex-1 items-end gap-2.5"
          style={{
            gridTemplateColumns: `repeat(${ds.audience.length}, minmax(0, 1fr))`,
          }}
          aria-label={`Faixas de idade: parte nas ${conv}${ctx.hideSpend ? "" : " e custo por conversão"}`}
        >
          {ds.audience.map((a) => {
            const lead = a === top;
            return (
              <li
                key={a.label}
                className="flex h-full min-w-0 flex-col items-center justify-end gap-1.5"
                aria-label={`${a.label}: ${pct(a.share, 0)}${ctx.hideSpend ? "" : `, ${brl(a.cpa, { decimals: false })}`}`}
              >
                <span
                  className={`text-[12px] tnum ${lead ? "font-semibold text-fg" : "text-fg-2"}`}
                >
                  {pct(a.share, 0)}
                </span>
                <span
                  className="relative flex w-full max-w-[56px] flex-1 items-end overflow-hidden rounded-[10px] bg-[color-mix(in_srgb,var(--fg)_6%,transparent)]"
                  aria-hidden
                >
                  <span
                    className="block w-full rounded-[10px] transition-[height] duration-700"
                    style={{
                      height: `${Math.max(4, (a.share / max) * 100)}%`,
                      background: lead
                        ? "var(--accent)"
                        : "color-mix(in srgb, var(--accent) 38%, var(--card))",
                    }}
                  />
                </span>
                <span className="text-[11px] font-medium text-fg">
                  {a.label}
                </span>
                {!ctx.hideSpend && (
                  <span
                    className={`text-[10.5px] tnum ${over(a.cpa) ? "font-semibold text-error-fg" : "text-fg-2"}`}
                  >
                    {brl(a.cpa, { decimals: false })}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-2.5 text-[10.5px] text-fg-2">
          Parte nas {conv} por faixa de idade
          {ctx.hideSpend
            ? "."
            : `; embaixo, o ${metric("cpa", ctx.profile).label.toLowerCase()} de cada uma`}
          {!ctx.hideSpend && hasGoal(ds)
            ? ` (em vermelho, 15% acima do alvo de ${brl(ds.goal, { decimals: false })}).`
            : !ctx.hideSpend
              ? "."
              : ""}
        </p>
      </div>
      <div className="flex flex-col justify-center gap-3 rounded-[14px] bg-[color-mix(in_srgb,var(--fg)_4%,transparent)] p-4">
        <p className="text-[11px] font-medium tracking-[0.08em] text-fg-2 uppercase">
          Gênero
        </p>
        <div className="grid grid-cols-2 gap-3">
          {ds.gender.map((g, i) => (
            <div key={g.label} className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11.5px] text-fg-2">
                <span
                  className="size-2 rounded-full"
                  style={{ background: i ? "var(--seq-c)" : "var(--accent)" }}
                  aria-hidden
                />
                {g.label}
              </p>
              <p className="mt-0.5 text-[26px] leading-none font-semibold tracking-[-0.02em]">
                {pct(g.share, 0)}
              </p>
            </div>
          ))}
        </div>
        <div className="flex h-2.5 gap-[3px]" aria-hidden>
          {ds.gender.map((g, i) => (
            <span
              key={g.label}
              className="rounded-full"
              style={{
                width: `${g.share * 100}%`,
                background: i ? "var(--seq-c)" : "var(--accent)",
              }}
            />
          ))}
        </div>
        <p className="text-[10.5px] text-fg-2">Parte nas {conv}.</p>
      </div>
    </div>
  );
}

const COMPARE: Partial<Record<Profile, MetricId[]>> = {
  site: ["sessions", "convRate", "conversions", "revenue", "ticket"],
  leads: ["spend", "leads", "cpl", "qualified", "ctr"],
  imob: ["spend", "qualified", "cplq", "visits", "ctr"],
  video: ["spend", "views", "cpv", "viewRate", "clicks"],
};

function Compare({ ctx }: { ctx: WidgetContext }) {
  const { cur, prev, profile } = ctx;
  const ids = (
    COMPARE[profile] ?? [
      "spend",
      "conversions",
      "cpa",
      "revenue",
      "roas",
      "ctr",
    ]
  ).filter((id) => !(ctx.hideSpend && isSampleSpendDerived(id)));
  return (
    <table className="w-full text-[10.5px] tnum">
      <thead>
        <tr className="border-b border-line text-fg-2">
          <th scope="col" className="py-1.5 text-left font-medium">
            Métrica
          </th>
          <th scope="col" className="py-1.5 text-right font-medium">
            Atual
          </th>
          <th scope="col" className="py-1.5 text-right font-medium">
            Anterior
          </th>
          <th scope="col" className="py-1.5 text-right font-medium">
            Variação
          </th>
        </tr>
      </thead>
      <tbody>
        {ids.map((id) => {
          const def = metric(id, profile);
          return (
            <tr key={id} className="border-b border-line/60 last:border-0">
              <td className="py-1.5 font-medium text-fg">{def.label}</td>
              <td className="py-1.5 text-right font-semibold">
                {formatMetric(id, cur[id], def.format)}
              </td>
              <td className="py-1.5 text-right text-fg-2">
                {formatMetric(id, prev[id], def.format)}
              </td>
              <td className="py-1.5 text-right">
                <Delta
                  cur={cur[id]}
                  prev={prev[id]}
                  id={id}
                  profile={profile}
                />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
