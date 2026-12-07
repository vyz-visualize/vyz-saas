import { describe, expect, it } from "vitest";
import { resolvePages, type PagesCurrent } from "./pages-change";

const current: PagesCurrent = {
  allPages: ["visao-geral", "campanhas", "funil", "personalizada-1"],
  hiddenPages: ["funil"],
  pageTitles: { "personalizada-1": "Resumo" },
};
const all = [...current.allPages];

/** Resolve e exige que tenha dado certo. */
function ok(asked: Parameters<typeof resolvePages>[1], canAddCustom = true, from: PagesCurrent = current) {
  const r = resolvePages(from, asked, canAddCustom);
  if (!r.ok) throw new Error(r.code);
  return r;
}

describe("resolvePages", () => {
  it("a mesma lista, as mesmas ocultas e os mesmos nomes: nada mudou", () => {
    const r = ok({ pages: all, hiddenPages: ["funil"], pageTitles: { "personalizada-1": "Resumo" } });
    expect(r.same).toBe(true);
    expect(r.sameList).toBe(true);
    expect(r.hidden).toEqual(["funil"]);
    expect(r.titles).toEqual({ "personalizada-1": "Resumo" });
    expect(r.standard).toEqual(["visao-geral", "campanhas", "funil"]);
  });

  it("sem dizer as ocultas e os nomes, ficam como estão", () => {
    const r = ok({ pages: all });
    expect(r.same).toBe(true);
    expect(r.hidden).toEqual(["funil"]);
    expect(r.titles).toEqual({ "personalizada-1": "Resumo" });
  });

  it("ocultar e mostrar muda só as ocultas (a lista é a mesma: a regra do plano não roda de novo)", () => {
    const r = ok({ pages: all, hiddenPages: ["campanhas"] });
    expect(r.sameList).toBe(true);
    expect(r.same).toBe(false);
    expect(r.hidden).toEqual(["campanhas"]);
    expect(ok({ pages: all, hiddenPages: [] }).hidden).toEqual([]);
  });

  it("oculta que não está na lista é ignorada", () => {
    expect(ok({ pages: ["visao-geral", "campanhas"], hiddenPages: ["funil", "publico"] }).hidden).toEqual([]);
  });

  it("tem de sobrar uma página visível", () => {
    expect(resolvePages(current, { pages: all, hiddenPages: all }, true)).toEqual({ ok: false, code: "dashboard:no_visible_page" });
    expect(resolvePages(current, { pages: ["funil"] }, true)).toEqual({ ok: false, code: "dashboard:no_visible_page" });
  });

  it("lista vazia é recusada; repetida conta uma vez", () => {
    expect(resolvePages(current, { pages: [] }, true)).toEqual({ ok: false, code: "dashboard:no_pages" });
    expect(ok({ pages: ["visao-geral", "visao-geral", "campanhas"] }).pages).toEqual(["visao-geral", "campanhas"]);
  });

  it("trocar a ordem muda a lista", () => {
    const r = ok({ pages: ["personalizada-1", "visao-geral", "campanhas", "funil"] });
    expect(r.sameList).toBe(false);
    expect(r.same).toBe(false);
  });

  it("renomear a página personalizada (nome limpo); nome em branco mantém o de antes", () => {
    const r = ok({ pages: all, pageTitles: { "personalizada-1": "  Fechamento   do mês " } });
    expect(r.titles).toEqual({ "personalizada-1": "Fechamento do mês" });
    expect(r.same).toBe(false);
    expect(r.sameList).toBe(true);
    expect(ok({ pages: all, pageTitles: { "personalizada-1": "  " } }).titles).toEqual({ "personalizada-1": "Resumo" });
  });

  it("página personalizada nova: só com o plano e com nome", () => {
    const asked = { pages: [...all, "personalizada-2"], pageTitles: { "personalizada-2": "Extra" } };
    expect(resolvePages(current, asked, false)).toEqual({ ok: false, code: "plan:custom_page" });
    expect(ok(asked, true).titles).toEqual({ "personalizada-1": "Resumo", "personalizada-2": "Extra" });
    expect(resolvePages(current, { pages: [...all, "personalizada-2"] }, true)).toEqual({ ok: false, code: "dashboard:page_title" });
  });

  it("sem o plano, as que já existem ficam: dá para ocultar, renomear, reordenar e apagar", () => {
    const r = ok({ pages: ["personalizada-1", "visao-geral", "campanhas", "funil"], hiddenPages: ["personalizada-1"], pageTitles: { "personalizada-1": "Outro" } }, false);
    expect(r.hidden).toEqual(["personalizada-1"]);
    expect(r.titles).toEqual({ "personalizada-1": "Outro" });
    const gone = ok({ pages: ["visao-geral", "campanhas", "funil"] }, false);
    expect(gone.removedCustom).toEqual(["personalizada-1"]);
    expect(gone.titles).toEqual({});
    // apagada, voltar com ela é criar de novo (precisa do plano)
    expect(resolvePages({ allPages: ["visao-geral"], hiddenPages: [], pageTitles: {} }, { pages: ["visao-geral", "personalizada-1"], pageTitles: { "personalizada-1": "Resumo" } }, false)).toEqual({ ok: false, code: "plan:custom_page" });
  });

  it("removedCustom só lista as personalizadas que saíram", () => {
    expect(ok({ pages: ["visao-geral", "personalizada-1"] }).removedCustom).toEqual([]);
  });
});
