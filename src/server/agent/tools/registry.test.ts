import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AGENT_TOOLS, executeAgentTool } from "./registry";
import type { ToolContext } from "./types";

function createRecordingDb(rowsByTable: Record<string, unknown[]>) {
  const filters: { table: string; col: string; val: unknown }[] = [];
  const makeQuery = (table: string) => {
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (col: string, val: unknown) => {
        filters.push({ table, col, val });
        return q;
      },
      in: () => q,
      is: () => q,
      gte: () => q,
      lte: () => q,
      order: () => q,
      limit: () => Promise.resolve({ data: rowsByTable[table] ?? [], error: null }),
    };
    return q;
  };
  return {
    db: { from: (table: string) => makeQuery(table) } as unknown as ToolContext["db"],
    filters,
  };
}

describe("catálogo de ferramentas do agente (isolamento e validação)", () => {
  it("expõe as 10 ferramentas de leitura previstas", () => {
    expect(AGENT_TOOLS.map((t) => t.name)).toEqual([
      "listar_dashboards_e_contas",
      "totais_periodo",
      "campanhas_ranking",
      "serie_diaria",
      "anuncios_criativos",
      "segmentacoes",
      "termos_de_busca",
      "alertas_rastreamento",
      "insights_automaticos",
      "metas_do_dashboard",
    ]);
  });

  it("rejeita ferramenta desconhecida e parâmetros inválidos", async () => {
    const { db } = createRecordingDb({});
    const ctx: ToolContext = { db, workspaceId: "ws-trusted", userId: "u1", timezone: "America/Sao_Paulo", today: "2026-12-19" };

    const unknown = await executeAgentTool("drop_table", {}, ctx);
    expect(unknown.ok).toBe(false);

    const invalid = await executeAgentTool("totais_periodo", { de: "data-invalida" }, ctx);
    expect(invalid.ok).toBe(false);
  });

  it("sempre filtra pelo workspaceId confiável da sessão (ignora qualquer tentativa na entrada)", async () => {
    const { db, filters } = createRecordingDb({
      dashboards: [{ id: "d1", name: "Dash A", client_name: "Cliente A", project_id: "p1", template_id: "t1", period: "30d", custom_days: 30 }],
      ad_accounts: [{ id: "a1", name: "Conta Meta", platform_id: "meta", currency: "BRL", project_id: "p1", is_enabled: true }],
    });
    const ctx: ToolContext = { db, workspaceId: "ws-confiavel", userId: "u1", timezone: "America/Sao_Paulo", today: "2026-12-19" };

    const res = await executeAgentTool("listar_dashboards_e_contas", { workspace_id: "ws-atacante" }, ctx);
    expect(res.ok).toBe(true);
    const wsFilters = filters.filter((f) => f.col === "workspace_id");
    expect(wsFilters.length).toBeGreaterThanOrEqual(2);
    for (const f of wsFilters) expect(f.val).toBe("ws-confiavel");
  });

  it("respeita hideSpend ocultando gasto, ROAS e CPA nos totais", async () => {
    const { db } = createRecordingDb({
      ad_accounts: [{ id: "a1" }],
      insights_account_daily: [{ date: "2026-12-18", spend: 500, impressions: 10000, clicks: 200, conversions: 10, conversion_value: 2500, reach: 8000 }],
    });
    const ctx: ToolContext = { db, workspaceId: "ws-1", userId: "u1", timezone: "America/Sao_Paulo", today: "2026-12-19", hideSpend: true };

    const res = await executeAgentTool("totais_periodo", { de: "2026-12-18", ate: "2026-12-18", comparar_com: "nenhum" }, ctx);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const current = (res.data as { current: Record<string, unknown> }).current;
      expect(current.spend).toBeUndefined();
      expect(current.roas).toBeUndefined();
      expect(current.cpa).toBeUndefined();
      expect(current.conversions).toBe(10);
    }
  });
});
