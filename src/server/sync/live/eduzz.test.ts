import { describe, expect, it, vi } from "vitest";
import { CRM_TOTAL } from "@/features/sync/crm";

vi.mock("server-only", () => ({}));

const { classifyEduzzStatus, mapEduzzSalesToCrmDays } = await import("./eduzz");

describe("Eduzz (MyEduzz v1 mapeamento de vendas)", () => {
  it("classifica vendas pagas, reembolsadas/canceladas e pendentes", () => {
    expect(classifyEduzzStatus("paid")).toBe("paid");
    expect(classifyEduzzStatus("refunded")).toBe("lost");
    expect(classifyEduzzStatus("waitingRefund")).toBe("lost");
    expect(classifyEduzzStatus("canceled")).toBe("lost");
    expect(classifyEduzzStatus("waitingPayment")).toBe("pending");
    expect(classifyEduzzStatus("open")).toBe("pending");
  });

  it("agrupa ganho líquido, reembolsos e ticket médio por dia", () => {
    const days = mapEduzzSalesToCrmDays(
      [
        { id: "ez-1", status: "paid", createdAt: "2026-12-23T14:00:00Z", paidAt: "2026-12-23T14:02:00Z", total: { value: 497 }, netGain: { value: 447.3 } },
        { id: "ez-2", status: "paid", createdAt: "2026-12-23T16:00:00Z", total: { value: 297 }, netGain: { value: 267.3 } },
        { id: "ez-3", status: "refunded", createdAt: "2026-12-23T17:00:00Z", total: { value: 297 }, netGain: { value: 0 } },
        { id: "ez-4", status: "waitingPayment", createdAt: "2026-12-23T18:00:00Z", total: { value: 197 } },
      ],
      { range: { from: "2026-12-20", to: "2026-12-24" }, timeZone: "America/Sao_Paulo" },
    );

    const total = days.find((d) => d.date === "2026-12-23" && d.stage === CRM_TOTAL)!;
    const pending = days.find((d) => d.date === "2026-12-23" && d.stage === "Aguardando pagamento")!;
    expect(total.won).toBe(2);
    expect(total.wonValue).toBeCloseTo(714.6, 2);
    expect(total.lost).toBe(1);
    expect(total.deals).toBe(4);
    expect(total.wonValue / total.won).toBeCloseTo(357.3, 2);
    expect(pending.deals).toBe(1);
    expect(pending.value).toBe(197);
  });
});
