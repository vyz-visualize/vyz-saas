// Camada A no servidor: o que a verificação faz com as respostas da Meta (pixel com acesso, sem
// acesso ao conjunto de dados, Meta fora do ar) e quais contas ela dá como olhadas.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/integrations/tokens", () => ({ getValidAccessToken: async () => "tok" }));
vi.mock("@/server/integrations/meta-auth", () => ({ metaAuthParams: (t: string) => ({ access_token: t }) }));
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

const { checkWorkspacePixels } = await import("./pixels");

const NOW = new Date("2026-12-16T12:00:00Z");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** O mínimo do cliente do Supabase: toda chamada encadeada devolve as contas. */
function fakeDb(rows: unknown[]) {
  const q: Record<string, unknown> = {};
  for (const m of ["from", "select", "eq", "not", "order"]) q[m] = () => q;
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok);
  return q as never;
}
const account = (id: string, external: string, conn: Partial<{ is_mock: boolean; status: string }> = {}) => ({
  id,
  external_id: external,
  connection_id: `c-${id}`,
  connections: { is_mock: false, status: "active", external_user_name: "Vyzualize System User", ...conn },
});

type Route = (path: string, params: URLSearchParams) => Response | undefined;
let route: Route;
const called: string[] = [];
beforeEach(() => {
  called.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const u = new URL(String(input));
      const path = u.pathname.replace("/v26.0/", "");
      called.push(path);
      return route(path, u.searchParams) ?? json({ error: { message: "not found" } }, 404);
    }),
  );
});

const run = (rows: unknown[]) => checkWorkspacePixels("ws", { db: fakeDb(rows), now: NOW, today: "2026-12-16" });

describe("checkWorkspacePixels", () => {
  it("sem acesso ao conjunto de dados (#270) e conjunto ativo otimizando pelo pixel: informação A0", async () => {
    route = (path) => {
      if (path === "act_1/adspixels") return json({ data: [{ id: "900", name: "Pixel Loja", last_fired_time: "2026-12-16T11:00:00+0000", owner_business: { name: "Loja Ltda" } }] });
      if (path === "dataset_quality") return json({ error: { message: "(#270) Insufficient permissions", code: 270 } }, 400);
      if (path === "act_1/adsets") return json({ data: [{ id: "s1", name: "[LEADS] Aula", promoted_object: { pixel_id: "900", custom_event_type: "LEAD" } }, { id: "s2", name: "Alcance" }] });
    };
    const r = await run([account("a1", "act_1")]);
    expect(r.checked).toEqual(["a1"]);
    expect(r.fired).toHaveLength(1);
    expect(r.fired[0]).toMatchObject({ rule: "A0_no_access", pixelId: "900", accountId: "a1" });
    expect(r.fired[0].details).toMatchObject({ person: "Vyzualize System User", owner: "Loja Ltda", adSets: 1, adSetNames: "[LEADS] Aula", pixelName: "Pixel Loja" });
  });

  it("resposta vazia ({}) também é sem acesso; sem conjunto otimizando, nada", async () => {
    route = (path) => {
      if (path === "act_1/adspixels") return json({ data: [{ id: "900", name: "Pixel antigo" }] });
      if (path === "dataset_quality") return json({});
      if (path === "act_1/adsets") return json({ data: [] });
    };
    const r = await run([account("a1", "act_1")]);
    expect(r.fired).toEqual([]);
    expect(r.checked).toEqual(["a1"]);
  });

  it("com acesso: roda as regras; pixel compartilhado entre duas contas é olhado uma vez", async () => {
    route = (path) => {
      if (path.endsWith("/adspixels")) return json({ data: [{ id: "900", name: "Pixel Loja", last_fired_time: "2026-12-14T00:00:00+0000" }] });
      if (path === "dataset_quality") return json({ web: [{ event_name: "Purchase", event_match_quality: { composite_score: 9 }, event_ad_sets: [{ ad_set_id: "s1", ad_set_name: "Vendas", spend_amount: 100, event_use: "Optimization" }] }] });
    };
    const r = await run([account("a1", "act_1"), account("a2", "2")]);
    expect(r.fired.map((a) => a.rule)).toEqual(["A1_pixel_stale"]);
    expect(r.pixels).toBe(1);
    expect(r.checked).toEqual(["a1", "a2"]);
    expect(called.filter((p) => p === "dataset_quality")).toHaveLength(1);
    expect(called).toContain("act_2/adspixels");
    expect(called).not.toContain("act_1/adsets");
  });

  it("Meta fora do ar: a conta não conta como olhada (os alertas abertos ficam); demonstração e conexão parada ficam de fora", async () => {
    route = (path) => (path === "act_1/adspixels" ? json({ error: { message: "down" } }, 500) : undefined);
    const r = await run([account("a1", "act_1"), account("demo", "act_9", { is_mock: true }), account("off", "act_8", { status: "expired" })]);
    expect(r.checked).toEqual([]);
    expect(r.skipped).toBe(2);
    expect(called).toEqual(["act_1/adspixels"]);
  });
});
