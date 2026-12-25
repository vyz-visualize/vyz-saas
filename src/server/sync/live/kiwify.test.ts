import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { CRM_TOTAL } from "@/features/sync/crm";
const { kiwifyAuth, packKiwifyAccess, packKiwifyRefresh, unpackKiwifyRefresh } = await import("@/server/integrations/providers/kiwify");
const { classifyKiwifyStatus, mapKiwifySalesToCrmDays } = await import("./kiwify");

describe("Kiwify (credenciais e mapeamento de vendas)", () => {
  it("empacota e desempacota access e refresh tokens com Account ID", () => {
    const access = packKiwifyAccess("acc_999", "jwt-token-xyz");
    expect(kiwifyAuth(access)).toEqual({ accountId: "acc_999", token: "jwt-token-xyz" });

    const refresh = packKiwifyRefresh("acc_999", "cid-1", "sec|with|pipes");
    expect(unpackKiwifyRefresh(refresh)).toEqual({
      accountId: "acc_999",
      clientId: "cid-1",
      clientSecret: "sec|with|pipes",
    });
  });

  it("classifica vendas pagas, reembolsos/chargebacks e pendentes", () => {
    expect(classifyKiwifyStatus("paid")).toBe("paid");
    expect(classifyKiwifyStatus("approved")).toBe("paid");
    expect(classifyKiwifyStatus("refunded")).toBe("refunded");
    expect(classifyKiwifyStatus("chargedback")).toBe("refunded");
    expect(classifyKiwifyStatus("waiting_payment")).toBe("pending");
  });

  it("converte valores em centavos para reais e agrupa vendas pagas e reembolsos por dia", () => {
    const days = mapKiwifySalesToCrmDays(
      [
        {
          id: "kw-1",
          status: "paid",
          created_at: "2026-12-21T15:00:00Z",
          approved_date: "2026-12-21T15:02:00Z",
          net_amount: 17900,
          payment: { charge_amount: 19700 },
        },
        {
          id: "kw-2",
          status: "paid",
          created_at: "2026-12-21T17:00:00Z",
          net_amount: 27000,
          payment: { charge_amount: 29700 },
        },
        {
          id: "kw-3",
          status: "chargedback",
          created_at: "2026-12-21T18:00:00Z",
          net_amount: 19700,
          payment: { charge_amount: 19700 },
        },
      ],
      { range: { from: "2026-12-20", to: "2026-12-24" }, timeZone: "America/Sao_Paulo" },
    );

    const total = days.find((d) => d.date === "2026-12-21" && d.stage === CRM_TOTAL)!;
    expect(total.won).toBe(2);
    expect(total.wonValue).toBeCloseTo(449, 2);
    expect(total.lost).toBe(1);
    expect(total.deals).toBe(3);
    expect(total.value).toBeCloseTo(691, 2);
    expect(total.wonValue / total.won).toBeCloseTo(224.5, 2);
  });
});
