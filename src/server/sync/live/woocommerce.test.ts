import { describe, expect, it, vi } from "vitest";
import { CRM_TOTAL } from "@/features/sync/crm";

vi.mock("server-only", () => ({}));

const { normalizeWooCommerceUrl, packWooCommerceAccess, woocommerceAuth } = await import("@/server/integrations/providers/woocommerce");
const { classifyWooOrderStatus, mapWooOrdersToCrmDays } = await import("./woocommerce");

describe("WooCommerce (proteção SSRF e mapeamento de pedidos)", () => {
  it("aceita URL pública HTTPS e normaliza barra/wp-json", () => {
    expect(normalizeWooCommerceUrl("https://sualoja.com.br/")).toBe("https://sualoja.com.br");
    expect(normalizeWooCommerceUrl("sualoja.com.br/wp-json/wc/v3")).toBe("https://sualoja.com.br");
    const packed = packWooCommerceAccess("https://sualoja.com.br", "ck_123", "cs_456");
    const auth = woocommerceAuth(packed);
    expect(auth.host).toBe("sualoja.com.br");
    expect(auth.authHeader).toBe(`Basic ${Buffer.from("ck_123:cs_456").toString("base64")}`);
  });

  it("bloqueia tentativas de SSRF (http, localhost, IPs privados/link-local, portas e credenciais na URL)", () => {
    const bad = [
      "http://sualoja.com.br",
      "https://localhost",
      "https://127.0.0.1",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.1",
      "https://192.168.1.1",
      "https://172.16.0.1",
      "https://[::1]",
      "https://admin:pass@sualoja.com.br",
      "https://sualoja.com.br:8080",
      "https://intranet.local",
      "https://service.internal",
    ];
    for (const url of bad) {
      expect(() => normalizeWooCommerceUrl(url), url).toThrow();
    }
  });

  it("classifica e agrupa pedidos pagos, perdidos e pendentes por dia", () => {
    expect(classifyWooOrderStatus("completed")).toBe("paid");
    expect(classifyWooOrderStatus("processing")).toBe("paid");
    expect(classifyWooOrderStatus("refunded")).toBe("lost");
    expect(classifyWooOrderStatus("cancelled")).toBe("lost");
    expect(classifyWooOrderStatus("on-hold")).toBe("pending");

    const days = mapWooOrdersToCrmDays(
      [
        { id: 101, status: "completed", total: "350.00", date_created_gmt: "2026-12-20T14:00:00", date_paid_gmt: "2026-12-20T14:05:00" },
        { id: 101, status: "completed", total: "350.00", date_created_gmt: "2026-12-20T14:00:00" }, // duplicado
        { id: 102, status: "processing", total: "150.00", date_created_gmt: "2026-12-20T16:00:00" },
        { id: 103, status: "refunded", total: "200.00", date_created_gmt: "2026-12-20T17:00:00" },
        { id: 104, status: "pending", total: "99.90", date_created_gmt: "2026-12-20T18:00:00" },
      ],
      { range: { from: "2026-12-18", to: "2026-12-24" }, timeZone: "America/Sao_Paulo" },
    );

    const total = days.find((d) => d.date === "2026-12-20" && d.stage === CRM_TOTAL)!;
    const pending = days.find((d) => d.date === "2026-12-20" && d.stage === "Aguardando pagamento")!;
    expect(total.won).toBe(2);
    expect(total.wonValue).toBeCloseTo(500, 2);
    expect(total.lost).toBe(1);
    expect(total.deals).toBe(4);
    expect(total.wonValue / total.won).toBeCloseTo(250, 2);
    expect(pending.deals).toBe(1);
    expect(pending.value).toBeCloseTo(99.9, 2);
  });
});
