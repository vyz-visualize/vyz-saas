import { beforeEach, describe, expect, it, vi } from "vitest";
import { sampleRows } from "@/features/analytics/preview";
import { DEFAULT_SETTINGS } from "@/features/dashboards/data";
import { datasetFromWarehouse } from "@/features/metrics/warehouse-dataset";
import { anyDashboardTemplate } from "@/features/templates/live";

// Prévia da lista de dashboards: mesma permissão da página, só os números reais, e sem
// registrar visita (abrir a prévia não é abrir o dashboard).

vi.mock("server-only", () => ({}));
const logActivity = vi.fn();
vi.mock("@/server/history/log", () => ({ logActivity }));
const authorize = vi.fn();
vi.mock("@/server/auth/workspace", () => ({ authorize }));
const getDashboard = vi.fn();
vi.mock("./queries", () => ({ getDashboard }));
const loadDashboardData = vi.fn();
vi.mock("./real-data", () => ({ loadDashboardData }));
const loadCoverData = vi.fn();
vi.mock("./cover", () => ({ loadCoverData }));
vi.mock("@/server/supabase/server", () => ({ createServerSupabase: vi.fn(async () => ({})) }));

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const today = "2026-11-12";
const rows = sampleRows("meta", { period: "30d", today });
const dataset = datasetFromWarehouse([rows], { profile: anyDashboardTemplate("vyz-ecommerce")!.profile, today, current: rows.current, previous: rows.previous });
const empty = datasetFromWarehouse([{ ...rows, accountDaily: [], campaigns: [], campaignDaily: [], ads: [], adDaily: [], breakdownDaily: [], searchTermDaily: [], products: [], productDaily: [] }], { profile: anyDashboardTemplate("vyz-ecommerce")!.profile, today, current: rows.current, previous: rows.previous });

const session = {
  user: { id: "user" },
  workspace: { id: "ws", brandColor: "#112233", brandLogoUrl: null, hideVyzBrand: false, timezone: "America/Sao_Paulo" },
  access: { entitlements: { whiteLabel: false } },
  projects: [{ id: "p1", logoUrl: "https://exemplo.test/logo.png" }],
};
const dashboard = (over: object = {}) => ({
  id: A,
  templateId: "vyz-ecommerce",
  name: "Vendas",
  client: "Loja Verde",
  pages: ["visao-geral", "campanhas", "mmm"],
  settings: { ...DEFAULT_SETTINGS, period: "7d", customDays: 14 },
  live: false,
  sources: [{ id: "a1", name: "Conta", platformId: "meta", isEnabled: true }],
  metricPrefs: { sample: { kpis: { hidden: ["cpm"], shown: [] } } },
  layout: { "visao-geral": [{ id: "kpis", x: 0, y: 0, w: 12, h: 4 }], campanhas: [{ id: "w0", x: 0, y: 0, w: 12, h: 8 }] },
  metricGoals: [],
  brand: { color: "#abcdef", hideVyz: true },
  projectId: "p1",
  ...over,
});

const load = async () => (await import("./preview")).loadDashboardPreviews;

describe("prévia dos dashboards (Server Action)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorize.mockResolvedValue(session);
    getDashboard.mockImplementation(async (id: string) => (id === A ? dashboard() : null));
    loadDashboardData.mockResolvedValue({ realData: dataset, linkedPlatforms: ["meta"], sync: { lastSyncedAt: "2026-11-12T09:00:00.000Z", timeZone: "America/Sao_Paulo" } });
  });

  it("confere a sessão como a página (viewer para cima, plano ativo) antes de ler qualquer coisa", async () => {
    const { appError } = await import("@/server/supabase/errors");
    authorize.mockRejectedValueOnce(appError("auth:required"));
    const res = await (await load())([A]);
    expect(res.ok).toBe(false);
    expect(authorize).toHaveBeenCalledWith("viewer");
    expect(getDashboard).not.toHaveBeenCalled();
    expect(loadDashboardData).not.toHaveBeenCalled();
  });

  it("recusa pedido malformado ou grande demais", async () => {
    const run = await load();
    for (const bad of [null, [], ["não é id"], Array.from({ length: 9 }, () => A), A]) expect((await run(bad)).ok).toBe(false);
    expect(getDashboard).not.toHaveBeenCalled();
  });

  it("entrega os números reais da primeira aba, no período padrão do dashboard, com o que a pessoa personalizou", async () => {
    const res = await (await load())([A]);
    if (!res.ok) throw new Error("falhou");
    const data = res.data[A]!;
    expect(data.dataset).toBe(dataset);
    expect(data.linkedPlatforms).toEqual(["meta"]);
    expect(data.syncedAt).toBe("2026-11-12T09:00:00.000Z");
    expect(data.metricPrefs).toEqual({ sample: { kpis: { hidden: ["cpm"], shown: [] } } });
    // só a disposição da primeira aba
    expect(data.grid).toEqual([{ id: "kpis", x: 0, y: 0, w: 12, h: 4 }]);
    // a marca como na página: sem o Personalizado, a cor é a do workspace e a VYZ aparece; a logo é a do cliente
    expect(data.brand).toEqual({ color: "#112233", logo: "https://exemplo.test/logo.png", hideVyz: false });
    const [asked, , opts] = loadDashboardData.mock.calls[0];
    expect(opts).toEqual({ period: "7d", customDays: 14 });
    // a leitura do MMM (à parte) não entra na prévia
    expect(asked.pages).toEqual(["visao-geral", "campanhas"]);
  });

  it("dashboard de outro workspace (ou apagado) não devolve nada, e não derruba os outros do lote", async () => {
    const res = await (await load())([B, A]);
    if (!res.ok) throw new Error("falhou");
    expect(res.data[B]).toBeNull();
    expect(res.data[A]).not.toBeNull();
    expect(loadDashboardData).toHaveBeenCalledTimes(1);
  });

  it("sem conta ativa não há prévia real (a amostra é desenhada no navegador, com o selo)", async () => {
    getDashboard.mockResolvedValue(dashboard({ sources: [{ id: "a1", name: "Conta", platformId: "meta", isEnabled: false }] }));
    const res = await (await load())([A]);
    expect(res.ok && res.data[A]).toBeNull();
    expect(loadDashboardData).not.toHaveBeenCalled();
  });

  it("conta ligada sem nada sincronizado, ou sem conta que o modelo leia: nada a mostrar", async () => {
    loadDashboardData.mockResolvedValueOnce({ realData: empty, linkedPlatforms: ["meta"] });
    expect((await (await load())([A])) as unknown).toEqual({ ok: true, data: { [A]: null } });
    loadDashboardData.mockResolvedValueOnce({});
    expect((await (await load())([A])) as unknown).toEqual({ ok: true, data: { [A]: null } });
  });

  it("primeira aba sem prévia (MMM) não lê nada", async () => {
    getDashboard.mockResolvedValue(dashboard({ pages: ["mmm", "visao-geral"] }));
    const res = await (await load())([A]);
    expect(res.ok && res.data[A]).toBeNull();
    expect(loadDashboardData).not.toHaveBeenCalled();
  });

  it("um dashboard com erro na leitura fica sem prévia; o resto do lote chega", async () => {
    getDashboard.mockImplementation(async (id: string) => dashboard({ id }));
    loadDashboardData.mockImplementation(async (d: { id: string }) => {
      if (d.id === B) throw new Error("banco fora");
      return { realData: dataset, linkedPlatforms: ["meta"] };
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await (await load())([A, B]);
    warn.mockRestore();
    if (!res.ok) throw new Error("falhou");
    expect(res.data[A]).not.toBeNull();
    expect(res.data[B]).toBeNull();
  });

  it("visual com capa: a capa e a planilha do lançamento vão junto", async () => {
    getDashboard.mockResolvedValue(dashboard({ templateId: "fachada-imob", pages: ["visao-geral"] }));
    loadCoverData.mockResolvedValue({ cover: { image: null, fit: "recorte", address: "Rua A" }, sheet: { link: "https://planilha.test", rows: [], summary: { missing: [] }, error: null, readAt: null }, code: "x", serviceEmail: null });
    const res = await (await load())([A]);
    if (!res.ok) throw new Error("falhou");
    expect(res.data[A]?.cover).toEqual({ image: null, fit: "recorte", address: "Rua A" });
    expect(res.data[A]?.sheet).toEqual({ link: "https://planilha.test", rows: [], summary: { missing: [] }, error: null });
    expect(loadCoverData).toHaveBeenCalledWith(expect.anything(), A, "ws");
  });

  it("ver a prévia não conta como visita ao dashboard (nada vai para o histórico)", async () => {
    await (await load())([A]);
    expect(logActivity).not.toHaveBeenCalled();
  });
});
