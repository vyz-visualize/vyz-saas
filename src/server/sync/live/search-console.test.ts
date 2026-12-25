import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { formatSearchConsoleSiteName } = await import("@/server/integrations/providers/search-console");
const { GSC_CHANNEL, mapSearchConsoleRows, summarizeSearchConsoleRows } = await import("./search-console");

describe("Google Search Console (mapeamento de SEO)", () => {
  it("formata nomes legíveis para propriedades de domínio e URL", () => {
    expect(formatSearchConsoleSiteName("sc-domain:vyzualize.com.br")).toBe("vyzualize.com.br (Domínio)");
    expect(formatSearchConsoleSiteName("https://www.vyzualize.com.br/")).toBe("www.vyzualize.com.br");
  });

  it("mapeia linhas diárias da Search Analytics API para analytics_daily sem poluir receita do GA4", () => {
    const rows = mapSearchConsoleRows(
      [
        { keys: ["2026-12-20"], clicks: 312, impressions: 8450, ctr: 0.0369, position: 11.4 },
        { keys: ["2026-12-21"], clicks: 400, impressions: 10000, ctr: 0.04, position: 9.2 },
        { keys: ["2026-12-01"], clicks: 99, impressions: 1200, ctr: 0.08, position: 5.0 }, // fora do intervalo
      ],
      { from: "2026-12-18", to: "2026-12-24" },
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      date: "2026-12-20",
      channel: GSC_CHANNEL,
      sessions: 312,
      users: 8450,
      newUsers: 0,
      engagedSessions: 312,
      keyEvents: 0,
      transactions: 0,
      revenue: 0,
    });
    expect(rows[1].sessions).toBe(400);
    expect(rows[1].users).toBe(10000);
  });

  it("calcula resumo agregado com CTR e posição média ponderada por impressões", () => {
    const summary = summarizeSearchConsoleRows([
      { keys: ["2026-12-20"], clicks: 100, impressions: 2000, position: 10 },
      { keys: ["2026-12-21"], clicks: 300, impressions: 6000, position: 6 },
    ]);

    expect(summary.clicks).toBe(400);
    expect(summary.impressions).toBe(8000);
    expect(summary.ctr).toBeCloseTo(0.05, 4);
    expect(summary.avgPosition).toBe(7);
  });
});
