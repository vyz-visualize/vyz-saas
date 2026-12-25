import { describe, expect, it } from "vitest";
import { FAQ_ITEMS } from "./faq";
import { marketingJsonLd } from "./structured-data";

describe("dados estruturados da home (JSON-LD)", () => {
  it("gera Organization, SoftwareApplication com ofertas reais em BRL e FAQPage fiel ao FAQ", () => {
    const ld = marketingJsonLd("https://www.vyzualize.com.br");
    expect(ld["@context"]).toBe("https://schema.org");
    const graph = ld["@graph"];
    expect(graph.map((n) => n["@type"])).toEqual(["Organization", "SoftwareApplication", "FAQPage"]);

    const app = graph[1] as { offers: { priceCurrency: string; price: string }[]; aggregateRating?: unknown };
    expect(app.offers).toHaveLength(3);
    for (const offer of app.offers) {
      expect(offer.priceCurrency).toBe("BRL");
      expect(Number(offer.price)).toBeGreaterThan(0);
    }
    // Nunca inventar notas ou reviews falsos
    expect(app.aggregateRating).toBeUndefined();

    const faq = graph[2] as { mainEntity: { name: string }[] };
    expect(faq.mainEntity).toHaveLength(FAQ_ITEMS.length);
  });
});
