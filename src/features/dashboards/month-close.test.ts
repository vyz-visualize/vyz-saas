// "Onde o mês fecha": a projeção pelo ritmo recente, nunca abaixo do feito + o mínimo plausível.

import { describe, expect, it } from "vitest";
import type { DayRow } from "@/features/metrics/source";
import { monthClose } from "./skins/insights";

/** Série do mais antigo ao mais recente; o último dia é ontem (ago 1). */
const rowsOf = (values: number[]) => values.map((revenue, i) => ({ ago: values.length - i, revenue }) as DayRow);
const revenue = (d: DayRow) => d.revenue;
// 9 de dezembro: dados até o dia 8, faltam 23 dias
const dec9 = { day: 9, daysInMonth: 31 };

// receita por dia de 09/11 a 08/12 (subida, queda e platô de ~R$ 850/dia), a do card que subestimava
const REAL = [2267.1, 2885.4, 2110.65, 2473.2, 1099.2, 755.7, 755.7, 1648.8, 1648.8, 1854.9, 1854.9, 1134.42, 1030.5, 1442.7, 343.5, 824.4, 618.3, 618.3, 824.4, 480.9, 755.7, 961.8, 1305.3, 722.22, 893.1, 893.1, 961.8, 824.4, 687, 961.8];

describe("onde o mês fecha", () => {
  it("depois de uma queda, segue o ritmo recente em vez de levar a reta até zero", () => {
    const mc = monthClose(rowsOf(REAL), revenue, dec9)!;
    const done = mc.done.at(-1)!;
    expect(done).toBeCloseTo(7248.72, 2);
    expect(mc.left).toBe(23);
    // ~R$ 850/dia nos 23 dias que faltam
    expect(mc.total).toBeGreaterThan(25_000);
    expect(mc.total).toBeLessThan(29_000);
    // a faixa não começa no que já foi feito nem passa do triplo
    expect(mc.totalLo).toBeGreaterThan(done + 23 * 600);
    expect(mc.totalHi - mc.totalLo).toBeLessThan(10_000);
  });

  it("nunca abaixo do feito + o mínimo plausível dos dias que faltam (10º percentil dos últimos 28 dias)", () => {
    // queda forte no fim: o ritmo dos últimos 7 dias fica abaixo de quase todo o histórico
    const values = [...Array.from({ length: 23 }, () => 1000), 100, 100, 100, 100, 100, 100, 100];
    const mc = monthClose(rowsOf(values), revenue, dec9)!;
    const sorted = values.slice(-28).sort((a, b) => a - b);
    const floor = mc.done.at(-1)! + 23 * sorted[Math.floor(27 * 0.1)];
    expect(mc.total).toBeGreaterThanOrEqual(floor - 1e-6);
    expect(mc.totalLo).toBeGreaterThanOrEqual(floor - 1e-6);
    expect(mc.totalHi).toBeGreaterThanOrEqual(mc.total);
  });

  it("ritmo constante: fecha no feito + ritmo × dias, com faixa estreita", () => {
    const mc = monthClose(rowsOf(Array.from({ length: 30 }, () => 500)), revenue, dec9)!;
    expect(mc.total).toBeCloseTo(8 * 500 + 23 * 500, 6);
    expect(mc.totalLo).toBeCloseTo(mc.total, 6);
    expect(mc.totalHi).toBeCloseTo(mc.total, 6);
  });

  it("o acumulado previsto só sobe e a faixa contém a previsão a cada dia", () => {
    const mc = monthClose(rowsOf(REAL), revenue, dec9)!;
    mc.future.forEach((v, i) => {
      if (i > 0) expect(v).toBeGreaterThanOrEqual(mc.future[i - 1]);
      expect(mc.lo[i]).toBeLessThanOrEqual(v + 1e-9);
      expect(mc.hi[i]).toBeGreaterThanOrEqual(v - 1e-9);
    });
  });
});
