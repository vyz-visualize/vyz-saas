import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  assertKlaviyoNextUrl,
  KLAVIYO_API_REVISION,
  klaviyoHeaders,
  validateKlaviyoApiKey,
} = await import("@/server/integrations/providers/klaviyo");
const {
  KLAVIYO_CHANNEL,
  mapKlaviyoToAnalyticsDays,
  summarizeKlaviyoCampaigns,
} = await import("./klaviyo");

describe("Klaviyo provider & sync", () => {
  it("valida Private API Key (pk_...) e envia header revision", () => {
    const key = "pk_1234567890abcdef1234567890";
    expect(validateKlaviyoApiKey(key)).toBe(key);
    expect(klaviyoHeaders(key)).toEqual({
      Authorization: `Klaviyo-API-Key ${key}`,
      revision: KLAVIYO_API_REVISION,
      Accept: "application/json",
    });

    expect(() => validateKlaviyoApiKey("invalid_key_1234567890")).toThrow(/pk_/);
    expect(() => validateKlaviyoApiKey("pk_curta")).toThrow(/pk_/);
  });

  it("restringe links.next estritamente ao host oficial https://a.klaviyo.com/api/", () => {
    const valid = assertKlaviyoNextUrl("https://a.klaviyo.com/api/campaigns?page[cursor]=abc");
    expect(valid.hostname).toBe("a.klaviyo.com");

    expect(() => assertKlaviyoNextUrl("http://a.klaviyo.com/api/campaigns")).toThrow(/bloqueada/);
    expect(() => assertKlaviyoNextUrl("https://evil.com/api/campaigns")).toThrow(/bloqueada/);
    expect(() => assertKlaviyoNextUrl("https://a.klaviyo.com.evil.com/api/campaigns")).toThrow(/bloqueada/);
    expect(() => assertKlaviyoNextUrl("https://a.klaviyo.com:8443/api/campaigns")).toThrow(/bloqueada/);
    expect(() => assertKlaviyoNextUrl("https://a.klaviyo.com/other/path")).toThrow(/bloqueada/);
  });

  it("mapeia campanhas de e-mail por data e conta listas", () => {
    const campaigns = [
      { id: "c1", attributes: { name: "Natal", status: "Sent", send_time: "2026-12-21T16:00:00+00:00" } },
      { id: "c2", attributes: { name: "Rascunho", status: "Draft", updated_at: "2026-12-21T18:00:00+00:00" } },
      { id: "c1", attributes: { name: "Natal", status: "Sent", send_time: "2026-12-21T16:00:00+00:00" } },
      { id: "c3", attributes: { name: "Antiga", status: "Sent", send_time: "2026-10-01T12:00:00+00:00" } },
    ];

    const days = mapKlaviyoToAnalyticsDays(campaigns, {
      range: { from: "2026-12-01", to: "2026-12-25" },
      timeZone: "America/Sao_Paulo",
      listsCount: 9,
    });

    expect(days).toEqual([
      {
        date: "2026-12-21",
        channel: KLAVIYO_CHANNEL,
        sessions: 2,
        users: 9,
        newUsers: 0,
        engagedSessions: 1,
        keyEvents: 0,
        transactions: 0,
        revenue: 0,
      },
    ]);

    expect(summarizeKlaviyoCampaigns(campaigns.slice(0, 2), 9)).toEqual({
      totalCampaigns: 2,
      sentCampaigns: 1,
      listsCount: 9,
    });
  });
});
