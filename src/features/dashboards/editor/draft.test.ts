import { describe, expect, it } from "vitest";
import { anyDashboardTemplate } from "@/features/templates/live";
import { composePages } from "@/features/templates/dashboards/composed";
import type { PageId } from "@/features/templates/types";
import { featuresOf, recompose } from "./draft";

const t = anyDashboardTemplate("vyz-ecommerce")!;

describe("recompose", () => {
  it("sem ordem própria, segue o modelo", () => {
    expect(recompose(t, "personalizado", [], ["meta"], [])).toEqual(composePages(["meta"]));
  });

  it("mantém a ordem que a pessoa arrumou e encaixa as páginas novas na posição do modelo", () => {
    // com o Google, entra a página da Meta; o Público continua (há Meta Ads) e na ordem da pessoa
    const mine: PageId[] = ["publico", "criativos", "visao-geral", "funil"];
    const out = recompose(t, "personalizado", mine, ["meta", "google"], []);
    expect(out.indexOf("publico")).toBeLessThan(out.indexOf("criativos"));
    expect(out.indexOf("criativos")).toBeLessThan(out.indexOf("visao-geral"));
    expect(out).toContain("meta-ads");
    expect(new Set(out)).toEqual(new Set(composePages(["meta", "google"])));
  });

  it("tira as páginas da plataforma desligada e respeita o plano", () => {
    expect(recompose(t, "personalizado", composePages(["meta", "google"]), ["google"], [])).toEqual(composePages(["google"]));
    expect(recompose(t, "base", [], ["meta", "google"], ["mmm"])).not.toContain("mmm");
  });

  it("páginas personalizadas ficam onde a pessoa pôs, mesmo trocando as contas", () => {
    const mine: PageId[] = ["personalizada-1", ...composePages(["meta", "google"]), "personalizada-2"];
    const out = recompose(t, "personalizado", mine, ["google"], []);
    expect(out[0]).toBe("personalizada-1");
    expect(out.at(-1)).toBe("personalizada-2");
    expect(out.filter((p) => !p.startsWith("personalizada-"))).toEqual(composePages(["google"]));
  });

  it("recursos ligados saem das páginas", () => {
    expect(featuresOf(["visao-geral", "metas", "mmm"])).toEqual(["metas", "mmm"]);
  });
});
