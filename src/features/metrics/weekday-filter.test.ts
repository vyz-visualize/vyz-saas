import { describe, expect, it } from "vitest";
import { filterSearch, hasFilters, NO_FILTERS, parseFilters, removeFilter, weekdayOfDate, type DashFilters } from "@/features/analytics/filters";
import { datasetFor, DEFAULT_SETTINGS } from "@/features/dashboards/data";
import { addDays } from "@/features/sync/dates";
import { yTicks } from "@/components/charts/axis";
import { currentTotals } from "./compute";
import { filterDataset } from "./filter-dataset";
import type { Dataset } from "./source";

const TODAY = "2026-10-30";
const spec = { name: "Dashboard de teste", client: "Cliente", settings: DEFAULT_SETTINGS };
const ds = datasetFor({ templateId: "noturno-ecommerce", ...spec }, 30);
const f = (o: Partial<DashFilters>): DashFilters => ({ ...NO_FILTERS, ...o });
const dateOf = (ago: number) => addDays(TODAY, -ago);

describe("filtro de dia da semana na URL", () => {
  it("lê e escreve ?dia=ter, e sai da URL quando volta para todos", () => {
    expect(parseFilters(new URLSearchParams("dia=ter")).weekday).toBe(2);
    expect(parseFilters(new URLSearchParams("dia=xyz")).weekday ?? null).toBeNull();
    expect(filterSearch("?periodo=30d", f({ weekday: 2 }))).toBe("?periodo=30d&dia=ter");
    expect(filterSearch("?periodo=30d&dia=ter&campanha=c1", f({ weekday: null }))).toBe("?periodo=30d");
    expect(hasFilters(f({ weekday: 0 }))).toBe(true);
    expect(removeFilter(f({ weekday: 3 }), "weekday").weekday).toBeNull();
  });

  it("campanha de volta para Todas: o ?campanha= sai da URL", () => {
    expect(filterSearch("?periodo=7d&campanha=c1", f({}))).toBe("?periodo=7d");
  });
});

describe("dia da semana recorta a página inteira", () => {
  it("cards e linhas só com o dia escolhido: os totais são a soma desses dias", () => {
    const out = filterDataset(ds, f({ weekday: 2 }), { today: TODAY });
    expect(out.active).toBe(true);
    expect(out.ds.current.length).toBeGreaterThan(0);
    for (const d of out.ds.current) expect(weekdayOfDate(dateOf(d.ago))).toBe(2);
    for (const d of out.ds.previous) expect(weekdayOfDate(dateOf(d.ago))).toBe(2);
    const tue = ds.current.filter((d) => weekdayOfDate(dateOf(d.ago)) === 2);
    expect(currentTotals(out.ds).conversions).toBeCloseTo(tue.reduce((a, d) => a + d.conversions, 0), 6);
    // o gráfico por dia também fica só com as terças
    for (const d of out.chart.current) expect(weekdayOfDate(dateOf(d.ago))).toBe(2);
  });

  it("dados reais (dia a dia por campanha): campanha + dia da semana fecha com a campanha", () => {
    // um dataset real tem o dia a dia de cada campanha: aqui, metade das vendas do dia é da campanha
    const full = [...ds.current].sort((a, b) => b.ago - a.ago);
    const real: Dataset = {
      ...ds,
      spec: { ...ds.spec, seed: "warehouse" },
      campaigns: ds.campaigns.map((c, i) => ({ ...c, daily: { spend: full.map((d) => (i === 0 ? d.spend / 2 : 0)), conversions: full.map((d) => (i === 0 ? d.conversions / 2 : 0)) } })),
    };
    const id = real.campaigns[0].id;
    const out = filterDataset(real, f({ campaigns: [id], weekday: 2 }), { today: TODAY });
    const tue = full.filter((d) => weekdayOfDate(dateOf(d.ago)) === 2);
    expect(currentTotals(out.ds).conversions).toBeCloseTo(tue.reduce((a, d) => a + d.conversions / 2, 0), 6);
  });
});

describe("eixo Y de contagem", () => {
  it("valores pequenos e inteiros: passo inteiro, sem número repetido", () => {
    const { ticks } = yTicks(0, 2, 200, 36, true);
    expect(ticks.every((t) => Number.isInteger(t))).toBe(true);
    expect(new Set(ticks).size).toBe(ticks.length);
  });
});
