// Assistente VYZ (motor local): perguntas sobre rastreamento respondem com os alertas abertos
// do selo (tracking_alerts), no escopo que o servidor montou.

import { describe, expect, it } from "vitest";
import { totals } from "@/features/metrics/compute";
import type { DayRow } from "@/features/metrics/source";
import { ENTITLEMENTS } from "@/features/pricing/entitlements";
import type { TrackingAlertDTO, TrackingStatus } from "@/features/tracking/types";
import { isTrackingQuestion, normalize, respond, TRACKING_SUGGESTIONS } from "./local";
import type { AgentContext } from "./types";

const NOW = new Date("2026-12-16T15:00:00Z");
const row = (p: Partial<DayRow>) => ({ ago: 0, spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0, leads: 0, qualified: 0, visits: 0, calls: 0, sessions: 0, views: 0, ...p }) as DayRow;
const LOJA = { dashboardId: "d1", dashboardName: "Visão geral", client: "Loja Verde", profile: "ecommerce" as const, cur: totals([row({ spend: 100_000, conversions: 20 })]), prev: totals([row({ spend: 90_000, conversions: 18 })]), kpis: [] };
const HREF = "/painel/workspaces/p1/contas?rastreamento=1";

function status(p: Partial<TrackingStatus> = {}): TrackingStatus {
  return { alerts: [], notices: [], accounts: 3, lastRunAt: "2026-12-16T11:47:00Z", lastManualAt: null, lastDay: "2026-12-15", ...p };
}
function ctx(tracking: AgentContext["tracking"]): AgentContext {
  return { now: NOW, tier: "pro", tierLabel: "Pro", ent: ENTITLEMENTS.pro, dashboards: [LOJA], landingPages: true, counts: { dashboards: 1, landingPublished: 0, accounts: 3, projects: 1, contractedProjects: 1 }, tracking };
}
const alert = (p: Partial<TrackingAlertDTO>): TrackingAlertDTO => ({
  id: p.rule ?? "x",
  rule: "B2_zero_value",
  severity: "high",
  accountId: "a1",
  accountName: "Loja Verde",
  currency: "BRL",
  campaignName: null,
  pixelId: null,
  event: "Purchase",
  since: "2026-12-13",
  firstSeen: "2026-12-14T12:00:00Z",
  lastSeen: "2026-12-16T11:47:00Z",
  details: { days: 3, purchases: 36 },
  ...p,
});
const ALERTS = [
  alert({ rule: "B2_zero_value", severity: "high" }),
  alert({ rule: "A1_pixel_stale", severity: "high", pixelId: "900", details: { pixelName: "Pixel Loja", hours: 30, adSets: 1, adSetNames: "Vendas", spend: 520 } }),
  alert({ rule: "A5_emq_low", severity: "medium", pixelId: "900", details: { pixelName: "Pixel Loja", score: 4.8, min: 6, adSets: 1 } }),
  alert({ rule: "B4_landing_drop", severity: "medium", campaignName: "[TRÁFEGO] LP nova", details: { days: 3, rate: 0.15, baseRate: 0.8 } }),
];

describe("perguntas de rastreamento", () => {
  const yes = [
    "Tem algum problema no meu pixel ou na coleta de eventos?",
    "O pixel está funcionando?",
    "Como está o rastreamento?",
    "A API de Conversões está ok?",
    "Meu CAPI está mandando os eventos?",
    "As vendas sumiram, o que houve?",
    "A conversão não aparece no gerenciador",
    "Os leads pararam de chegar?",
    "Olá, Vyz, tem erro no tracking?",
  ];
  const no = ["Quantas vendas esse mês?", "Quanto investi esse mês?", "Qual cliente teve o melhor CPA?", "Quantas conversões tive?", "Abrir contas"];
  it.each(yes)("reconhece: %s", (q) => expect(isTrackingQuestion(normalize(q))).toBe(true));
  it.each(no)("não confunde: %s", (q) => expect(isTrackingQuestion(normalize(q))).toBe(false));
});

describe("os três estados", () => {
  it("nunca verificado: diz isso e oferece verificar, com o botão do painel", () => {
    const a = respond("Tem algum problema no meu pixel?", ctx({ status: status({ lastRunAt: null }), panelHref: HREF }));
    expect(a.understood).toBe(true);
    expect(a.text).toContain("Ainda não verifiquei o rastreamento das 3 contas do Meta");
    expect(a.text).toContain("**Verificar agora**");
    expect(a.text).not.toContain("Nada estranho");
    expect(a.card?.value).toBe("Não verificado");
    expect(a.link).toEqual({ href: HREF, label: "Abrir e verificar agora" });
  });

  it("verificado sem alertas: nada estranho, com a data e a hora (São Paulo)", () => {
    const a = respond("O pixel está funcionando?", ctx({ status: status(), panelHref: HREF }));
    expect(a.text).toBe("Nada estranho nos números e nos pixels das 3 contas. Última verificação: **16/12 às 08:47**.");
    expect(a.card?.value).toBe("OK");
    expect(a.link).toEqual({ href: HREF, label: "Abrir Rastreamento" });
  });

  it("uma conta: 'da conta'", () => {
    expect(respond("rastreamento", ctx({ status: status({ accounts: 1 }), panelHref: HREF })).text).toContain("nos pixels da conta.");
  });

  it("com alertas: os 3 mais graves primeiro, uma frase cada com o que fazer, e quantos faltam", () => {
    const a = respond("As vendas sumiram?", ctx({ status: status({ alerts: ALERTS }), panelHref: HREF }));
    expect(a.text).toMatch(/^Há \*\*4 alertas\*\* abertos no rastreamento das 3 contas, os mais graves primeiro: 1\. \*\*Vendas chegando sem valor\*\* \(Loja Verde\): Confira se o evento de compra/);
    expect(a.text).toContain('2. **Pixel "Pixel Loja" parado** (pixel Pixel Loja): Abra o site');
    expect(a.text).toContain("3. **Correspondência baixa no Purchase (4,8 de 10)** (pixel Pixel Loja):");
    expect(a.text).not.toContain("LP nova");
    expect(a.text).toContain("E mais 1 no painel.");
    expect(a.card).toMatchObject({ label: "Rastreamento", value: "4 alertas" });
    expect(a.card?.note).toContain("2 problemas");
    expect(a.link?.label).toBe("Abrir Rastreamento");
  });

  it("um alerta só: singular, sem 'os mais graves'", () => {
    const a = respond("pixel", ctx({ status: status({ alerts: ALERTS.slice(3) }), panelHref: HREF }));
    expect(a.text).toMatch(/^Há \*\*1 alerta\*\* aberto no rastreamento das 3 contas: 1\. \*\*Cliques não estão virando visitas na página\*\* \(campanha \[TRÁFEGO\] LP nova\):/);
  });

  it("pixel sem acesso entra como informação, sem virar alerta", () => {
    const notice = alert({ rule: "A0_no_access", severity: "low", pixelId: "901", event: null, details: { pixelName: "Pixel Curso", person: "Ana", adSets: 1 } });
    const a = respond("pixel", ctx({ status: status({ notices: [notice] }), panelHref: HREF }));
    expect(a.text).toContain("Nada estranho");
    expect(a.text).toContain("não consigo ler 1 pixel");
  });

  it("sem conta do Meta no escopo: diz que não há o que verificar", () => {
    const a = respond("Tem problema no pixel?", ctx(null));
    expect(a.understood).toBe(true);
    expect(a.text).toContain("Não há conta do Meta ligada");
    expect(a.link).toBeUndefined();
  });
});

describe("sugestões", () => {
  it("com alerta aberto, as perguntas de rastreamento entram nas sugestões das outras respostas", () => {
    const open = ctx({ status: status({ alerts: ALERTS }), panelHref: HREF });
    expect(respond("Quanto investi esse mês?", open).suggestions).toEqual(TRACKING_SUGGESTIONS.slice(0, 2));
    const unknown = respond("qual a previsão do tempo", open);
    expect(unknown.understood).toBe(false);
    expect(unknown.suggestions).toHaveLength(3);
    expect(unknown.suggestions?.slice(0, 2)).toEqual(TRACKING_SUGGESTIONS.slice(0, 2));
  });

  it("sem alerta aberto, nada muda", () => {
    expect(respond("Quanto investi esse mês?", ctx({ status: status(), panelHref: HREF })).suggestions).toBeUndefined();
    expect(respond("qual a previsão do tempo", ctx(null)).suggestions).not.toContain(TRACKING_SUGGESTIONS[0]);
  });

  it("as perguntas sugeridas são entendidas como rastreamento", () => {
    for (const q of TRACKING_SUGGESTIONS) expect(isTrackingQuestion(normalize(q))).toBe(true);
  });
});
