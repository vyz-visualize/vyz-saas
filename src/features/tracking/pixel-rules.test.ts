import { describe, expect, it } from "vitest";
import { describeAlert, type AlertView } from "./describe";
import { evaluatePixel, firstSentence, parseDatasetQuality, translateDiagnostic, type EventQuality, type PixelSnapshot } from "./pixel-rules";
import { reconcile } from "./reconcile";
import { isInfoRule, type FiredAlert } from "./rules";

const NOW = new Date("2026-12-16T12:00:00Z");
const TODAY = "2026-12-16";
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const optimizing = [{ id: "s1", name: "[LEADS] Aula", spend: 520.4, use: "Optimization" }];
const ev = (e: Partial<EventQuality> & { name: string }): EventQuality => ({ emq: 8, diagnostics: [], coverage: null, dedupe: null, delay: null, adSets: [], ...e });
const pixel = (p: Partial<PixelSnapshot> = {}): PixelSnapshot => ({
  accountId: "acc",
  pixelId: "972201684887228",
  pixelName: "Lipe Daily - Hotmart",
  lastFiredTime: hoursAgo(1),
  access: "full",
  connectedPerson: "Vyzualize System User",
  ownerBusiness: "Felipe",
  events: [],
  ...p,
});
const run = (p: PixelSnapshot) => evaluatePixel(p, NOW, TODAY);
const rules = (out: FiredAlert[]) => out.map((a) => a.rule).sort();
const view = (a: FiredAlert): AlertView => ({ rule: a.rule, severity: a.severity, accountName: "Lipe Daily", campaignName: null, event: a.event, since: a.since, details: a.details });

// resposta real do dataset_quality (pixel Lipe Daily, recortada) + o diagnóstico que o conector da Meta mostrou no Lead
const REAL = {
  web: [
    {
      event_name: "Lead",
      event_match_quality: {
        composite_score: 6.1,
        diagnostics: [
          {
            name: "Send valid IP addresses",
            description: "Your server is sending IP addresses that are not valid, such as sample or placeholder values.",
            solution: "Send the IP address of the person who took the action. Do not send your server's IP.",
            percentage: 100,
            affected_event_count: 436,
            total_event_count: 436,
          },
        ],
      },
      event_delay: { events_delayed_over_2h: 0, events_delayed_over_24h: 0, total_events: 3324, pct_delayed_over_2h: 0, pct_delayed_over_24h: 0 },
      event_ad_sets: [{ ad_set_id: "1", ad_set_name: "[IG] Envolvimento IG 365D [LE]", spend_amount: 0, event_use: "Optimization" }],
    },
    {
      event_name: "Purchase",
      event_match_quality: { composite_score: 9.3 },
      event_coverage: { percentage: 100 },
      dedupe_key_feedback: [
        { dedupe_key: "event_id", browser_events_with_dedupe_key: { percentage: 100 }, server_events_with_dedupe_key: { percentage: 100 }, overall_browser_coverage_from_dedupe_key: { percentage: 99.57 } },
        { dedupe_key: "fbp", browser_events_with_dedupe_key: { percentage: 100 }, server_events_with_dedupe_key: { percentage: 98.41 } },
      ],
      event_delay: { total_events: 223, pct_delayed_over_24h: 0 },
      event_ad_sets: [{ ad_set_id: "2", ad_set_name: "05 [FB-IG] [AUTO] [PF] Advantage+", spend_amount: "812.37", event_use: "Optimization" }],
    },
  ],
};

describe("parseDatasetQuality", () => {
  it("lê eventos, diagnósticos, deduplicação, atraso e conjuntos (gasto em texto também)", () => {
    const events = parseDatasetQuality(REAL)!;
    expect(events).toHaveLength(2);
    const [lead, purchase] = events;
    expect(lead.diagnostics[0]).toMatchObject({ name: "Send valid IP addresses", percentage: 100, affected: 436, total: 436 });
    expect(lead.coverage).toBeNull();
    expect(lead.dedupe).toBeNull();
    expect(lead.delay).toEqual({ total: 3324, over24hShare: 0 });
    expect(purchase).toMatchObject({ emq: 9.3, coverage: { percentage: 100, goal: null }, dedupe: { browser: 100, server: 100 } });
    expect(purchase.adSets[0]).toEqual({ id: "2", name: "05 [FB-IG] [AUTO] [PF] Advantage+", spend: 812.37, use: "Optimization" });
  });

  it("resposta {} (sem acesso ao conjunto de dados): null", () => {
    expect(parseDatasetQuality({})).toBeNull();
    expect(parseDatasetQuality(null)).toBeNull();
    expect(parseDatasetQuality({ web: [] })).toEqual([]);
  });

  it("deduplicação sem a chave event_id: 0% nos dois lados", () => {
    const [e] = parseDatasetQuality({ web: [{ event_name: "Lead", dedupe_key_feedback: [{ dedupe_key: "fbp", browser_events_with_dedupe_key: { percentage: 100 } }] }] })!;
    expect(e.dedupe).toEqual({ browser: 0, server: 0 });
  });
});

describe("A1 · pixel parado", () => {
  const events = [ev({ name: "Lead", adSets: optimizing })];

  it("sem disparo há mais de 24 h, com conjunto otimizando e gastando: problema", () => {
    const [a] = run(pixel({ lastFiredTime: hoursAgo(30), events }));
    expect(a).toMatchObject({ rule: "A1_pixel_stale", severity: "high", pixelId: "972201684887228", event: "Lead" });
    expect(a.details).toMatchObject({ hours: 30, adSets: 1, spend: 520.4, pixelName: "Lipe Daily - Hotmart" });
    const t = describeAlert(view(a));
    expect(t.title).toBe('Pixel "Lipe Daily - Hotmart" parado');
    expect(t.what).toContain("não dispara há 30 horas");
    expect(t.what).toMatch(/1 conjunto que otimiza por ele \(\[LEADS\] Aula\) tem R\$\s520,40 de gasto recente\./);
  });

  it("disparou há 23 h: nada", () => {
    expect(rules(run(pixel({ lastFiredTime: hoursAgo(23), events })))).toEqual([]);
  });

  it("parado, mas sem conjunto gastando (ou o evento não é de otimização): nada", () => {
    expect(run(pixel({ lastFiredTime: hoursAgo(72), events: [ev({ name: "Lead", adSets: [{ ...optimizing[0], spend: 0 }] })] }))).toEqual([]);
    expect(run(pixel({ lastFiredTime: hoursAgo(72), events: [ev({ name: "Lead", adSets: [{ ...optimizing[0], use: "Reporting" }] })] }))).toEqual([]);
  });

  it("nunca disparou: horas nulas e o texto diz isso", () => {
    const [a] = run(pixel({ lastFiredTime: null, events }));
    expect(a.details.hours).toBeNull();
    expect(a.since).toBe(TODAY);
    expect(describeAlert(view(a)).what).toContain("nunca disparou");
  });
});

describe("A4 · diagnósticos da Meta", () => {
  it("o caso real: IP inválido em 436 de 436 Leads, traduzido com a % e a solução", () => {
    const events = parseDatasetQuality(REAL)!;
    events[0].adSets = optimizing; // o conjunto de Lead gastando
    const out = run(pixel({ events }));
    const a = out.find((x) => x.rule === "A4_meta_diagnostic")!;
    expect(a).toMatchObject({ severity: "high", event: "Lead" });
    const t = describeAlert(view(a));
    expect(t.title).toBe("Aviso da Meta no Lead: IP inválido ou de exemplo enviado pelo servidor");
    expect(t.what).toContain("IP inválido ou de exemplo enviado pelo servidor (100%, 436 de 436 eventos)");
    expect(t.todo).toMatch(/^Envie no evento do servidor o IP real/);
    expect(t.todo.split(". ").length).toBe(1);
  });

  it("evento que não otimiza nenhum conjunto com gasto: para melhorar", () => {
    const [a] = run(pixel({ events: parseDatasetQuality(REAL)!.slice(0, 1) }));
    expect(a).toMatchObject({ rule: "A4_meta_diagnostic", severity: "low" });
  });

  it("menos da metade afetada num evento de otimização: atenção", () => {
    const d = { name: "Send valid IP addresses", description: "", solution: "", percentage: 20, affected: 20, total: 100 };
    const [a] = run(pixel({ events: [ev({ name: "Lead", adSets: optimizing, diagnostics: [d] })] }));
    expect(a.severity).toBe("medium");
  });

  it("traduz os conhecidos (inglês ou português) e mantém o texto da Meta nos outros, solução em uma frase", () => {
    expect(translateDiagnostic({ name: "Atualize seus endereços IP da API de Conversões para o formato IPv6", description: "", solution: "" })).toMatchObject({ title: "IPv4 enviado no lugar do IPv6", known: true });
    expect(translateDiagnostic({ name: "Send fbc parameter", description: "", solution: "" }).title).toBe("Identificador de clique (fbc) faltando");
    const unknown = translateDiagnostic({ name: "Algo novo da Meta", description: "", solution: "Faça A. Depois faça B." });
    expect(unknown).toEqual({ title: "Algo novo da Meta", solution: "Faça A.", known: false });
    expect(firstSentence("Sem ponto final")).toBe("Sem ponto final");
  });

  it("vários avisos no mesmo evento: um alerta só, com a lista", () => {
    const ds = [
      { name: "Send valid IP addresses", description: "", solution: "", percentage: 100, affected: 10, total: 10 },
      { name: "Placeholder email", description: "", solution: "", percentage: 40, affected: 4, total: 10 },
    ];
    const out = run(pixel({ events: [ev({ name: "Lead", diagnostics: ds })] }));
    expect(out).toHaveLength(1);
    expect(describeAlert(view(out[0])).title).toBe("2 avisos da Meta no Lead");
  });
});

describe("A5 · qualidade do evento de otimização", () => {
  it("EMQ abaixo de 6: atenção", () => {
    const [a] = run(pixel({ events: [ev({ name: "Purchase", emq: 5.4, adSets: optimizing })] }));
    expect(a).toMatchObject({ rule: "A5_emq_low", severity: "medium", event: "Purchase" });
    expect(describeAlert(view(a)).title).toBe("Correspondência baixa no Purchase (5,4 de 10)");
    expect(run(pixel({ events: [ev({ name: "Purchase", emq: 6, adSets: optimizing })] }))).toEqual([]);
  });

  it("deduplicação: servidor sem event_id", () => {
    const [a] = run(pixel({ events: [ev({ name: "Purchase", dedupe: { browser: 100, server: 35 }, adSets: optimizing })] }));
    expect(a).toMatchObject({ rule: "A5_dedupe_missing", severity: "medium" });
    expect(describeAlert(view(a)).what).toContain("100% dos eventos Purchase do navegador e 35% dos do servidor");
    expect(run(pixel({ events: [ev({ name: "Purchase", dedupe: { browser: 100, server: 95 }, adSets: optimizing })] }))).toEqual([]);
  });

  it("cobertura do servidor abaixo da meta da Meta: para melhorar", () => {
    const [a] = run(pixel({ events: [ev({ name: "Lead", coverage: { percentage: 60, goal: 75 }, adSets: optimizing })] }));
    expect(a).toMatchObject({ rule: "A5_coverage_low", severity: "low" });
    expect(describeAlert(view(a)).what).toContain("60%");
    // sem meta informada, ou na meta: nada
    expect(run(pixel({ events: [ev({ name: "Lead", coverage: { percentage: 60, goal: null }, adSets: optimizing })] }))).toEqual([]);
    expect(run(pixel({ events: [ev({ name: "Lead", coverage: { percentage: 75, goal: 75 }, adSets: optimizing })] }))).toEqual([]);
  });

  it("mais de 10% com atraso acima de 24 h: atenção", () => {
    const [a] = run(pixel({ events: [ev({ name: "Purchase", delay: { total: 500, over24hShare: 18 }, adSets: optimizing })] }));
    expect(a).toMatchObject({ rule: "A5_delay_high", severity: "medium" });
    expect(run(pixel({ events: [ev({ name: "Purchase", delay: { total: 500, over24hShare: 10 }, adSets: optimizing })] }))).toEqual([]);
  });

  it("só nos eventos que otimizam conjuntos com gasto", () => {
    const bad = { emq: 3, dedupe: { browser: 0, server: 0 }, coverage: { percentage: 10, goal: 75 }, delay: { total: 100, over24hShare: 90 } };
    expect(run(pixel({ events: [ev({ name: "PageView", ...bad })] }))).toEqual([]);
    expect(rules(run(pixel({ events: [ev({ name: "Purchase", ...bad, adSets: optimizing })] })))).toEqual(["A5_coverage_low", "A5_dedupe_missing", "A5_delay_high", "A5_emq_low"]);
  });
});

describe("sem acesso ao pixel (A0)", () => {
  const none = (sets: { id: string; name: string }[]) => pixel({ access: "none", optimizingAdSets: sets, events: [] });

  it("conta otimizando pelo pixel e sem acesso: informação com o pedido e o passo a passo", () => {
    const [a] = run(none([{ id: "s1", name: "[LEADS] Aula" }]));
    expect(a).toMatchObject({ rule: "A0_no_access", severity: "low", pixelId: "972201684887228", event: null });
    expect(isInfoRule(a.rule)).toBe(true);
    const t = describeAlert(view(a));
    expect(t.what).toBe('Não conseguimos ler o pixel "Lipe Daily - Hotmart". Peça ao dono do BM para dar acesso ao conjunto de dados para Vyzualize System User.');
    expect(t.impact).toContain('BM "Felipe"');
    expect(t.todo).toContain("Conjuntos de dados");
    expect(t.todo).toContain("Atribuir pessoas");
  });

  it("sem conjunto ativo otimizando pelo pixel: nada (pixel esquecido não incomoda)", () => {
    expect(run(none([]))).toEqual([]);
  });

  it("as regras B e A não são informação", () => {
    expect(isInfoRule("A1_pixel_stale")).toBe(false);
    expect(isInfoRule("B1_no_results")).toBe(false);
  });
});

describe("reconcile com a camada A", () => {
  it("o mesmo pixel e evento continua aberto; outro evento é novo; o que parou resolve", () => {
    const events = [ev({ name: "Purchase", emq: 4, adSets: optimizing }), ev({ name: "Lead", emq: 4, adSets: optimizing })];
    const fired = run(pixel({ events }));
    const open = [
      { id: "1", rule: "A5_emq_low" as const, accountId: "acc", campaignId: null, pixelId: "972201684887228", event: "Purchase" },
      { id: "2", rule: "A1_pixel_stale" as const, accountId: "acc", campaignId: null, pixelId: "972201684887228", event: "Purchase" },
    ];
    const plan = reconcile(open, fired, ["acc"]);
    expect(plan.touch.map((t) => t.id)).toEqual(["1"]);
    expect(plan.insert.map((a) => a.event)).toEqual(["Lead"]);
    expect(plan.resolve).toEqual(["2"]);
  });
});
