import { describe, expect, it } from "vitest";
import { composePages } from "@/features/templates/dashboards/composed";
import type { PageId } from "@/features/templates/types";
import { skinTabs } from "@/features/dashboards/skins/blocks";
import { datasetFor } from "@/features/dashboards/data";
import { dashboardTemplate } from "@/features/templates/dashboards";
import { creativesLanding, creativeTabs, gridFit, hasContentTab, isMergedPage, navPages, pickTab, screenOf } from "./tabs";
import { creativesHref, parseCreativesQuery } from "./query";

const WITH_ORGANIC: PageId[] = ["visao-geral", "meta-ads", "criativos", "publico", "instagram", "conteudo", "funil"];
const OLD_COMPARE: PageId[] = ["visao-geral", "criativos", "publico", "criativos-ao-vivo", "funil"];
const ONLY_ORGANIC: PageId[] = ["instagram", "conteudo"];

describe("páginas que moram dentro de Criativos", () => {
  it("com a página Criativos, o Conteúdo e o comparativo antigo saem da navegação", () => {
    expect(navPages(WITH_ORGANIC)).toEqual(["visao-geral", "meta-ads", "criativos", "publico", "instagram", "funil"]);
    expect(navPages(OLD_COMPARE)).toEqual(["visao-geral", "criativos", "publico", "funil"]);
    expect(isMergedPage(WITH_ORGANIC, "conteudo")).toBe(true);
    expect(hasContentTab(WITH_ORGANIC)).toBe(true);
  });

  it("sem a página Criativos (só orgânico), o Conteúdo segue como página", () => {
    expect(navPages(ONLY_ORGANIC)).toEqual(ONLY_ORGANIC);
    expect(isMergedPage(ONLY_ORGANIC, "conteudo")).toBe(false);
    expect(hasContentTab(ONLY_ORGANIC)).toBe(false);
  });

  it("a lista gravada não muda: nada a migrar", () => {
    const before = [...WITH_ORGANIC];
    navPages(WITH_ORGANIC);
    expect(WITH_ORGANIC).toEqual(before);
  });

  it("o link antigo de uma página que virou aba abre Criativos na aba certa", () => {
    expect(creativesLanding(WITH_ORGANIC, { page: "conteudo" as PageId, tab: "galeria" as const, ads: [] })).toEqual({ page: "criativos", tab: "conteudo", ads: [] });
    expect(creativesLanding(OLD_COMPARE, { page: "criativos-ao-vivo" as PageId, tab: "galeria" as const })).toEqual({ page: "criativos", tab: "comparativo" });
    // sem a página Criativos, o endereço fica como veio
    const q = { page: "conteudo" as PageId, tab: "galeria" as const };
    expect(creativesLanding(ONLY_ORGANIC, q)).toBe(q);
    // outra página, ou nenhuma: nada muda
    const other = { page: "publico" as PageId, tab: "comparativo" as const };
    expect(creativesLanding(WITH_ORGANIC, other)).toBe(other);
    expect(creativesLanding(WITH_ORGANIC, { page: undefined, tab: "galeria" as const }).page).toBeUndefined();
  });

  it("vale do endereço até a aba: ?pagina=conteudo", () => {
    const q = creativesLanding(WITH_ORGANIC, parseCreativesQuery({ pagina: "conteudo" }));
    expect(q).toMatchObject({ page: "criativos", tab: "conteudo" });
    expect(parseCreativesQuery({ pagina: "criativos", criativos: "conteudo" }).tab).toBe("conteudo");
    expect(creativesHref("periodo=7d&pagina=conteudo", "conteudo")).toBe("?periodo=7d&pagina=criativos&criativos=conteudo");
    expect(creativesHref("periodo=7d&pagina=conteudo", "galeria")).toBe("?periodo=7d&pagina=criativos");
  });

  it("os modelos montados pelas contas: o Conteúdo não vira aba do dashboard em nenhum visual", () => {
    const pages = composePages(["meta", "google", "instagram", "facebook"]);
    expect(pages).toContain("conteudo");
    for (const id of ["vyz-ecommerce", "lavanda-ecommerce", "pulso-ecommerce", "noturno-ecommerce", "areia-leads", "fachada-imob"]) {
      const t = dashboardTemplate(id)!;
      const ds = datasetFor({ templateId: t.id, name: t.name, client: "Cliente" }, 30);
      const tabs = skinTabs(t.skin, pages, ds);
      expect([id, tabs.includes("conteudo")]).toEqual([id, false]);
      expect([id, tabs.includes("criativos")]).toEqual([id, true]);
    }
  });
});

describe("abas de Criativos por plano", () => {
  const ids = (o: Parameters<typeof creativeTabs>[0]) => creativeTabs(o).map((t) => `${t.id}${t.locked ? ":travada" : ""}`);

  it("Avançado: Galeria e Comparativo abertos", () => {
    expect(ids({ level: "compare", upsell: true, content: false })).toEqual(["galeria", "comparativo"]);
    expect(ids({ level: "compare", upsell: false, content: false })).toEqual(["galeria", "comparativo"]);
  });

  it("Básico e Padrão no painel: o Comparativo aparece travado", () => {
    expect(ids({ level: "list", upsell: true, content: false })).toEqual(["galeria", "comparativo:travada"]);
    expect(ids({ level: "gallery", upsell: true, content: false })).toEqual(["galeria", "comparativo:travada"]);
  });

  it("Básico e Padrão no link compartilhado: sem o Comparativo (nada de oferta de plano para o cliente final)", () => {
    expect(ids({ level: "list", upsell: false, content: false })).toEqual(["galeria"]);
    expect(ids({ level: "gallery", upsell: false, content: false })).toEqual(["galeria"]);
  });

  it("o Conteúdo entra quando o dashboard tem o orgânico, em qualquer plano", () => {
    expect(ids({ level: "list", upsell: false, content: true })).toEqual(["galeria", "conteudo"]);
    expect(ids({ level: "compare", upsell: true, content: true })).toEqual(["galeria", "comparativo", "conteudo"]);
  });

  it("sem saber o plano (prévias): só a Galeria e o Conteúdo", () => {
    expect(ids({ level: null, upsell: true, content: true })).toEqual(["galeria", "conteudo"]);
  });

  it("a aba pedida só abre se existe neste dashboard", () => {
    const tabs = creativeTabs({ level: "gallery", upsell: false, content: false });
    expect(pickTab(tabs, "comparativo")).toBe("galeria");
    expect(pickTab(tabs, "conteudo")).toBe("galeria");
    expect(pickTab(tabs, undefined)).toBe("galeria");
    expect(pickTab(creativeTabs({ level: "compare", upsell: false, content: true }), "conteudo")).toBe("conteudo");
    expect(pickTab(creativeTabs({ level: "gallery", upsell: true, content: false }), "comparativo")).toBe("comparativo");
  });
});

describe("galeria em telas", () => {
  const card = { minCol: 250, rowHeight: 400, minRow: 240, gap: 12 };

  it("colunas pela largura, fileiras pela altura", () => {
    expect(gridFit(1392, 560, card)).toEqual({ cols: 5, rows: 1, per: 5, tight: false });
    expect(gridFit(1392, 830, card)).toEqual({ cols: 5, rows: 2, per: 10, tight: false });
    expect(gridFit(1052, 330, card)).toMatchObject({ cols: 4, rows: 1, per: 4, tight: false });
  });

  it("sempre pelo menos um cartão por tela", () => {
    expect(gridFit(180, 300, card)).toMatchObject({ cols: 1, rows: 1, per: 1 });
    expect(gridFit(0, 0, card)).toMatchObject({ cols: 1, rows: 1, per: 1, tight: true });
  });

  it("abaixo da altura mínima do cartão, a área fica apertada (rola por dentro, não a página)", () => {
    expect(gridFit(1052, 239, card).tight).toBe(true);
    expect(gridFit(1052, 240, card).tight).toBe(false);
  });

  it("respeita o máximo de colunas", () => {
    expect(gridFit(4000, 500, { ...card, maxCols: 6 }).cols).toBe(6);
  });

  it("a tela aberta acompanha o primeiro cartão quando a quantidade por tela muda", () => {
    expect(screenOf(0, 5)).toBe(0);
    expect(screenOf(10, 5)).toBe(2);
    expect(screenOf(10, 4)).toBe(2);
    expect(screenOf(10, 8)).toBe(1);
    expect(screenOf(-3, 5)).toBe(0);
    expect(screenOf(7, 0)).toBe(7);
  });
});
