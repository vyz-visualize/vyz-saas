import { describe, expect, it } from "vitest";
import { TRACKING_LIMITS } from "./config";
import { describeAlert } from "./describe";
import { cooldownMessage, reconcile } from "./reconcile";
import { trackingLevel } from "./types";
import { alertKey, evaluateAccount, funnelInversion, landingDrop, noResults, shiftDate, ticketOutlier, zeroValue, type DayMetrics, type Scope } from "./rules";

const LAST = "2026-12-15";

/** 35 dias até LAST (28 de base + 7 de janela), cada um a partir de um dia "normal". */
function days(normal: Partial<DayMetrics>, recent: Record<number, Partial<DayMetrics>> = {}): DayMetrics[] {
  const out: DayMetrics[] = [];
  for (let back = 34; back >= 0; back--) {
    const date = shiftDate(LAST, -back);
    out.push({ date, spend: 100, clicks: 50, landingPageViews: 40, purchases: 0, revenue: 0, checkouts: 0, leads: 0, ...normal, ...(recent[back] ?? {}) });
  }
  return out;
}
const scope = (d: DayMetrics[], campaign = true): Scope => ({
  accountId: "acc-1",
  accountName: "Loja",
  campaignId: campaign ? "c-1" : null,
  campaignName: campaign ? "Vendas" : null,
  days: d,
});
/** Os últimos n dias (0 = ontem) com os mesmos valores. */
const lastDays = (n: number, v: Partial<DayMetrics>) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, v]));

describe("B1 · cliques normais e 0 resultados por 2 dias", () => {
  const base = { purchases: 2, revenue: 300 };
  it("dispara quando a campanha vendia e zerou com cliques e gasto normais", () => {
    const [a] = noResults(scope(days(base, lastDays(2, { purchases: 0, revenue: 0 }))), LAST);
    expect(a).toMatchObject({ rule: "B1_no_results", severity: "high", event: "Purchase", since: shiftDate(LAST, -1) });
    expect(a.details).toMatchObject({ result: "purchases", clicks: 100, expected: 4 });
  });
  it("não dispara com uma venda no período", () => {
    expect(noResults(scope(days(base, { 0: { purchases: 0 }, 1: { purchases: 1 } })), LAST)).toEqual([]);
  });
  it("volume mínimo: com menos de 30 cliques num dos dias, não dispara", () => {
    expect(noResults(scope(days(base, { 0: { purchases: 0, clicks: 20 }, 1: { purchases: 0 } })), LAST)).toEqual([]);
  });
  it("não dispara quando o gasto caiu (não é rastreamento, é verba)", () => {
    expect(noResults(scope(days(base, lastDays(2, { purchases: 0, spend: 30 }))), LAST)).toEqual([]);
  });
  it("não dispara se zerar é provável pelo acaso (poucos esperados)", () => {
    // 1 venda a cada 4 dias na base: esperadas 0,5 em 2 dias
    const sparse = days({ purchases: 0 }, Object.fromEntries(Array.from({ length: 7 }, (_, i) => [6 + i * 4, { purchases: 1 }])));
    expect(noResults(scope(sparse), LAST)).toEqual([]);
  });
  it("não dispara em campanha que nunca teve resultado na base", () => {
    expect(noResults(scope(days({}, lastDays(2, {}))), LAST)).toEqual([]);
  });
  it("leads também: campanha de cadastro que zerou", () => {
    const [a] = noResults(scope(days({ leads: 3 }, lastDays(2, { leads: 0 }))), LAST);
    expect(a).toMatchObject({ event: "Lead", details: expect.objectContaining({ result: "leads" }) });
  });
});

describe("B2 · vendas com valor zero", () => {
  it("dispara com compras e receita 0 nos últimos 3 dias", () => {
    const [a] = zeroValue(scope(days({ purchases: 2, revenue: 200 }, lastDays(3, { purchases: 2, revenue: 0 })), false), LAST);
    expect(a).toMatchObject({ rule: "B2_zero_value", severity: "high", since: shiftDate(LAST, -2), details: { purchases: 6 } });
  });
  it("não dispara quando há valor", () => {
    expect(zeroValue(scope(days({ purchases: 2, revenue: 200 }), false), LAST)).toEqual([]);
  });
  it("volume mínimo: 2 compras sem valor em 3 dias não bastam", () => {
    expect(zeroValue(scope(days({}, { 0: { purchases: 1 }, 2: { purchases: 1 } }), false), LAST)).toEqual([]);
  });
});

describe("B3 · mais compras que checkouts ou visualizações", () => {
  it("dispara com compras acima dos checkouts", () => {
    const [a] = funnelInversion(scope(days({ purchases: 2, checkouts: 5 }, lastDays(7, { purchases: 4, checkouts: 2 })), false), LAST);
    expect(a).toMatchObject({ rule: "B3_funnel_inversion", severity: "medium", details: { step: "checkouts", purchases: 28, stepCount: 14 } });
  });
  it("não dispara dentro da folga de atribuição (até 20% a mais)", () => {
    expect(funnelInversion(scope(days({ purchases: 2, checkouts: 5 }, lastDays(7, { purchases: 3, checkouts: 3 })), false), LAST)).toEqual([]);
  });
  it("não compara com checkout quando a conta não mede checkout", () => {
    expect(funnelInversion(scope(days({ purchases: 3, checkouts: 0, landingPageViews: 40 }), false), LAST)).toEqual([]);
  });
  it("dispara com compras acima das visualizações da página", () => {
    const [a] = funnelInversion(scope(days({ purchases: 2, landingPageViews: 40 }, lastDays(7, { purchases: 5, landingPageViews: 2 })), false), LAST);
    expect(a.details).toMatchObject({ step: "landingPageViews" });
  });
  it("volume mínimo: menos de 10 compras na semana não alarma", () => {
    expect(funnelInversion(scope(days({ checkouts: 1 }, { 0: { purchases: 5 }, 1: { purchases: 4 } }), false), LAST)).toEqual([]);
  });
});

describe("B4 · cliques não viram visitas", () => {
  it("dispara quando a taxa cai para menos da metade da base", () => {
    const [a] = landingDrop(scope(days({}, lastDays(3, { landingPageViews: 10 }))), LAST);
    expect(a).toMatchObject({ rule: "B4_landing_drop", severity: "medium", since: shiftDate(LAST, -2), details: { rate: 0.2, baseRate: 0.8 } });
    expect(describeAlert({ ...a, accountName: "Loja" }).what).toContain('cliques no link da campanha "Vendas" viraram');
  });
  it("não dispara com queda leve", () => {
    expect(landingDrop(scope(days({}, lastDays(3, { landingPageViews: 30 }))), LAST)).toEqual([]);
  });
  it("volume mínimo: com menos de 30 cliques num dia, não dispara", () => {
    expect(landingDrop(scope(days({}, { 0: { clicks: 10, landingPageViews: 0 }, 1: { landingPageViews: 5 }, 2: { landingPageViews: 5 } })), LAST)).toEqual([]);
  });
  it("não dispara se a conta não mede visualização da página", () => {
    expect(landingDrop(scope(days({ landingPageViews: 0 })), LAST)).toEqual([]);
  });
});

describe("B5 · ticket médio fora do normal", () => {
  const base = { purchases: 4, revenue: 400 }; // ticket 100
  it("dispara com ticket 100× (valor em centavos)", () => {
    const [a] = ticketOutlier(scope(days(base, { 0: { purchases: 4, revenue: 40000 } }), false), LAST);
    expect(a).toMatchObject({ rule: "B5_ticket_outlier", since: LAST, details: { ticket: 10000, median: 100 } });
    expect(describeAlert({ ...a, accountName: "Loja" }).title).toContain("muito alto");
  });
  it("dispara com ticket 5× menor", () => {
    expect(ticketOutlier(scope(days(base, { 1: { purchases: 4, revenue: 40 } }), false), LAST)).toHaveLength(1);
  });
  it("não dispara dentro de 5×", () => {
    expect(ticketOutlier(scope(days(base, { 0: { purchases: 4, revenue: 1600 } }), false), LAST)).toEqual([]);
  });
  it("volume mínimo: um dia com 2 compras não conta", () => {
    expect(ticketOutlier(scope(days(base, { 0: { purchases: 2, revenue: 20000 } }), false), LAST)).toEqual([]);
  });
});

describe("conta inteira", () => {
  it("B2/B3/B5 na conta e B1/B4 nas campanhas", () => {
    const acc = scope(days({ purchases: 2, revenue: 200 }, lastDays(3, { purchases: 2, revenue: 0 })), false);
    const camp = scope(days({ purchases: 2 }, lastDays(2, { purchases: 0 })));
    const rules = evaluateAccount(acc, [camp], LAST).map((a) => a.rule);
    expect(rules).toEqual(["B2_zero_value", "B1_no_results"]);
  });
});

describe("reconciliação: resolve sozinho e não duplica", () => {
  const fired = noResults(scope(days({ purchases: 2 }, lastDays(2, { purchases: 0 }))), LAST);
  const open = [{ id: "x1", rule: fired[0].rule, accountId: "acc-1", campaignId: "c-1", pixelId: null, event: "Purchase" }];

  it("alerta novo é inserido", () => {
    expect(reconcile([], fired, ["acc-1"])).toEqual({ insert: fired, touch: [], resolve: [] });
  });
  it("o mesmo alerta de novo só atualiza (não duplica)", () => {
    const r = reconcile(open, [...fired, ...fired], ["acc-1"]);
    expect(r.insert).toEqual([]);
    expect(r.touch.map((t) => t.id)).toEqual(["x1"]);
  });
  it("regra que parou de disparar resolve sozinha", () => {
    const now = noResults(scope(days({ purchases: 2 })), LAST);
    expect(now).toEqual([]);
    expect(reconcile(open, now, ["acc-1"]).resolve).toEqual(["x1"]);
  });
  it("conta não verificada não resolve por falta de olhar", () => {
    expect(reconcile(open, [], ["acc-2"]).resolve).toEqual([]);
  });
  it("identidade inclui conta, campanha e evento", () => {
    expect(alertKey(open[0])).toBe("B1_no_results|acc-1|c-1||Purchase");
  });
});

describe("Verificar agora: 1 vez a cada 15 min, com o tempo que falta", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const msg = (last: string | null) => cooldownMessage(last, now, TRACKING_LIMITS.manualCooldownMinutes);
  it("sem verificação manual antes, pode", () => expect(msg(null)).toBeNull());
  it("há 3 min: faltam 12", () => expect(msg("2026-12-16T11:57:00Z")).toBe("A última verificação foi há pouco. Tente de novo em 12 min."));
  it("acabou de verificar: 15", () => expect(msg("2026-12-16T12:00:00Z")).toBe("A última verificação foi há pouco. Tente de novo em 15 min."));
  it("faltam 12 min e meio: arredonda para cima (13)", () => expect(msg("2026-12-16T11:57:30Z")).toContain("em 13 min"));
  it("faltam 61 s: 2 min; faltam 59 s: em instantes", () => {
    expect(msg("2026-12-16T11:46:01Z")).toContain("em 2 min");
    expect(msg("2026-12-16T11:45:59Z")).toBe("A última verificação foi há pouco. Tente de novo em instantes.");
  });
  it("há 15 min, pode", () => expect(msg("2026-12-16T11:45:00Z")).toBeNull());
});

describe("nível do selo", () => {
  const at = "2026-12-16T12:00:00Z";
  it("antes da primeira verificação: neutro (não verde)", () => expect(trackingLevel({ lastRunAt: null, alerts: [] })).toBe("unchecked"));
  it("verificado sem alertas: verde", () => expect(trackingLevel({ lastRunAt: at, alerts: [] })).toBe("ok"));
  it("com alertas, mesmo sem registro de verificação: a cor dos alertas", () => {
    expect(trackingLevel({ lastRunAt: null, alerts: [{ severity: "medium" }] })).toBe("attention");
    expect(trackingLevel({ lastRunAt: at, alerts: [{ severity: "low" }, { severity: "high" }] })).toBe("problem");
  });
});

describe("textos", () => {
  it("sem jargão de API no que aparece primeiro", () => {
    const [a] = noResults(scope(days({ leads: 3 }, lastDays(2, { leads: 0 }))), LAST);
    const t = describeAlert({ ...a, accountName: "Loja" });
    expect(t.title).toBe("Nenhum lead em 2 dias, com cliques normais");
    expect(t.what).toContain('a campanha "Vendas"');
    expect(`${t.title} ${t.what}`).not.toMatch(/event|pixel_id|value|API/i);
  });
});
