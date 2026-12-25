import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { parseMailchimpApiKey } = await import("@/server/integrations/providers/mailchimp");
const {
  MAILCHIMP_CHANNEL,
  mapMailchimpToAnalyticsDays,
  summarizeMailchimpCampaigns,
} = await import("./mailchimp");

describe("Mailchimp provider & sync", () => {
  it("valida API Key e sufixo de datacenter contra SSRF e monta Basic Auth", () => {
    const auth = parseMailchimpApiKey("abcdef1234567890abcdef-us21");
    expect(auth.dc).toBe("us21");
    expect(auth.baseUrl).toBe("https://us21.api.mailchimp.com/3.0");
    expect(auth.authHeader).toBe(
      `Basic ${Buffer.from("anystring:abcdef1234567890abcdef-us21", "utf8").toString("base64")}`,
    );

    expect(() => parseMailchimpApiKey("curta-us1")).toThrow();
    expect(() => parseMailchimpApiKey("abcdef1234567890abcdef")).toThrow(/servidor/);
    expect(() => parseMailchimpApiKey("abcdef1234567890abcdef-evil.com")).toThrow(/datacenter/);
    expect(() => parseMailchimpApiKey("abcdef1234567890abcdef-us1.attacker.com")).toThrow(/datacenter/);
    expect(() => parseMailchimpApiKey("abcdef1234567890abcdef-123")).toThrow(/datacenter/);
  });

  it("mapeia campanhas enviadas com aberturas, cliques, receita de e-commerce e inscritos", () => {
    const campaigns = [
      {
        id: "cmp-1",
        send_time: "2026-12-20T15:00:00+00:00",
        emails_sent: 2000,
        report_summary: {
          unique_opens: 700,
          open_rate: 0.35,
          clicks: 240,
          subscriber_clicks: 180,
          click_rate: 0.09,
          ecommerce: { total_orders: 12, total_revenue: 3450.5 },
        },
      },
      {
        id: "cmp-2",
        send_time: "2026-12-20T18:00:00+00:00",
        emails_sent: 500,
        report_summary: {
          unique_opens: 150,
          clicks: 40,
          ecommerce: { total_orders: 2, total_revenue: 400.25 },
        },
      },
      {
        id: "cmp-old",
        send_time: "2026-11-10T10:00:00+00:00",
        emails_sent: 1000,
        report_summary: { unique_opens: 300, subscriber_clicks: 50 },
      },
    ];

    const days = mapMailchimpToAnalyticsDays(campaigns, {
      range: { from: "2026-12-01", to: "2026-12-25" },
      timeZone: "America/Sao_Paulo",
      totalSubscribers: 8200,
    });

    expect(days).toHaveLength(1);
    expect(days[0]).toEqual({
      date: "2026-12-20",
      channel: MAILCHIMP_CHANNEL,
      sessions: 2500,
      users: 8200,
      newUsers: 0,
      engagedSessions: 850,
      keyEvents: 220,
      transactions: 14,
      revenue: 3850.75,
    });

    const summary = summarizeMailchimpCampaigns(campaigns.slice(0, 2), 8200);
    expect(summary.emailsSent).toBe(2500);
    expect(summary.openRate).toBeCloseTo(850 / 2500, 4);
    expect(summary.clickRate).toBeCloseTo(220 / 2500, 4);
    expect(summary.revenue).toBe(3850.75);
    expect(summary.totalSubscribers).toBe(8200);
  });
});
