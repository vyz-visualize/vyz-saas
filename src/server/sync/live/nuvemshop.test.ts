import { describe, expect, it, vi } from "vitest";
import { CRM_TOTAL } from "@/features/sync/crm";

vi.mock("server-only", () => ({}));

const { normalizeNuvemshopStoreId, nuvemshopAuth, NUVEMSHOP_USER_AGENT, packNuvemshopAccess } = await import("@/server/integrations/providers/nuvemshop");
const { classifyNuvemshopOrder, mapNuvemshopOrdersToCrmDays } = await import("./nuvemshop");

describe("Nuvemshop (auth e mapeamento de pedidos)", () => {
  it("valida Store ID numérico e monta headers Authentication + User-Agent", () => {
    expect(normalizeNuvemshopStoreId(" 123456 ")).toBe("123456");
    expect(() => normalizeNuvemshopStoreId("abc")).toThrow();
    const auth = nuvemshopAuth(packNuvemshopAccess("123456", "tok_xyz"));
    expect(auth.baseUrl).toBe("https://api.tiendanube.com/v1/123456");
    expect(auth.headers.Authentication).toBe("bearer tok_xyz");
    expect(auth.headers["User-Agent"]).toBe(NUVEMSHOP_USER_AGENT);
  });

  it("classifica e agrupa pedidos pagos, cancelados e pendentes", () => {
    expect(classifyNuvemshopOrder({ status: "open", payment_status: "paid" })).toBe("paid");
    expect(classifyNuvemshopOrder({ status: "cancelled", payment_status: "paid" })).toBe("lost");
    expect(classifyNuvemshopOrder({ status: "open", payment_status: "refunded" })).toBe("lost");
    expect(classifyNuvemshopOrder({ status: "open", payment_status: "pending" })).toBe("pending");

    const days = mapNuvemshopOrdersToCrmDays(
      [
        { id: 10, status: "closed", payment_status: "paid", created_at: "2026-12-22T14:00:00Z", paid_at: "2026-12-22T14:05:00Z", total: "250.00" },
        { id: 11, status: "open", payment_status: "paid", created_at: "2026-12-22T15:00:00Z", total: "150.00" },
        { id: 12, status: "cancelled", payment_status: "voided", created_at: "2026-12-22T16:00:00Z", total: "100.00" },
        { id: 13, status: "open", payment_status: "pending", created_at: "2026-12-22T17:00:00Z", total: "80.00" },
      ],
      { range: { from: "2026-12-20", to: "2026-12-24" }, timeZone: "America/Sao_Paulo" },
    );

    const total = days.find((d) => d.date === "2026-12-22" && d.stage === CRM_TOTAL)!;
    expect(total.won).toBe(2);
    expect(total.wonValue).toBeCloseTo(400, 2);
    expect(total.lost).toBe(1);
    expect(total.deals).toBe(4);
    expect(total.wonValue / total.won).toBeCloseTo(200, 2);
  });
});
