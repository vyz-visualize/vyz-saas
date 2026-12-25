import { describe, expect, it, vi } from "vitest";
import type { MercadoCampaignItem } from "./mercado";

vi.mock("server-only", () => ({}));

const { mapMercadoCampaign, mapMercadoCampaignsToDataset, mapMercadoStatus } = await import("./mercado");

describe("Mercado Ads (Product Ads v2)", () => {
  it("mapeia status e metadados de campanha corretamente", () => {
    expect(mapMercadoStatus("active")).toBe("active");
    expect(mapMercadoStatus("paused")).toBe("paused");
    expect(mapMercadoStatus("deleted")).toBe("removed");
    expect(mapMercadoStatus("other")).toBe("archived");

    const entity = mapMercadoCampaign({
      id: 987654,
      name: "Black Friday Eletrônicos",
      status: "active",
      budget: 250.5,
      strategy: "PROFITABILITY",
      date_created: "2026-11-01T14:30:00Z",
    });
    expect(entity).toEqual({
      externalId: "987654",
      name: "Black Friday Eletrônicos",
      status: "active",
      objective: "PROFITABILITY",
      channel: "shopping",
      funnelStage: null,
      dailyBudget: 250.5,
      startedOn: "2026-11-01",
    });
  });

  it("mapeia daily_metrics e faz fallback para metrics_summary quando não há quebra diária", () => {
    const items: MercadoCampaignItem[] = [
      {
        id: 101,
        name: "Campanha Diária",
        status: "active",
        daily_metrics: [
          {
            date: "2026-12-20",
            prints: 12000,
            clicks: 340,
            cost: 185.75,
            units_quantity: 14,
            total_amount: 2890.5,
          },
          {
            date: "2026-11-01", // fora do range
            prints: 9999,
            clicks: 100,
            cost: 50,
          },
        ],
      },
      {
        id: 102,
        name: "Campanha Resumo",
        status: "paused",
        metrics_summary: {
          prints: 4500,
          clicks: 90,
          cost: 62.4,
          direct_units_quantity: 5,
          direct_amount: 950,
        },
      },
    ];

    const { campaigns, campaignDaily } = mapMercadoCampaignsToDataset(items, {
      from: "2026-12-01",
      to: "2026-12-25",
    });

    expect(campaigns).toHaveLength(2);
    expect(campaignDaily).toHaveLength(2);
    expect(campaignDaily[0]).toMatchObject({
      campaignExternalId: "101",
      date: "2026-12-20",
      impressions: 12000,
      clicks: 340,
      spend: 185.75,
      conversions: 14,
      conversionValue: 2890.5,
    });
    expect(campaignDaily[1]).toMatchObject({
      campaignExternalId: "102",
      date: "2026-12-25",
      impressions: 4500,
      clicks: 90,
      spend: 62.4,
      conversions: 5,
      conversionValue: 950,
    });
  });
});
