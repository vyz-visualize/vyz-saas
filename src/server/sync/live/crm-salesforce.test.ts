// Sincronização do Salesforce: oportunidades (criadas e ganhas no período) e leads viram as
// linhas do crm_daily, pela mesma montagem dos outros CRMs.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CRM_TOTAL } from "@/features/sync/crm";

vi.mock("server-only", () => ({}));
const TOKEN = `00D5g000000LOJA!AQ${"z".repeat(60)}`;
vi.mock("@/server/integrations/tokens", () => ({ getValidAccessToken: async () => `loja.my.salesforce.com|${TOKEN}` }));
vi.mock("@/server/cache/redis", () => ({
  getRedis: () => null,
  cached: (_k: string, _s: number, load: () => unknown) => load(),
  countGoogleAdsOp: vi.fn(),
  googleAdsDailyCap: () => 0,
  metaAccountFromUrl: () => null,
  metaUsagePause: () => ({ pausePlatformSeconds: 0, pauseAccountSeconds: 0 }),
  pauseCalls: vi.fn(),
  requestHash: () => "h",
  secondsToUtcMidnight: () => 0,
}));

const { fetchCrmDataset } = await import("./crm");

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const queries: string[] = [];

beforeEach(() => {
  queries.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      expect(url.host).toBe("loja.my.salesforce.com");
      if (url.searchParams.get("q") === null && url.pathname.includes("/query/01g")) {
        return json({ done: true, records: [{ Id: "006C", Amount: 300, StageName: "Prospecting", IsClosed: false, IsWon: false, CreatedDate: "2026-12-03T12:00:00.000+0000", CloseDate: "2027-01-30" }] });
      }
      const q = url.searchParams.get("q") ?? "";
      queries.push(q);
      if (q.includes("FROM OpportunityStage")) return json({ done: true, records: [{ MasterLabel: "Prospecting", ApiName: "Prospecting", SortOrder: 1 }, { MasterLabel: "Closed Won", ApiName: "Closed Won", SortOrder: 9 }] });
      if (q.includes("FROM Lead")) return json({ done: true, records: [{ CreatedDate: "2026-12-02T15:00:00.000+0000" }, { CreatedDate: "2026-12-03T15:00:00.000+0000" }] });
      if (q.includes("IsWon = true")) return json({ done: true, records: [{ Id: "006A", Amount: 1000, StageName: "Closed Won", IsClosed: true, IsWon: true, CreatedDate: "2026-12-01T10:00:00.000+0000", CloseDate: "2026-12-04" }] });
      if (q.includes("FROM Opportunity")) {
        // primeira página com continuação: o resto vem pelo nextRecordsUrl
        return json({
          done: false,
          nextRecordsUrl: "/services/data/v60.0/query/01gXX-2000",
          records: [{ Id: "006A", Amount: 1000, StageName: "Closed Won", IsClosed: true, IsWon: true, CreatedDate: "2026-12-01T10:00:00.000+0000", CloseDate: "2026-12-04" }, { Id: "006B", Amount: 500, StageName: "Closed Lost", IsClosed: true, IsWon: false, CreatedDate: "2026-12-02T10:00:00.000+0000", CloseDate: "2026-12-03" }],
        });
      }
      return new Response("{}", { status: 404 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("Salesforce na sincronização do CRM", () => {
  it("monta os dias com oportunidades, ganhos, perdas e leads, sem repetir a mesma oportunidade", async () => {
    const ds = await fetchCrmDataset(
      { id: "a1", workspaceId: "w1", connectionId: "c1", platform: "salesforce", externalId: "00D5g000000LOJA", name: "Loja", currency: "BRL", timezone: "America/Sao_Paulo", createdAt: "2026-11-01", isMock: false },
      { from: "2026-12-01", to: "2026-12-05", days: 5 },
    );
    expect(ds.platform).toBe("salesforce");
    const total = ds.daily.filter((d) => d.stage === CRM_TOTAL);
    const sum = (k: "deals" | "won" | "wonValue" | "lost" | "leads") => total.reduce((a, d) => a + d[k], 0);
    expect(sum("deals")).toBe(3);
    expect(sum("won")).toBe(1);
    expect(sum("wonValue")).toBe(1000);
    expect(sum("lost")).toBe(1);
    expect(sum("leads")).toBe(2);
    // a aberta fica na etapa dela, com o valor
    expect(ds.daily.find((d) => d.stage === "Prospecting")).toMatchObject({ deals: 1, value: 300, stageOrder: 1 });
    // as datas vão no SOQL sem aspas, em UTC
    expect(queries.find((q) => q.includes("FROM Opportunity WHERE CreatedDate"))).toMatch(/CreatedDate >= 2026-11-30T00:00:00Z AND CreatedDate <= 2026-12-06T23:59:59Z/);
  });
});
