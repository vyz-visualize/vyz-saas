import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  activeCampaignAuth,
  normalizeActiveCampaignUrl,
  packActiveCampaignAccess,
} = await import("@/server/integrations/providers/activecampaign");
const {
  ACTIVECAMPAIGN_CHANNEL,
  mapActiveCampaignToAnalyticsDays,
  summarizeActiveCampaignCampaigns,
} = await import("./activecampaign");

describe("ActiveCampaign provider & sync", () => {
  it("normaliza URL pública HTTPS e bloqueia alvos SSRF", () => {
    expect(normalizeActiveCampaignUrl("https://minhaconta.api-us1.com/api/3/campaigns")).toBe(
      "https://minhaconta.api-us1.com",
    );
    expect(normalizeActiveCampaignUrl("minhaconta.api-us1.com/")).toBe("https://minhaconta.api-us1.com");

    expect(() => normalizeActiveCampaignUrl("http://minhaconta.api-us1.com")).toThrow(/HTTPS/);
    expect(() => normalizeActiveCampaignUrl("https://localhost")).toThrow(/bloqueados/);
    expect(() => normalizeActiveCampaignUrl("https://127.0.0.1")).toThrow(/bloqueados/);
    expect(() => normalizeActiveCampaignUrl("https://169.254.169.254")).toThrow(/bloqueados/);
    expect(() => normalizeActiveCampaignUrl("https://intranet.internal")).toThrow(/bloqueados/);
    expect(() => normalizeActiveCampaignUrl("https://user:pass@minhaconta.api-us1.com")).toThrow(/usuário/);
    expect(() => normalizeActiveCampaignUrl("https://minhaconta.api-us1.com:8443")).toThrow(/portas/);
  });

  it("empacota e extrai credenciais com header Api-Token", () => {
    const packed = packActiveCampaignAccess("https://loja.api-us1.com/", "secret-key-123");
    const auth = activeCampaignAuth(packed);
    expect(auth.baseUrl).toBe("https://loja.api-us1.com");
    expect(auth.host).toBe("loja.api-us1.com");
    expect(auth.headers["Api-Token"]).toBe("secret-key-123");
  });

  it("agrega campanhas por dia, deduplica e aplica contatos ativos no último dia", () => {
    const campaigns = [
      {
        id: "10",
        sdate: "2026-12-20T14:00:00Z",
        send_amt: "1000",
        uniqueopens: "320",
        uniquelinkclicks: "80",
        hardbounces: "5",
        softbounces: "3",
        unsubscribes: "2",
      },
      // duplicata deve ser ignorada
      { id: "10", sdate: "2026-12-20T14:00:00Z", send_amt: "1000", uniqueopens: "320", uniquelinkclicks: "80" },
      {
        id: "11",
        sdate: "2026-12-22 15:00:00",
        send_amt: 500,
        uniqueopens: 200,
        uniquelinkclicks: 50,
        hardbounces: 1,
        softbounces: 0,
        unsubscribes: 1,
      },
      // fora do intervalo
      { id: "12", sdate: "2026-11-01T12:00:00Z", send_amt: 900, uniqueopens: 300, uniquelinkclicks: 60 },
    ];

    const days = mapActiveCampaignToAnalyticsDays(campaigns, {
      range: { from: "2026-12-01", to: "2026-12-25" },
      timeZone: "America/Sao_Paulo",
      activeContacts: 4500,
    });

    expect(days).toHaveLength(2);
    expect(days[0]).toEqual({
      date: "2026-12-20",
      channel: ACTIVECAMPAIGN_CHANNEL,
      sessions: 1000,
      users: 320,
      newUsers: 0,
      engagedSessions: 320,
      keyEvents: 80,
      transactions: 10,
      revenue: 0,
    });
    expect(days[1]).toEqual({
      date: "2026-12-22",
      channel: ACTIVECAMPAIGN_CHANNEL,
      sessions: 500,
      users: 4500,
      newUsers: 0,
      engagedSessions: 200,
      keyEvents: 50,
      transactions: 2,
      revenue: 0,
    });

    const summary = summarizeActiveCampaignCampaigns(campaigns.slice(0, 1), 4500);
    expect(summary.openRate).toBeCloseTo(0.32, 4);
    expect(summary.clickRate).toBeCloseTo(0.08, 4);
    expect(summary.bounces).toBe(8);
    expect(summary.unsubscribes).toBe(2);
    expect(summary.activeContacts).toBe(4500);
  });
});
