// Gráfico de razão por dia ("Custo por conversão × alvo"): dia sem denominador fica em branco.

import { describe, expect, it } from "vitest";
import { gappedSeries } from "./compute";
import type { DayRow } from "./source";

const day = (ago: number, spend: number, conversions: number, leads = 0) => ({ ago, spend, conversions, leads, impressions: 1000, clicks: 10, revenue: 0, qualified: 0, visits: 0, calls: 0, sessions: 0, views: 0, byPlatform: {}, maturing: false }) as DayRow;

describe("série com buraco nas razões", () => {
  it("custo por conversão: dia sem conversão é NaN (em branco), nunca R$ 0", () => {
    const v = gappedSeries([day(3, 100, 2), day(2, 80, 0), day(1, 90, 3)], "cpa");
    expect(v[0]).toBe(50);
    expect(Number.isNaN(v[1])).toBe(true);
    expect(v[2]).toBe(30);
  });
  it("custo por lead: dia sem lead em branco", () => {
    expect(Number.isNaN(gappedSeries([day(1, 100, 0, 0)], "cpl")[0])).toBe(true);
  });
  it("métrica que não é razão: o valor do dia, zero inclusive", () => {
    expect(gappedSeries([day(1, 0, 0)], "spend")).toEqual([0]);
  });
});
