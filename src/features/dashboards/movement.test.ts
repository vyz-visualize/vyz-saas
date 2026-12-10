// A variação em palavras pelo sentido da métrica: o custo que caiu é "mais barato", nunca "subiu".

import { describe, expect, it } from "vitest";
import { metric, type MetricId } from "@/features/metrics/definitions";
import { objectiveMismatch } from "@/features/onboarding/objective";
import { movement } from "./skins/movement";

const of = (id: MetricId, cur: number, prev: number) => movement(cur, prev, metric(id, "ecommerce"));

describe("variação em palavras", () => {
  it("custo por venda que caiu (R$ 221,94 → R$ 96,97) é mais barato e bom", () => {
    expect(of("cpa", 96.97, 221.94)).toEqual({ text: "56,3% mais barato", good: true });
  });

  it("custo por venda que subiu é mais caro e ruim", () => {
    expect(of("cpa", 221.94, 96.97)).toEqual({ text: "128,9% mais caro", good: false });
  });

  it.each(["cpc", "cpm", "cpl", "cplq"] as const)("%s: cair é mais barato (bom), subir é mais caro (ruim)", (id) => {
    expect(of(id, 8, 10)).toEqual({ text: "20,0% mais barato", good: true });
    expect(of(id, 12, 10)).toEqual({ text: "20,0% mais caro", good: false });
  });

  it("receita e vendas: a mais (bom) e a menos (ruim)", () => {
    expect(of("revenue", 10_376.67, 11_945.93)).toEqual({ text: "13,1% a menos", good: false });
    expect(of("revenue", 11_945.93, 10_376.67)).toEqual({ text: "15,1% a mais", good: true });
    expect(of("conversions", 101, 49)).toEqual({ text: "106,1% a mais", good: true });
    expect(of("conversions", 49, 101)).toEqual({ text: "51,5% a menos", good: false });
  });

  it("investimento: a mais / a menos, sem juízo", () => {
    expect(of("spend", 9794, 10_400)).toEqual({ text: "5,8% a menos", good: null });
    expect(of("spend", 10_400, 9794)).toEqual({ text: "6,2% a mais", good: null });
  });

  it("ROAS e taxas: subiu (bom) e caiu (ruim)", () => {
    expect(of("roas", 1.06, 0.53)).toEqual({ text: "subiu 100,0%", good: true });
    expect(of("roas", 0.53, 1.06)).toEqual({ text: "caiu 50,0%", good: false });
    expect(of("ctr", 0.02, 0.025)).toEqual({ text: "caiu 20,0%", good: false });
  });

  it("sem base no anterior: vazio; sem mudança: igual", () => {
    expect(of("cpa", 50, 0)).toEqual({ text: "", good: null });
    expect(of("revenue", 100, 100)).toEqual({ text: "igual", good: null });
  });
});


describe("objetivo que não bate com as campanhas (novo dashboard)", () => {
  it("leads com tudo em vendas: sugere Vender online", () => {
    const m = objectiveMismatch("leads", { sales: 9000, leads: 0, reach: 1000 })!;
    expect(m).toMatchObject({ goal: "sales", suggested: "ecommerce" });
    expect(m.text).toBe("Suas campanhas dos últimos 30 dias são de vendas (90% do investimento). Quer usar Vender online?");
  });
  it("vendas com tudo em leads: sugere Gerar leads", () => {
    expect(objectiveMismatch("ecommerce", { sales: 0, leads: 5000, reach: 0 })).toMatchObject({ goal: "leads", suggested: "leads" });
  });
  it("bate, mistura ou sem dados: sem aviso", () => {
    expect(objectiveMismatch("ecommerce", { sales: 9000, leads: 0, reach: 0 })).toBeNull();
    expect(objectiveMismatch("leads", { sales: 5000, leads: 5000, reach: 0 })).toBeNull();
    expect(objectiveMismatch("leads", { sales: 0, leads: 0, reach: 0 })).toBeNull();
    expect(objectiveMismatch("leads", null)).toBeNull();
  });
});
