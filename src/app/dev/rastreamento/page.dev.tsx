// Bancada do selo "Rastreamento": só existe no `next dev` (extensão .dev.tsx, ver next.config.ts).
// Os alertas saem das regras de verdade (features/tracking/rules.ts e pixel-rules.ts) rodando
// sobre números sintéticos, um caso por regra; nada é lido nem gravado no banco nem na Meta.

import { notFound } from "next/navigation";
import { evaluatePixel, type EventQuality } from "@/features/tracking/pixel-rules";
import { evaluateAccount, isInfoRule, shiftDate, type DayMetrics, type FiredAlert, type Scope } from "@/features/tracking/rules";
import { byUrgency, type TrackingAlertDTO, type TrackingStatus } from "@/features/tracking/types";
import { Harness } from "./harness";

export const metadata = { title: "Rastreamento (desenvolvimento)", robots: { index: false, follow: false } };

// a bancada é de desenvolvimento: as horas valem para quando o servidor subiu
const STARTED = new Date();
const LAST = shiftDate(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(STARTED), -1);

function days(normal: Partial<DayMetrics>, recent: Record<number, Partial<DayMetrics>> = {}): DayMetrics[] {
  return Array.from({ length: 35 }, (_, i) => {
    const back = 34 - i;
    return { date: shiftDate(LAST, -back), spend: 300, clicks: 400, landingPageViews: 320, purchases: 0, revenue: 0, checkouts: 0, leads: 0, ...normal, ...(recent[back] ?? {}) };
  });
}
const last = (n: number, v: Partial<DayMetrics>) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, v]));

function fixtures(): TrackingAlertDTO[] {
  const scope = (accountId: string, accountName: string, d: DayMetrics[], campaign?: string): Scope => ({ accountId, accountName, campaignId: campaign ? `${accountId}-${campaign}` : null, campaignName: campaign ?? null, days: d });
  const loja = evaluateAccount(
    // B2: vendas sem valor nos últimos 3 dias; B3: mais vendas que checkouts na semana
    scope("loja", "Loja da Ana", days({ purchases: 8, revenue: 1600, checkouts: 20 }, { ...last(7, { purchases: 12, revenue: 2400, checkouts: 6 }), ...last(3, { purchases: 12, revenue: 0, checkouts: 6 }) })),
    [
      // B1: campanha de vendas zerou com cliques normais
      scope("loja", "Loja da Ana", days({ purchases: 6, revenue: 1200 }, last(2, { purchases: 0, revenue: 0 })), "[VENDAS] Advantage+ catálogo"),
      // B4: cliques não viram visitas
      scope("loja", "Loja da Ana", days({ purchases: 2, revenue: 400 }, last(3, { landingPageViews: 60 })), "[TRÁFEGO] Black Friday · LP nova"),
    ],
    LAST,
  );
  // B5: ticket 100× (valor em centavos) numa segunda conta
  const curso = evaluateAccount(scope("curso", "Curso Online", days({ purchases: 5, revenue: 985, checkouts: 15 }, { 0: { purchases: 5, revenue: 98500, checkouts: 15 } })), [], LAST);
  // camada A: o pixel da loja parado há 30 h e com problemas de qualidade; o do curso sem acesso
  const adSets = [{ id: "s1", name: "[VENDAS] Advantage+ catálogo", spend: 1840, use: "Optimization" }];
  const ev = (e: Partial<EventQuality> & { name: string }): EventQuality => ({ emq: 8, diagnostics: [], coverage: null, dedupe: null, delay: null, adSets: [], ...e });
  const pixel = evaluatePixel(
    {
      accountId: "loja",
      pixelId: "111",
      pixelName: "Pixel Loja da Ana",
      lastFiredTime: new Date(STARTED.getTime() - 30 * 3_600_000).toISOString(),
      access: "full",
      connectedPerson: "Ana Gestora",
      ownerBusiness: "Loja da Ana Ltda",
      events: [
        ev({ name: "Purchase", emq: 4.8, adSets, dedupe: { browser: 100, server: 35 }, coverage: { percentage: 60, goal: 75 }, delay: { total: 900, over24hShare: 18 } }),
        ev({
          name: "Lead",
          adSets,
          diagnostics: [{ name: "Send valid IP addresses", description: "Your server is sending sample or placeholder IP addresses.", solution: "Send the customer's real IP address.", percentage: 100, affected: 436, total: 436 }],
        }),
      ],
    },
    STARTED,
    LAST,
  );
  const noAccess = evaluatePixel(
    { accountId: "curso", pixelId: "222", pixelName: "Pixel Curso Online", lastFiredTime: null, access: "none", optimizingAdSets: [{ id: "s9", name: "[LEADS] Aula grátis" }], connectedPerson: "Vyzualize System User", ownerBusiness: "Curso Online S.A.", events: [] },
    STARTED,
    LAST,
  );
  const now = STARTED.toISOString();
  return ([...loja, ...curso, ...pixel, ...noAccess] as FiredAlert[])
    .map((a, i) => ({
      id: `fx-${i}`,
      rule: a.rule,
      severity: a.severity,
      accountId: a.accountId,
      accountName: a.accountId === "loja" ? "Loja da Ana" : "Curso Online",
      currency: "BRL",
      campaignName: a.campaignName,
      pixelId: a.pixelId,
      event: a.event,
      since: a.since,
      firstSeen: now,
      lastSeen: now,
      details: a.details,
    }))
    .sort(byUrgency);
}

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  const all = fixtures();
  const alerts = all.filter((a) => !isInfoRule(a.rule));
  const notices = all.filter((a) => isInfoRule(a.rule));
  const at = new Date(STARTED.getTime() - 2 * 3_600_000).toISOString();
  const status = (list: TrackingAlertDTO[], accounts: number, info: TrackingAlertDTO[] = []): TrackingStatus => ({ alerts: list, notices: info, accounts, lastRunAt: at, lastManualAt: null, lastDay: LAST });
  return (
    <Harness
      unchecked={{ ...status([], 3), lastRunAt: null }}
      ok={status([], 3, notices)}
      attention={status(
        alerts.filter((a) => a.severity !== "high"),
        2,
      )}
      problem={status(alerts, 2, notices)}
    />
  );
}
