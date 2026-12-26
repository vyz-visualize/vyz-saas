import { describe, expect, it, vi } from "vitest";
import { handleMcpRequest, MCP_TOOLS } from "./protocol";
import { authenticateMcpBearer, generateMcpToken, hashMcpToken, parseMcpBearer } from "./tokens";

describe("MCP Tokens & Auth", () => {
  it("gera token com prefixo vyz_mcp_ e hash SHA-256 determinístico", () => {
    const t = generateMcpToken();
    expect(t.rawToken.startsWith("vyz_mcp_")).toBe(true);
    expect(t.tokenPrefix).toBe(t.rawToken.slice(0, 16));
    expect(t.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashMcpToken(t.rawToken)).toBe(t.tokenHash);
    expect(parseMcpBearer(`Bearer ${t.rawToken}`)).toBe(t.rawToken);
  });

  it("rejeita cabeçalho ausente, malformado ou token revogado", async () => {
    const t = generateMcpToken();
    const missing = await authenticateMcpBearer(null, async () => null);
    expect(missing).toEqual({ ok: false, reason: "missing" });

    const bad = await authenticateMcpBearer("Bearer wrong_prefix", async () => null);
    expect(bad).toEqual({ ok: false, reason: "invalid" });

    const revoked = await authenticateMcpBearer(`Bearer ${t.rawToken}`, async () => ({
      tokenId: "tok-1",
      workspaceId: "ws-1",
      name: "Claude",
      revokedAt: "2026-12-26T00:00:00Z",
    }));
    expect(revoked).toEqual({ ok: false, reason: "revoked" });

    const valid = await authenticateMcpBearer(`Bearer ${t.rawToken}`, async (hash) => {
      expect(hash).toBe(t.tokenHash);
      return { tokenId: "tok-1", workspaceId: "ws-1", name: "Claude", revokedAt: null };
    });
    expect(valid).toEqual({ ok: true, auth: { tokenId: "tok-1", workspaceId: "ws-1", name: "Claude" } });
  });
});

describe("MCP JSON-RPC 2.0 Protocol", () => {
  const handlers = {
    list_dashboards: vi.fn(async (wsId, args) => ({ workspace_id: wsId, limit: args.limit, dashboards: [] })),
    get_dashboard_kpis: vi.fn(async (wsId, args) => ({ workspace_id: wsId, dashboard_id: args.dashboard_id, days: args.days })),
    list_creatives: vi.fn(async (wsId, args) => ({ workspace_id: wsId, days: args.days, limit: args.limit, creatives: [] })),
    list_alerts: vi.fn(async (wsId, args) => ({ workspace_id: wsId, only_open: args.only_open, alerts: [] })),
  };

  it("responde initialize e tools/list com as 4 ferramentas somente leitura", async () => {
    const init = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize" }, { workspaceId: "ws-123", handlers });
    expect(init && "result" in init).toBe(true);
    if (init && "result" in init) {
      expect((init.result as { serverInfo: { name: string } }).serverInfo.name).toBe("vyzualize-mcp");
    }

    const list = await handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { workspaceId: "ws-123", handlers });
    expect(list && "result" in list).toBe(true);
    if (list && "result" in list) {
      const names = (list.result as { tools: typeof MCP_TOOLS }).tools.map((t) => t.name);
      expect(names).toEqual(["list_dashboards", "get_dashboard_kpis", "list_creatives", "list_alerts"]);
    }
  });

  it("despacha tools/call sempre com o workspaceId autenticado e valida argumentos", async () => {
    const dashId = "11111111-1111-4111-8111-111111111111";
    const res = await handleMcpRequest(
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_dashboard_kpis", arguments: { dashboard_id: dashId, days: 14 } } },
      { workspaceId: "ws-abc", handlers },
    );
    expect(handlers.get_dashboard_kpis).toHaveBeenCalledWith("ws-abc", { dashboard_id: dashId, days: 14 });
    expect(res && "result" in res).toBe(true);

    const invalid = await handleMcpRequest(
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "get_dashboard_kpis", arguments: { dashboard_id: "nao-e-uuid" } } },
      { workspaceId: "ws-abc", handlers },
    );
    expect(invalid && "error" in invalid).toBe(true);
    if (invalid && "error" in invalid) expect(invalid.error.code).toBe(-32602);
  });

  it("retorna null para notifications/initialized", async () => {
    const res = await handleMcpRequest({ jsonrpc: "2.0", method: "notifications/initialized" }, { workspaceId: "ws-abc", handlers });
    expect(res).toBeNull();
  });
});
