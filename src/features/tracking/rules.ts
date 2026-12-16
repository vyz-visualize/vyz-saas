// Alertas de rastreamento, camada B: inconsistências nos números já sincronizados (sem chamar
// a Meta). Cada regra olha uma janela recente até o último dia completo e compara com a base
// dos 28 dias anteriores. Os limites estão em config.ts.
//
//   B1 por campanha  gasto e cliques normais, 0 resultados por 2 dias, com resultado na base
//   B2 por conta     compras com valor zero (parâmetro value faltando)
//   B3 por conta     mais compras que checkouts ou que visualizações da página
//   B4 por campanha  visualizações da página ÷ cliques caindo para menos da metade da base
//   B5 por conta     ticket médio do dia fora de 5× a mediana da base
//
// B2, B3 e B5 são da conta porque o pixel é da conta: valor, duplicação e moeda erram em
// todas as campanhas juntas. B1 e B4 são da campanha (resultado e página de destino dela).

import { TRACKING_LIMITS, type TrackingLimits } from "./config";

export type Severity = "high" | "medium" | "low";

/** Regras da camada B (números sincronizados). */
export type NumbersRuleId = "B1_no_results" | "B2_zero_value" | "B3_funnel_inversion" | "B4_landing_drop" | "B5_ticket_outlier";

/**
 * Regras da camada A (saúde do pixel, dados da Meta; ver pixel-rules.ts). A0 não é alerta: é a
 * informação "sem acesso ao pixel" (não muda a cor do selo). A2 e A3 dependem de ads_management
 * e estão desligadas (config.ts, STATS_RULES).
 */
export type PixelRuleId =
  | "A0_no_access"
  | "A1_pixel_stale"
  | "A4_meta_diagnostic"
  | "A5_emq_low"
  | "A5_dedupe_missing"
  | "A5_coverage_low"
  | "A5_delay_high";

export type RuleId = NumbersRuleId | PixelRuleId;

/** Informação, não alerta: não conta no selo nem em "Atenção agora". */
export const isInfoRule = (rule: string) => rule.startsWith("A0_");

export const RULE_SEVERITY: Record<NumbersRuleId, Severity> = {
  B1_no_results: "high",
  B2_zero_value: "high",
  B3_funnel_inversion: "medium",
  B4_landing_drop: "medium",
  B5_ticket_outlier: "medium",
};

export type DayMetrics = {
  date: string; // AAAA-MM-DD
  spend: number;
  /** Cliques no link. */
  clicks: number;
  landingPageViews: number;
  purchases: number;
  revenue: number;
  checkouts: number;
  leads: number;
};

/** Uma conta (campaignId nulo: a soma da conta) ou uma campanha dela. */
export type Scope = {
  accountId: string;
  accountName: string;
  campaignId: string | null;
  campaignName: string | null;
  days: DayMetrics[];
};

export type DetailItem = Record<string, number | string | null>;
export type Details = Record<string, number | string | null | DetailItem[]>;

export type FiredAlert = {
  rule: RuleId;
  severity: Severity;
  accountId: string;
  campaignId: string | null;
  campaignName: string | null;
  pixelId: string | null;
  event: string | null;
  /** Desde quando, pelos dados (primeiro dia da sequência). */
  since: string;
  details: Details;
};

// ---- datas e janelas ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const shiftDate = (d: string, n: number) => new Date(toMs(d) + n * DAY_MS).toISOString().slice(0, 10);

const ZERO = (date: string): DayMetrics => ({ date, spend: 0, clicks: 0, landingPageViews: 0, purchases: 0, revenue: 0, checkouts: 0, leads: 0 });

/** Os dias de `from` a `to` (inclusive), com zero onde a campanha não teve linha (não rodou). */
export function span(days: DayMetrics[], from: string, to: string): DayMetrics[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const out: DayMetrics[] = [];
  for (let d = from; d <= to; d = shiftDate(d, 1)) out.push(byDate.get(d) ?? ZERO(d));
  return out;
}

type Sum = Omit<DayMetrics, "date">;
export function sum(days: DayMetrics[]): Sum {
  const s: Sum = { spend: 0, clicks: 0, landingPageViews: 0, purchases: 0, revenue: 0, checkouts: 0, leads: 0 };
  for (const d of days) for (const k of Object.keys(s) as (keyof Sum)[]) s[k] += d[k];
  return s;
}

/** A janela recente de n dias até `last` e a base de 28 dias antes dela. */
function windows(scope: Scope, last: string, n: number, limits: TrackingLimits) {
  const start = shiftDate(last, -(n - 1));
  return {
    recent: span(scope.days, start, last),
    base: span(scope.days, shiftDate(start, -limits.baseDays), shiftDate(start, -1)),
  };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const round = (x: number, digits = 2) => Math.round(x * 10 ** digits) / 10 ** digits;

/** Primeiro dia da sequência que termina em `last` e em que `hit` vale. */
function streakStart(scope: Scope, last: string, hit: (d: DayMetrics) => boolean, maxBack = 60): string {
  const days = span(scope.days, shiftDate(last, -maxBack), last);
  let since = last;
  for (let i = days.length - 1; i >= 0 && hit(days[i]); i--) since = days[i].date;
  return since;
}

function fired(rule: NumbersRuleId, scope: Scope, since: string, details: Details, event: string | null = null): FiredAlert {
  return {
    rule,
    severity: RULE_SEVERITY[rule],
    accountId: scope.accountId,
    campaignId: scope.campaignId,
    campaignName: scope.campaignName,
    pixelId: null,
    event,
    since,
    details,
  };
}

// ---- regras -------------------------------------------------------------------------------------

type ResultKind = "purchases" | "leads";
const RESULT_EVENT: Record<ResultKind, string> = { purchases: "Purchase", leads: "Lead" };

/** B1 · campanha com gasto e cliques normais e 0 resultados nos últimos 2 dias. */
export function noResults(scope: Scope, last: string, limits: TrackingLimits = TRACKING_LIMITS): FiredAlert[] {
  const L = limits.noResults;
  const { recent, base } = windows(scope, last, L.days, limits);
  const b = sum(base);
  if (b.clicks <= 0 || b.spend <= 0) return [];
  const baseSpendPerDay = b.spend / limits.baseDays;
  // gasto e cliques normais em cada um dos dias
  const normal = recent.every((d) => d.clicks >= L.minClicksPerDay && d.spend >= baseSpendPerDay * L.minSpendShareOfBase);
  if (!normal) return [];
  const r = sum(recent);
  const out: FiredAlert[] = [];
  for (const kind of ["purchases", "leads"] as ResultKind[]) {
    if (r[kind] > 0 || b[kind] <= 0) continue;
    const rate = b[kind] / b.clicks;
    const expected = rate * r.clicks;
    if (expected < L.minExpectedResults) continue;
    const since = streakStart(scope, last, (d) => d.clicks >= L.minClicksPerDay && d[kind] === 0);
    out.push(
      fired("B1_no_results", scope, since, {
        result: kind,
        days: L.days,
        clicks: r.clicks,
        spend: round(r.spend),
        expected: round(expected, 1),
        baseResults: b[kind],
        baseClicks: b.clicks,
      }, RESULT_EVENT[kind]),
    );
  }
  return out;
}

/** B2 · compras sem valor (receita 0 com compras), na conta. */
export function zeroValue(scope: Scope, last: string, limits: TrackingLimits = TRACKING_LIMITS): FiredAlert[] {
  const L = limits.zeroValue;
  const { recent } = windows(scope, last, L.days, limits);
  const r = sum(recent);
  if (r.purchases < L.minPurchases || r.revenue > 0) return [];
  const since = streakStart(scope, last, (d) => d.purchases === 0 || d.revenue === 0);
  // o começo é o primeiro dia com compra sem valor dentro da sequência
  const first = span(scope.days, since, last).find((d) => d.purchases > 0)?.date ?? since;
  return [fired("B2_zero_value", scope, first, { days: L.days, purchases: r.purchases }, "Purchase")];
}

/** B3 · compras acima de checkouts ou de visualizações da página, na conta. */
export function funnelInversion(scope: Scope, last: string, limits: TrackingLimits = TRACKING_LIMITS): FiredAlert[] {
  const L = limits.funnelInversion;
  const { recent, base } = windows(scope, last, L.days, limits);
  const r = sum(recent);
  if (r.purchases < L.minPurchases) return [];
  const b = sum(base);
  const out: FiredAlert[] = [];
  // só compara com o evento que a conta mede (teve na base ou na janela): sem checkout
  // configurado, "mais compras que checkouts" é sempre verdade e não diz nada
  const measured = (k: "checkouts" | "landingPageViews") => b[k] + r[k] > 0;
  for (const step of ["checkouts", "landingPageViews"] as const) {
    if (!measured(step)) continue;
    if (r.purchases > r[step] * L.tolerance) {
      out.push(
        fired("B3_funnel_inversion", scope, shiftDate(last, -(L.days - 1)), { days: L.days, purchases: r.purchases, step, stepCount: r[step] }, "Purchase"),
      );
      break; // uma inversão basta: o problema é o mesmo evento de compra
    }
  }
  return out;
}

/** B4 · visualizações da página por clique caindo para menos da metade da base, na campanha. */
export function landingDrop(scope: Scope, last: string, limits: TrackingLimits = TRACKING_LIMITS): FiredAlert[] {
  const L = limits.landingDrop;
  const { recent, base } = windows(scope, last, L.days, limits);
  if (!recent.every((d) => d.clicks >= L.minClicksPerDay)) return [];
  const b = sum(base);
  if (b.clicks < L.minBaseClicks || b.landingPageViews <= 0) return [];
  const r = sum(recent);
  const baseRate = b.landingPageViews / b.clicks;
  const rate = r.landingPageViews / r.clicks;
  if (rate >= baseRate * L.maxShareOfBase) return [];
  const since = streakStart(scope, last, (d) => d.clicks >= L.minClicksPerDay && d.landingPageViews / d.clicks < baseRate * L.maxShareOfBase);
  return [
    fired("B4_landing_drop", scope, since, {
      days: L.days,
      clicks: r.clicks,
      landingPageViews: r.landingPageViews,
      rate: round(rate, 3),
      baseRate: round(baseRate, 3),
    }, "PageView"),
  ];
}

/** B5 · ticket médio do dia fora de 5× a mediana da base, na conta. */
export function ticketOutlier(scope: Scope, last: string, limits: TrackingLimits = TRACKING_LIMITS): FiredAlert[] {
  const L = limits.ticketOutlier;
  const { recent, base } = windows(scope, last, L.days, limits);
  const baseTickets = base.filter((d) => d.purchases > 0 && d.revenue > 0).map((d) => d.revenue / d.purchases);
  if (baseTickets.length < L.minBaseDays) return [];
  const med = median(baseTickets);
  const odd = recent.filter((d) => {
    if (d.purchases < L.minPurchasesPerDay || d.revenue <= 0) return false;
    const t = d.revenue / d.purchases;
    return t > med * L.factor || t < med / L.factor;
  });
  if (odd.length === 0) return [];
  const worst = odd.reduce((a, d) => (Math.abs(Math.log(d.revenue / d.purchases / med)) > Math.abs(Math.log(a.revenue / a.purchases / med)) ? d : a));
  return [
    fired("B5_ticket_outlier", scope, odd[0].date, {
      day: worst.date,
      ticket: round(worst.revenue / worst.purchases),
      median: round(med),
      purchases: worst.purchases,
      factor: L.factor,
    }, "Purchase"),
  ];
}

/** As regras de uma conta: B2, B3 e B5 na soma da conta; B1 e B4 em cada campanha. */
export function evaluateAccount(account: Scope, campaigns: Scope[], last: string, limits: TrackingLimits = TRACKING_LIMITS): FiredAlert[] {
  return [
    ...zeroValue(account, last, limits),
    ...funnelInversion(account, last, limits),
    ...ticketOutlier(account, last, limits),
    ...campaigns.flatMap((c) => [...noResults(c, last, limits), ...landingDrop(c, last, limits)]),
  ];
}

/** Identidade de um alerta: o mesmo problema no mesmo lugar não vira dois. */
export const alertKey = (a: Pick<FiredAlert, "rule" | "accountId" | "campaignId" | "pixelId" | "event">) =>
  [a.rule, a.accountId, a.campaignId ?? "", a.pixelId ?? "", a.event ?? ""].join("|");
