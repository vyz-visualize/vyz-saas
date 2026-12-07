import { describe, expect, it } from "vitest";
import { progressAt } from "./DashboardLoading";

describe("barra de progresso da espera do dashboard", () => {
  it("só anda para a frente e nunca chega ao fim sozinha", () => {
    let last = -1;
    for (let s = 0; s <= 120; s += 0.5) {
      const p = progressAt(s);
      expect(p).toBeGreaterThanOrEqual(last);
      expect(p).toBeLessThanOrEqual(94);
      last = p;
    }
    expect(progressAt(0)).toBe(0);
    expect(progressAt(120)).toBe(94);
  });

  it("anda rápido no começo: passa da metade em dois segundos", () => {
    expect(progressAt(2)).toBeGreaterThan(50);
  });
});
