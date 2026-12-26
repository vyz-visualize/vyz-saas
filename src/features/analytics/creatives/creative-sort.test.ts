// Ordenação dos criativos: todas as métricas, direção natural, inversão, sem dado no fim e rótulos pelo objetivo.

import { describe, expect, it } from "vitest";
import { metricsOfCard, metricsOfDataset, metricsOfGallery, naturalDir, sortCreatives, sortOptions, type SortMetrics } from "./creative-sort";

const m = (extra: Partial<SortMetrics>): SortMetrics => ({
  spend: 100,
  impressions: 1000,
  reach: 500,
  frequency: 2,
  clicks: 20,
  results: 4,
  resultLabel: "vendas confirmadas",
  revenue: 400,
  roas: null,
  cpm: null,
  cpc: null,
  ctr: null,
  costPerResult: null,
  thruplays: null,
  hookRate: null,
  p25: null,
  p50: null,
  p75: null,
  p100: null,
  ...extra,
});

type Item = { id: string; m: SortMetrics };
const item = (id: string, extra: Partial<SortMetrics>): Item => ({ id, m: m(extra) });
const ids = (xs: Item[]) => xs.map((x) => x.id);
const read = (x: Item) => x.m;

describe("sortCreatives", () => {
  const list = [
    item("a", { spend: 100, impressions: 10000, clicks: 50, results: 2, revenue: 100 }),
    item("b", { spend: 300, impressions: 5000, clicks: 200, results: 10, revenue: 1500 }),
    item("c", { spend: 200, impressions: 20000, clicks: 100, results: 5, revenue: 300 }),
  ];

  it("investimento, impressões, cliques, resultados, receita e ROAS: maior primeiro", () => {
    expect(ids(sortCreatives(list, read, "spend", "desc"))).toEqual(["b", "c", "a"]);
    expect(ids(sortCreatives(list, read, "impressions", "desc"))).toEqual(["c", "a", "b"]);
    expect(ids(sortCreatives(list, read, "clicks", "desc"))).toEqual(["b", "c", "a"]);
    expect(ids(sortCreatives(list, read, "results", "desc"))).toEqual(["b", "c", "a"]);
    expect(ids(sortCreatives(list, read, "revenue", "desc"))).toEqual(["b", "c", "a"]);
    expect(ids(sortCreatives(list, read, "roas", "desc"))).toEqual(["b", "c", "a"]);
  });

  it("CTR maior primeiro; CPM, CPC e custo por resultado menor primeiro", () => {
    // CTR: a 0,5%, b 4%, c 0,5% (empate mantém a ordem)
    expect(ids(sortCreatives(list, read, "ctr", "desc"))).toEqual(["b", "a", "c"]);
    // CPM: a 10, b 60, c 10
    expect(ids(sortCreatives(list, read, "cpm", "asc"))).toEqual(["a", "c", "b"]);
    // CPC: a 2, b 1,5, c 2
    expect(ids(sortCreatives(list, read, "cpc", "asc"))).toEqual(["b", "a", "c"]);
    // custo por resultado: a 50, b 30, c 40
    expect(ids(sortCreatives(list, read, "costPerResult", "asc"))).toEqual(["b", "c", "a"]);
  });

  it("a direção natural de cada métrica", () => {
    expect(naturalDir("spend")).toBe("desc");
    expect(naturalDir("ctr")).toBe("desc");
    expect(naturalDir("roas")).toBe("desc");
    expect(naturalDir("results")).toBe("desc");
    expect(naturalDir("cpm")).toBe("asc");
    expect(naturalDir("cpc")).toBe("asc");
    expect(naturalDir("costPerResult")).toBe("asc");
  });

  it("inverter a direção", () => {
    expect(ids(sortCreatives(list, read, "spend", "asc"))).toEqual(["a", "c", "b"]);
    expect(ids(sortCreatives(list, read, "cpc", "desc"))).toEqual(["a", "c", "b"]);
  });

  it("sem dado (null ou denominador zero) fica sempre no fim, nas duas direções", () => {
    const xs = [
      item("sem", { clicks: 0, cpc: null, results: 0, costPerResult: null, roas: null, revenue: null }),
      item("caro", { spend: 100, clicks: 10, cpc: 10 }),
      item("barato", { spend: 100, clicks: 100, cpc: 1 }),
    ];
    expect(ids(sortCreatives(xs, read, "cpc", "asc"))).toEqual(["barato", "caro", "sem"]);
    expect(ids(sortCreatives(xs, read, "cpc", "desc"))).toEqual(["caro", "barato", "sem"]);
    expect(ids(sortCreatives(xs, read, "costPerResult", "asc"))).toEqual(["caro", "barato", "sem"]);
    expect(ids(sortCreatives(xs, read, "roas", "desc"))).toEqual(["caro", "barato", "sem"]);
  });

  it("empate mantém a ordem anterior e não mexe na lista original", () => {
    const xs = [item("x", { spend: 10 }), item("y", { spend: 10 }), item("z", { spend: 20 })];
    const copy = [...xs];
    expect(ids(sortCreatives(xs, read, "spend", "desc"))).toEqual(["z", "x", "y"]);
    expect(xs).toEqual(copy);
  });

  it("frequência, alcance, taxa de conversão e métricas de vídeo", () => {
    const xs = [item("a", { frequency: 1.2, reach: 10, results: 1, clicks: 10, hookRate: 0.2 }), item("b", { frequency: 3.5, reach: 90, results: 5, clicks: 10, hookRate: 0.5 })];
    expect(ids(sortCreatives(xs, read, "frequency", "desc"))).toEqual(["b", "a"]);
    expect(ids(sortCreatives(xs, read, "reach", "desc"))).toEqual(["b", "a"]);
    expect(ids(sortCreatives(xs, read, "convRate", "desc"))).toEqual(["b", "a"]);
    expect(ids(sortCreatives(xs, read, "hookRate", "desc"))).toEqual(["b", "a"]);
  });
});

describe("sortOptions", () => {
  it("rótulos seguem o objetivo: vendas confirmadas, leads", () => {
    const vendas = sortOptions([m({})]).map((o) => o.label);
    expect(vendas).toContain("Vendas confirmadas");
    expect(vendas).toContain("Custo por venda confirmada");
    const leads = sortOptions([m({ resultLabel: "leads" })]).map((o) => o.label);
    expect(leads).toContain("Leads");
    expect(leads).toContain("Custo por lead");
  });

  it("traz todas as métricas de performance disponíveis", () => {
    const ids = sortOptions([m({ thruplays: 10, hookRate: 0.3 })]).map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining(["spend", "results", "costPerResult", "ctr", "cpc", "cpm", "impressions", "clicks", "reach", "frequency", "convRate", "revenue", "roas", "thruplays", "hookRate"]));
  });

  it("sem receita, sem Receita nem ROAS; investimento oculto tira as métricas de dinheiro", () => {
    const semReceita = sortOptions([m({ revenue: null, roas: null })]).map((o) => o.id);
    expect(semReceita).not.toContain("revenue");
    expect(semReceita).not.toContain("roas");
    const oculto = sortOptions([m({})], { hideSpend: true }).map((o) => o.id);
    for (const id of ["spend", "cpm", "cpc", "costPerResult", "revenue", "roas"]) expect(oculto).not.toContain(id);
    expect(oculto).toContain("ctr");
  });
});

describe("adaptadores", () => {
  it("conjunto do dashboard: calcula CTR, CPC, CPM e custo por resultado, sem divisão por zero", () => {
    const a = metricsOfDataset({ spend: 50, impressions: 2000, clicks: 40, conversions: 5, frequency: 1.5 }, "Leads");
    expect(a.ctr).toBeCloseTo(0.02);
    expect(a.cpc).toBeCloseTo(1.25);
    expect(a.cpm).toBeCloseTo(25);
    expect(a.costPerResult).toBeCloseTo(10);
    expect(a.resultLabel).toBe("Leads");
    const z = metricsOfDataset({ spend: 50, impressions: 0, clicks: 0, conversions: 0, frequency: 0 }, "Leads");
    expect(z.ctr).toBeNull();
    expect(z.cpc).toBeNull();
    expect(z.cpm).toBeNull();
    expect(z.costPerResult).toBeNull();
  });

  it("galeria: usa os números brutos e só fala em receita quando a campanha tem", () => {
    const g = metricsOfGallery({ spend: 80, value: 200, conversions: 4, roas: 2.5, linkCtr: 0.01, frequency: 2, result: { label: "compras", value: 4 }, costPerResult: 20, hasRevenue: false, hookRate: null, raw: { impressions: 4000, reach: 2000, clicks: 60, linkClicks: 40, cpm: null, cpc: null, thruplays: null, p25: null, p50: null, p75: null, p100: null } });
    expect(g.clicks).toBe(40);
    expect(g.cpm).toBeCloseTo(20);
    expect(g.cpc).toBeCloseTo(2);
    expect(g.revenue).toBeNull();
    expect(g.roas).toBeNull();
  });

  it("card do visual: completa CPM e CPC quando faltam", () => {
    const c = metricsOfCard({ spend: 30, impressions: 3000, reach: null, frequency: null, linkClicks: 15, linkCtr: null, cpc: null, cpm: null, thruplays: null, p25: null, p50: null, p75: null, p100: null, hookRate: null, result: { label: "leads", value: 3 }, costPerResult: null, revenue: null, roas: null });
    expect(c.cpm).toBeCloseTo(10);
    expect(c.cpc).toBeCloseTo(2);
    expect(c.ctr).toBeCloseTo(0.005);
    expect(c.costPerResult).toBeCloseTo(10);
  });
});
