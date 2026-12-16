// Convites "Defina a verba do mês", "Defina o alvo" e "defina a margem": link para o campo
// certo do editor para quem edita; texto normal para quem só vê. E o rótulo de edição de
// cada visual na escolha (Gráficos livres × Cards por plataforma).

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VISUALS } from "@/features/templates/dashboards/composed";
import { TargetInvite, targetHref } from "./TargetInvite";
import { visualEditing } from "./VisualBlurb";

describe("convites de meta, verba e margem", () => {
  it("quem edita: link para a aba Metas, no campo", () => {
    const html = renderToStaticMarkup(TargetInvite({ editId: "d1", field: "verba", children: "Defina a verba do mês" }));
    expect(html).toContain('href="/painel/dashboards/d1/editar?aba=metas&amp;campo=verba"');
    expect(html).toContain('data-invite="verba"');
    expect(targetHref("d1", "margem")).toBe("/painel/dashboards/d1/editar?aba=metas&campo=margem");
  });

  it("quem só vê: texto normal, sem link nem cor de link", () => {
    const html = renderToStaticMarkup(TargetInvite({ field: "meta", children: "Defina o alvo" }));
    expect(html).toBe("<span>Defina o alvo</span>");
  });
});

describe("rótulo de edição de cada visual", () => {
  it("Vyz: gráficos livres; os outros: cards por plataforma", () => {
    const byId = Object.fromEntries(VISUALS.map((v) => [v.id, visualEditing(v).label]));
    expect(byId.vyz).toBe("Gráficos livres");
    for (const id of ["pulso", "noturno", "areia", "lavanda", "fachada", "astro"]) if (byId[id]) expect(byId[id]).toBe("Cards por plataforma");
  });
});
