import { describe, expect, it } from "vitest";
import type { PageLayout } from "@/features/templates/types";
import { blockSpec, chartKindsOf, storedChartKind } from "./chart-kind";
import { fixedGrid, normalizeGrid, sameGrid, type PageGrid } from "./model";

const layout: PageLayout = {
  kpis: [],
  widgets: [
    { type: "line", metric: "cpa" },
    { type: "funnel" },
  ],
};

describe("tipo do gráfico de um bloco", () => {
  it("só os blocos de série por dia aceitam trocar", () => {
    expect(chartKindsOf(blockSpec("w0", layout))).toEqual(["line", "bar", "area"]);
    expect(chartKindsOf(blockSpec("c:trend:revenue", layout))).toEqual(["line", "bar", "area"]);
    expect(chartKindsOf(blockSpec("w1", layout))).toEqual([]);
    expect(chartKindsOf(blockSpec("c:rank:products:revenue:desc", layout))).toEqual([]);
    expect(chartKindsOf(blockSpec("kpis", layout))).toEqual([]);
    expect(chartKindsOf(blockSpec("w9", layout))).toEqual([]);
  });

  it("linha é o padrão e não vai para a disposição", () => {
    expect(storedChartKind("line")).toBeUndefined();
    expect(storedChartKind("bar")).toBe("bar");
    expect(storedChartKind("area")).toBe("area");
    expect(storedChartKind("pizza")).toBeUndefined();
    expect(storedChartKind(3)).toBeUndefined();
  });

  it("a disposição guarda o tipo e descarta o que não conhece", () => {
    const raw = [
      { id: "w0", x: 0, y: 0, w: 6, h: 9, chart: "bar" },
      { id: "w1", x: 6, y: 0, w: 6, h: 9, chart: "pizza" },
      { id: "c:trend:revenue", x: 0, y: 9, w: 12, h: 12, chart: "line", title: "Receita" },
    ];
    const g = normalizeGrid(raw, () => true, 0);
    expect(g.find((i) => i.id === "w0")?.chart).toBe("bar");
    expect(g.find((i) => i.id === "w1")).not.toHaveProperty("chart");
    expect(g.find((i) => i.id === "c:trend:revenue")).not.toHaveProperty("chart");
  });

  it("trocar o tipo conta como mudança da disposição", () => {
    const a: PageGrid = [{ id: "w0", x: 0, y: 0, w: 12, h: 9 }];
    expect(sameGrid(a, [{ ...a[0], chart: "bar" }])).toBe(false);
    expect(sameGrid([{ ...a[0], chart: "bar" }], [{ ...a[0], chart: "bar" }])).toBe(true);
  });

  it("fora do Avançado o lugar é o do modelo, mas o tipo escolhido fica", () => {
    const base: PageGrid = [
      { id: "w0", x: 0, y: 0, w: 6, h: 9 },
      { id: "w1", x: 6, y: 0, w: 6, h: 9 },
    ];
    const chosen: PageGrid = [
      { id: "w0", x: 3, y: 4, w: 9, h: 12, chart: "area" },
      { id: "w1", x: 0, y: 0, w: 3, h: 9 },
      { id: "c:trend:revenue", x: 0, y: 30, w: 12, h: 12, title: "Receita", chart: "bar" },
    ];
    const g = fixedGrid(base, chosen, 0);
    expect(g.find((i) => i.id === "w0")).toMatchObject({ x: 0, y: 0, w: 6, h: 9, chart: "area" });
    expect(g.find((i) => i.id === "w1")).not.toHaveProperty("chart");
    expect(g.find((i) => i.id === "c:trend:revenue")).toMatchObject({ title: "Receita", chart: "bar" });
  });
});
