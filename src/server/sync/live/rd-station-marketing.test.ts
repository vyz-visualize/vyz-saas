import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mapRdStationMarketingToDaily, RD_CONVERSIONS_CHANNEL, RD_EMAIL_CHANNEL } = await import(
  "./rd-station-marketing"
);

describe("RD Station Marketing (Analytics API)", () => {
  it("agrupa métricas de e-mail por dia de envio e consolida conversões/funil no fim do período", () => {
    const { daily, summary } = mapRdStationMarketingToDaily({
      emails: [
        {
          campaign_id: 1,
          campaign_name: "Newsletter Dezembro",
          send_at: "2026-12-10T12:00:00Z",
          contacts_count: 1000,
          email_delivered_count: 980,
          email_opened_count: 310,
          email_clicked_count: 85,
          email_bounced_count: 15,
          email_unsubscribed_count: 5,
        },
        {
          campaign_id: 2,
          campaign_name: "Oferta Relâmpago",
          send_at: "2026-12-10T18:00:00Z",
          contacts_count: 500,
          email_delivered_count: 490,
          email_opened_count: 140,
          email_clicked_count: 40,
          email_bounced_count: 10,
        },
        {
          campaign_id: 3,
          campaign_name: "Antiga fora do período",
          send_at: "2026-10-01T10:00:00Z",
          email_delivered_count: 999,
        },
      ],
      conversions: [
        { asset_id: "lp-1", visits_count: 1200, conversion_count: 180 },
        { asset_id: "lp-2", visits_count: 300, conversion_count: 45 },
      ],
      funnel: { visitors: 1600, leads: 250, opportunities: 40, sales: 12 },
      range: { from: "2026-12-01", to: "2026-12-25" },
      timeZone: "America/Sao_Paulo",
    });

    expect(summary).toEqual({
      emailsDelivered: 1470,
      emailsOpened: 450,
      emailsClicked: 125,
      emailsBounced: 30,
      visits: 1600,
      conversions: 250,
      leads: 250,
      sales: 12,
    });

    expect(daily).toHaveLength(2);
    expect(daily[0]).toEqual({
      date: "2026-12-10",
      channel: RD_EMAIL_CHANNEL,
      sessions: 1470,
      users: 1500,
      newUsers: 0,
      engagedSessions: 450,
      keyEvents: 125,
      transactions: 30,
      revenue: 0,
    });
    expect(daily[1]).toEqual({
      date: "2026-12-25",
      channel: RD_CONVERSIONS_CHANNEL,
      sessions: 1600,
      users: 1600,
      newUsers: 250,
      engagedSessions: 250,
      keyEvents: 40,
      transactions: 12,
      revenue: 0,
    });
  });

  it("funciona quando apenas e-mails retornam e conversões/funil estão vazios", () => {
    const { daily } = mapRdStationMarketingToDaily({
      emails: [{ send_at: "2026-12-15", email_delivered_count: 200, email_opened_count: 50, email_clicked_count: 10 }],
      conversions: [],
      funnel: null,
      range: { from: "2026-12-01", to: "2026-12-25" },
      timeZone: "America/Sao_Paulo",
    });
    expect(daily).toHaveLength(1);
    expect(daily[0]?.channel).toBe(RD_EMAIL_CHANNEL);
    expect(daily[0]?.sessions).toBe(200);
  });
});
