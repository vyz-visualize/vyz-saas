import { describe, expect, it } from "vitest";
import {
  computeGoalProgress,
  consolidateGroupUnits,
  filterAnnotations,
  filterGoals,
  rankGroupUnits,
  type DashboardAnnotationDTO,
  type DashboardGoalDTO,
  type UnitPerformance,
} from "./logic";

describe("Portal do Cliente — Anotações e Marcos", () => {
  const annotations: DashboardAnnotationDTO[] = [
    { id: "1", dashboardId: "d1", eventDate: "2026-12-10", title: "Lançamento Black", note: "", category: "campaign", visibleToClient: true, createdAt: "2026-12-10T10:00:00Z" },
    { id: "2", dashboardId: "d1", eventDate: "2026-12-20", title: "Ajuste interno de lance", note: "Só agência", category: "budget", visibleToClient: false, createdAt: "2026-12-20T10:00:00Z" },
    { id: "3", dashboardId: "d1", eventDate: "2026-12-18", title: "Novos criativos Reels", note: "", category: "creative", visibleToClient: true, createdAt: "2026-12-18T10:00:00Z" },
  ];

  it("ordena cronologicamente (mais recente primeiro) e oculta anotações internas no modo cliente", () => {
    const agency = filterAnnotations(annotations, { clientOnly: false });
    expect(agency.map((a) => a.id)).toEqual(["2", "3", "1"]);

    const client = filterAnnotations(annotations, { clientOnly: true });
    expect(client.map((a) => a.id)).toEqual(["3", "1"]);
  });
});

describe("Portal do Cliente — Metas Compartilhadas", () => {
  it("calcula % atingido para métricas onde maior é melhor (leads, receita, ROAS)", () => {
    const hit = computeGoalProgress({ metric: "leads", targetValue: 100 }, 120);
    expect(hit.percent).toBe(120);
    expect(hit.barPercent).toBe(100);
    expect(hit.status).toBe("achieved");
    expect(hit.statusLabel).toBe("Meta batida");

    const onTrack = computeGoalProgress({ metric: "roas", targetValue: 4 }, 3.2);
    expect(onTrack.percent).toBe(80);
    expect(onTrack.status).toBe("on_track");

    const behind = computeGoalProgress({ metric: "revenue", targetValue: 50000 }, 20000);
    expect(behind.percent).toBe(40);
    expect(behind.status).toBe("behind");
  });

  it("calcula % atingido corretamente para CPA (menor é melhor)", () => {
    const achieved = computeGoalProgress({ metric: "cpa", targetValue: 30 }, 25);
    expect(achieved.status).toBe("achieved");
    expect(achieved.percent).toBe(120);

    const behind = computeGoalProgress({ metric: "cpa", targetValue: 30 }, 60);
    expect(behind.status).toBe("behind");
    expect(behind.percent).toBe(50);
  });

  it("filtra metas visíveis para o cliente", () => {
    const goals: DashboardGoalDTO[] = [
      { id: "g1", dashboardId: "d1", metric: "leads", label: "Leads do mês", targetValue: 200, period: "monthly", visibleToClient: true, createdAt: "2026-12-01" },
      { id: "g2", dashboardId: "d1", metric: "spend", label: "Teto interno", targetValue: 10000, period: "monthly", visibleToClient: false, createdAt: "2026-12-01" },
    ];
    expect(filterGoals(goals, { clientOnly: true }).map((g) => g.id)).toEqual(["g1"]);
  });
});

describe("Portal do Cliente — Consolidação de Grupos / Franquias", () => {
  const units: UnitPerformance[] = [
    { projectId: "p1", projectName: "Unidade Salvador", color: "#00a", spend: 10000, impressions: 200000, clicks: 4000, conversions: 200, leads: 150, revenue: 50000, ctr: 0.02, cpa: 50, roas: 5 },
    { projectId: "p2", projectName: "Unidade Recife", color: "#0a0", spend: 20000, impressions: 300000, clicks: 3000, conversions: 250, leads: 180, revenue: 40000, ctr: 0.01, cpa: 80, roas: 2 },
  ];

  it("consolida KPIs com médias ponderadas e ranqueia unidades lado a lado", () => {
    const consolidated = consolidateGroupUnits(units);
    expect(consolidated.unitCount).toBe(2);
    expect(consolidated.totalSpend).toBe(30000);
    expect(consolidated.totalRevenue).toBe(90000);
    expect(consolidated.totalConversions).toBe(450);
    expect(consolidated.roas).toBeCloseTo(3, 5);
    expect(consolidated.cpa).toBeCloseTo(30000 / 450, 5);
    expect(consolidated.ctr).toBeCloseTo(7000 / 500000, 5);

    expect(rankGroupUnits(units, "roas").map((u) => u.projectId)).toEqual(["p1", "p2"]);
    expect(rankGroupUnits(units, "spend").map((u) => u.projectId)).toEqual(["p2", "p1"]);
    expect(rankGroupUnits(units, "cpa").map((u) => u.projectId)).toEqual(["p1", "p2"]);
  });
});
