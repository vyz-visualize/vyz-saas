import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { CRM_TOTAL } from "@/features/sync/crm";
const { hotmartBasicHeader, packHotmartCredentials, unpackHotmartCredentials } = await import("@/server/integrations/providers/hotmart");
const { classifyHotmartStatus, mapHotmartSalesToCrmDays } = await import("./hotmart");

describe("Hotmart (credenciais e mapeamento de vendas)", () => {
  it("empacota credenciais e monta Basic Auth corretamente", () => {
    const packed = packHotmartCredentials("cid-123", "sec-456");
    expect(unpackHotmartCredentials(packed)).toEqual({ clientId: "cid-123", clientSecret: "sec-456" });
    expect(hotmartBasicHeader("cid-123", "sec-456")).toBe(`Basic ${Buffer.from("cid-123:sec-456").toString("base64")}`);
  });

  it("classifica vendas aprovadas, reembolsos e pendentes", () => {
    expect(classifyHotmartStatus("APPROVED")).toBe("approved");
    expect(classifyHotmartStatus("COMPLETE")).toBe("approved");
    expect(classifyHotmartStatus("REFUNDED")).toBe("refunded");
    expect(classifyHotmartStatus("CHARGEBACK")).toBe("refunded");
    expect(classifyHotmartStatus("CANCELLED")).toBe("refunded");
    expect(classifyHotmartStatus("WAITING_PAYMENT")).toBe("pending");
  });

  it("agrupa receita líquida, reembolsos, pendentes e deduplica transações por dia", () => {
    const days = mapHotmartSalesToCrmDays(
      [
        {
          purchase: {
            transaction: "HP1001",
            status: "APPROVED",
            order_date: Date.parse("2026-12-20T14:00:00Z"),
            approved_date: Date.parse("2026-12-20T14:05:00Z"),
            price: { value: 497 },
            hotmart_fee: { total: 49.7 },
          },
        },
        // duplicada: deve ser ignorada
        {
          purchase: {
            transaction: "HP1001",
            status: "APPROVED",
            order_date: Date.parse("2026-12-20T14:00:00Z"),
            price: { value: 497 },
          },
        },
        {
          purchase: {
            transaction: "HP1002",
            status: "COMPLETE",
            order_date: Date.parse("2026-12-20T18:00:00Z"),
            price: { value: 297 },
            hotmart_fee: { total: 29.7 },
          },
        },
        {
          purchase: {
            transaction: "HP1003",
            status: "REFUNDED",
            order_date: Date.parse("2026-12-20T19:00:00Z"),
            price: { value: 297 },
          },
        },
        {
          purchase: {
            transaction: "HP1004",
            status: "WAITING_PAYMENT",
            order_date: Date.parse("2026-12-20T20:00:00Z"),
            price: { value: 197 },
          },
        },
      ],
      { range: { from: "2026-12-18", to: "2026-12-24" }, timeZone: "America/Sao_Paulo" },
    );

    const total = days.find((d) => d.date === "2026-12-20" && d.stage === CRM_TOTAL)!;
    const pending = days.find((d) => d.date === "2026-12-20" && d.stage === "Aguardando pagamento")!;

    expect(total.won).toBe(2);
    expect(total.wonValue).toBeCloseTo(447.3 + 267.3, 2);
    expect(total.lost).toBe(1);
    expect(total.deals).toBe(4);
    expect(total.value).toBeCloseTo(497 + 297 + 297 + 197, 2);
    // ticket médio líquido = wonValue / won
    expect(total.wonValue / total.won).toBeCloseTo(357.3, 2);
    expect(pending.deals).toBe(1);
    expect(pending.value).toBe(197);
  });
});
