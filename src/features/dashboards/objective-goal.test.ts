// Uma meta de custo só (achado do teste de gestor): a meta "custo por venda máx. R$ 50" de
// "Metas por métrica" alimenta a linha, o card e o texto; o nome é o do objetivo; a escrita
// livre entende a verba e diz o que ficou de fora.

import { describe, expect, it } from "vitest";
import { parseGoalsText } from "./goal-parser";
import { objectiveCostGoal, objectiveCostGoalTitle, objectiveCostMetricGoal, withObjectiveCostGoal, type MetricGoal } from "./goals";
import { toDashboard, type DashboardRow } from "./model";

const cpa50: MetricGoal = { metric: "cpa", value: 5000, direction: "max", period: { kind: "month" } };
const cpm: MetricGoal = { metric: "cpm", value: 650, direction: "max", period: { kind: "month" } };

const row: DashboardRow = {
  id: "0f2b1c1e-5a0e-4a8e-9a55-2d6f3b1f0c01",
  template_id: "noturno-infoproduto",
  name: "TESTE gestor",
  client_name: "Lipe",
  goal_cents: null,
  margin: null,
  monthly_budget_cents: null,
  period: "30d",
  custom_days: 14,
  attribution: "7c1v",
  brand_color: null,
  hide_vyz_brand: false,
  created_at: "2026-12-16T10:00:00Z",
  updated_at: "2026-12-16T10:00:00Z",
};

describe("meta de custo do objetivo", () => {
  it("a de Metas por métrica vale para a linha, mesmo sem goal_cents", () => {
    expect(objectiveCostGoal(0, [cpm, cpa50], "infoproduto")).toBe(5000);
    expect(objectiveCostGoal(6000, [cpa50], "ecommerce")).toBe(5000);
    // sem ela, a de sempre
    expect(objectiveCostGoal(6000, [cpm], "ecommerce")).toBe(6000);
    // "pelo menos" não é meta de custo
    expect(objectiveCostGoal(0, [{ ...cpa50, direction: "min" }], "ecommerce")).toBe(0);
  });

  it("nos perfis de lead, custo por lead também vale; nos de venda, não", () => {
    const cpl = { ...cpa50, metric: "cpl" as const, value: 2000 };
    expect(objectiveCostGoal(0, [cpl], "leads")).toBe(2000);
    expect(objectiveCostGoal(0, [cpl], "ecommerce")).toBe(0);
  });

  it("toDashboard já entrega a meta salva em Metas por métrica (o gráfico ganha a linha)", () => {
    const d = toDashboard({ ...row, metric_goals: [cpa50] }, [], []);
    expect(d.settings.goal).toBe(5000);
    expect(toDashboard(row, [], []).settings.goal).toBe(0);
  });

  it("o campo do topo e a lista andam juntos", () => {
    const set = withObjectiveCostGoal([cpm], 4500, "ecommerce");
    expect(objectiveCostMetricGoal(set, "ecommerce")).toMatchObject({ metric: "cpa", value: 4500, direction: "max" });
    expect(set).toHaveLength(2);
    const changed = withObjectiveCostGoal([cpm, cpa50], 3000, "ecommerce");
    expect(changed.find((g) => g.metric === "cpa")?.value).toBe(3000);
    expect(withObjectiveCostGoal([cpm, cpa50], 0, "ecommerce")).toEqual([cpm]);
  });

  it("o nome é o do objetivo, nunca CPL num dashboard de vendas", () => {
    expect(objectiveCostGoalTitle("ecommerce")).toBe("Meta de custo por venda");
    expect(objectiveCostGoalTitle("infoproduto")).toBe("Meta de custo por venda");
    expect(objectiveCostGoalTitle("leads")).toBe("Meta de custo por lead");
    expect(objectiveCostGoalTitle("saude")).toBe("Meta de custo por agendamento");
    expect(objectiveCostGoalTitle("agencia")).toBe("Meta de CPA médio");
  });
});

describe("escreva a meta: várias partes", () => {
  const TODAY = "2026-12-16";

  it("custo por venda e verba: a verba vai para a Verba mensal", () => {
    const r = parseGoalsText("custo por venda abaixo de 50 reais e verba de 25 mil em dezembro", TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.goals).toEqual([expect.objectContaining({ metric: "cpa", value: 5000, direction: "max" })]);
    expect(r.budget).toBe(2_500_000);
    expect(r.skipped).toEqual([]);
  });

  it("verba de outro mês: avisa que a Verba mensal vale para todo mês", () => {
    const r = parseGoalsText("verba de 30 mil em fevereiro", TODAY);
    expect(r.ok && r.budget).toBe(3_000_000);
    expect(r.ok && r.assumed.join(" ")).toMatch(/fevereiro/);
  });

  it("o que não entendeu fica de fora com aviso, sem perder o resto", () => {
    const r = parseGoalsText("custo por venda abaixo de 50 e manter o cliente feliz", TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.goals).toHaveLength(1);
    expect(r.skipped).toEqual(["“manter o cliente feliz”: não entendi esta parte."]);
  });

  it("parte com métrica e sem valor também é avisada", () => {
    const r = parseGoalsText("500 leads e roas", TODAY);
    expect(r.ok && r.goals.map((g) => g.metric)).toEqual(["leads"]);
    expect(r.ok && r.skipped[0]).toMatch(/^“roas”: não achei o valor/);
  });

  it("decimal com vírgula e trecho sem métrica continuam numa parte só", () => {
    for (const text of ["CPM de 6,50 na primeira semana", "CPL abaixo de 20 reais, esse mês"]) {
      const r = parseGoalsText(text, TODAY);
      expect(r.ok && r.goals).toHaveLength(1);
      expect(r.ok && r.skipped).toEqual([]);
    }
  });

  it("duas metas de volume", () => {
    const r = parseGoalsText("500 leads e 100 vendas em janeiro", TODAY);
    expect(r.ok && r.goals.map((g) => [g.metric, g.value])).toEqual([
      ["leads", 500],
      ["conversions", 100],
    ]);
  });

  it("nada reconhecível: erro, como antes", () => {
    expect(parseGoalsText("quero muito", TODAY).ok).toBe(false);
  });
});
