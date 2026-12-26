import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { sitemapFor } from "@/lib/site";
import { ObjecaoIa, OBJECTION_POINTS } from "@/features/marketing/sections/ObjecaoIa";
import { VS_PAGES, VS_SLUGS, vsJsonLd, vsPath } from "./data";
import { VsPage } from "./VsPage";

const ORIGIN = "https://www.vyzualize.com.br";

describe("páginas comparativas /vs", () => {
  it("tem as três comparações pedidas", () => {
    expect([...VS_SLUGS]).toEqual(["reportei", "mlabs-analytics", "looker-studio"]);
  });

  for (const slug of VS_SLUGS) {
    const page = VS_PAGES[slug];

    it(`${vsPath(slug)}: metadados próprios, canônico e rota estática`, () => {
      const src = readFileSync(new URL(`../../../app/(marketing)/vs/${slug}/page.tsx`, import.meta.url), "utf8");
      expect(src).toContain(`VS_PAGES["${slug}"]`);
      expect(src).toContain(`canonical: "/vs/${slug}"`);
      expect(src).toContain("metaDescription");
      expect(page.metaTitle).toContain(page.competitor);
      expect(page.metaDescription.length).toBeGreaterThan(80);
      expect(page.metaDescription.length).toBeLessThan(200);
    });

    it(`${vsPath(slug)}: conteúdo completo e honesto`, () => {
      const html = renderToString(createElement(VsPage, { page }));
      expect(html).toContain(`Vyzualize vs ${page.competitor}`);
      expect(html).toContain("Quando escolher o Vyzualize");
      expect(html).toContain(page.chooseOtherTitle);
      expect(html).toContain("R$ 41,66/mês no anual");
      expect(html).toContain("<table");
      for (const row of page.rows) expect(html).toContain(row.criterion);
      for (const f of page.faq) expect(html).toContain(f.q);
      // links cruzados para as outras duas comparações e CTA de planos
      for (const other of VS_SLUGS.filter((s) => s !== slug)) expect(html).toContain(`href="/vs/${other}"`);
      expect(html).toContain('href="/#planos"');
      // sem prova social inventada
      expect(html).not.toMatch(/depoimento|aggregateRating|estrelas/i);
      expect(html).not.toContain("7h");
    });

    it(`${vsPath(slug)}: JSON-LD com BreadcrumbList, SoftwareApplication e FAQPage`, () => {
      const ld = vsJsonLd(page, ORIGIN);
      expect(ld["@context"]).toBe("https://schema.org");
      expect(ld["@graph"].map((n) => n["@type"])).toEqual(["BreadcrumbList", "SoftwareApplication", "FAQPage"]);
      const crumbs = ld["@graph"][0] as { itemListElement: { item: string }[] };
      expect(crumbs.itemListElement[1].item).toBe(`${ORIGIN}/vs/${slug}`);
      const faq = ld["@graph"][2] as { mainEntity: { name: string }[] };
      expect(faq.mainEntity.map((q) => q.name)).toEqual(page.faq.map((f) => f.q));
      expect(JSON.stringify(ld)).not.toContain("aggregateRating");
      const html = renderToString(createElement(VsPage, { page }));
      expect(html).toContain('type="application/ld+json"');
      expect(html).toContain("FAQPage");
    });
  }

  it("entram no sitemap quando o site está aberto, e ficam fora antes do lançamento", () => {
    const open = sitemapFor(true, ORIGIN).map((e) => e.url);
    for (const slug of VS_SLUGS) expect(open).toContain(`${ORIGIN}/vs/${slug}`);
    const closed = sitemapFor(false, ORIGIN).map((e) => e.url);
    for (const slug of VS_SLUGS) expect(closed).not.toContain(`${ORIGIN}/vs/${slug}`);
  });

  it("o rodapé do site aponta para os três comparativos", () => {
    const footer = readFileSync(new URL("../sections/Footer.tsx", import.meta.url), "utf8");
    for (const slug of VS_SLUGS) expect(footer).toContain(`href="/vs/${slug}"`);
    expect(footer).toContain("Comparativos");
  });
});

describe("objeção ChatGPT / Claude na home", () => {
  it("aparece logo depois de \"Por que o número fecha\"", () => {
    const home = readFileSync(new URL("../../../app/(marketing)/page.tsx", import.meta.url), "utf8");
    const why = home.indexOf("<PorQueFecha />");
    const objection = home.indexOf("<ObjecaoIa />");
    expect(why).toBeGreaterThan(-1);
    expect(objection).toBeGreaterThan(why);
  });

  it("compara a IA genérica com o Vyzualize nos quatro pontos", () => {
    const html = renderToString(createElement(ObjecaoIa));
    expect(html).toContain("Já pago ChatGPT ou Claude.");
    expect(html).toContain("Por que usar o Vyzualize?");
    expect(html).toContain("Um prompt gera gráfico. Não gera critério.");
    expect(OBJECTION_POINTS).toHaveLength(4);
    for (const p of OBJECTION_POINTS) expect(html).toContain(p.title);
    expect(html).toContain("Prévia demonstrativa");
    expect(html).toContain("resumo da manhã");
    expect(html).not.toMatch(/depoimento/i);
  });
});
