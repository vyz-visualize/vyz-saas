import { describe, expect, it, vi } from "vitest";
import { CRM_TOTAL } from "@/features/sync/crm";

vi.mock("server-only", () => ({}));

const { normalizeShopifyDomain, packShopifyAccess, shopifyAuth } = await import("@/server/integrations/providers/shopify");
const { classifyShopifyOrder, mapShopifyOrdersToCrmDays } = await import("./shopify");

describe("Shopify (proteção SSRF e mapeamento de pedidos)", () => {
  it("normaliza domínios *.myshopify.com e bloqueia alvos SSRF", () => {
    expect(normalizeShopifyDomain("minhaloja")).toBe("minhaloja.myshopify.com");
    expect(normalizeShopifyDomain("https://minhaloja.myshopify.com/admin")).toBe("minhaloja.myshopify.com");
    const auth = shopifyAuth(packShopifyAccess("minhaloja.myshopify.com", "shpat_abc"));
    expect(auth.baseUrl).toBe("https://minhaloja.myshopify.com/admin/api/2025-01");
    expect(auth.headers["X-Shopify-Access-Token"]).toBe("shpat_abc");

    for (const bad of [
      "http://minhaloja.myshopify.com",
      "https://127.0.0.1",
      "https://169.254.169.254",
      "https://evil.com",
      "https://minhaloja.myshopify.com.evil.com",
      "https://user:pass@minhaloja.myshopify.com",
      "https://minhaloja.myshopify.com:8443",
    ]) {
      expect(() => normalizeShopifyDomain(bad), bad).toThrow();
    }
  });

  it("mapeia pedidos pagos, reembolsados/cancelados e pendentes", () => {
    expect(classifyShopifyOrder({ financial_status: "paid", cancelled_at: null })).toBe("paid");
    expect(classifyShopifyOrder({ financial_status: "paid", cancelled_at: "2026-12-20T15:00:00Z" })).toBe("lost");
    expect(classifyShopifyOrder({ financial_status: "refunded", cancelled_at: null })).toBe("lost");
    expect(classifyShopifyOrder({ financial_status: "pending", cancelled_at: null })).toBe("pending");

    const days = mapShopifyOrdersToCrmDays(
      [
        { id: 1, financial_status: "paid", created_at: "2026-12-21T14:00:00Z", total_price: "400.00", current_total_price: "380.00" },
        { id: 2, financial_status: "partially_paid", created_at: "2026-12-21T15:00:00Z", total_price: "220.00", current_total_price: "220.00" },
        { id: 3, financial_status: "refunded", created_at: "2026-12-21T16:00:00Z", total_price: "180.00" },
        { id: 4, financial_status: "pending", created_at: "2026-12-21T17:00:00Z", total_price: "150.00" },
      ],
      { range: { from: "2026-12-20", to: "2026-12-24" }, timeZone: "America/Sao_Paulo" },
    );

    const total = days.find((d) => d.date === "2026-12-21" && d.stage === CRM_TOTAL)!;
    expect(total.won).toBe(2);
    expect(total.wonValue).toBeCloseTo(600, 2);
    expect(total.lost).toBe(1);
    expect(total.deals).toBe(4);
    expect(total.wonValue / total.won).toBeCloseTo(300, 2);
  });
});
