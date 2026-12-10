// Período que já terminou (1–31/10 visto em 10/12): nada de "ontem", maturação nem verba do mês
// medidos fora do período; o período corrente continua como antes.

import { describe, expect, it } from "vitest";
import type { DayRow } from "@/features/metrics/source";
import { monthInView } from "@/features/metrics/targets";
import { lastFullDay, maturingTail, monthClose, pacing, yesterdayVsWeek } from "./skins/insights";

const TODAY = "2026-12-10";
/** Dias de `from` até `to` agos (inclusive), do mais recente ao mais antigo. */
const rows = (from: number, to: number, spend = (ago: number) => 100 + (ago % 5)): DayRow[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ ago: from + i, spend: spend(from + i), conversions: 1, maturing: false }) as DayRow);
// 1–31/10 visto em 10/12: 31/10 é 40 dias atrás
const october = rows(40, 70, (ago) => (ago === 40 ? 500 : 100 + (ago % 5)));
// últimos 30 dias, até ontem
const live = rows(1, 30, (ago) => (ago === 1 ? 500 : 100 + (ago % 5)));
const budget = { monthly: 30_000, spent: 0, day: 10, daysInMonth: 31 };

describe("período que já terminou", () => {
  it("o último dia do período toma o lugar de ontem", () => {
    expect(lastFullDay(october)).toBe(40);
    const c = yesterdayVsWeek(october, (d) => d.spend)!;
    expect(c).toMatchObject({ ago: 40, value: 500, status: "acima" });
  });

  it("sem maturação: o período termina antes dos últimos 3 dias até ontem", () => {
    expect(maturingTail(october, TODAY)).toBe(0);
  });

  it("sem verba do mês nem onde o mês fecha: o período não chega a dezembro", () => {
    const ds = { budget, current: october, previous: rows(71, 101) };
    expect(monthInView(ds)).toBe(false);
    expect(pacing(ds)).toBeNull();
    expect(monthClose(october, (d) => d.spend, budget)).toBeNull();
  });
});

describe("período corrente (até ontem)", () => {
  it("ontem contra a semana, como antes", () => {
    expect(lastFullDay(live)).toBe(1);
    expect(yesterdayVsWeek(live, (d) => d.spend)).toMatchObject({ ago: 1, value: 500, status: "acima" });
  });

  it("os últimos 3 dias até ontem estão em maturação", () => {
    expect(maturingTail(live, TODAY)).toBe(3);
    // período que termina anteontem: só 2 dos 3
    expect(maturingTail(rows(2, 30), TODAY)).toBe(2);
  });

  it("a verba do mês e o ritmo valem", () => {
    const ds = { budget: { ...budget, spent: 900 }, current: live, previous: rows(31, 60) };
    expect(monthInView(ds)).toBe(true);
    expect(pacing(ds)).not.toBeNull();
  });

  it("amostra (com hoje, ago 0): ontem é o dia comparado", () => {
    expect(lastFullDay(rows(0, 29))).toBe(1);
  });
});
