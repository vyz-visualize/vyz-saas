import { describe, expect, it } from "vitest";
import { PAGE_LIBRARY, PAGES } from "./pages";
import { CUSTOM_PAGE_IDS, CUSTOM_PAGE_NAME_MAX, CUSTOM_PAGES_MAX, CUSTOM_PAGES_TIER, cleanPageTitle, isCustomPage, nextCustomPageId, titlesFor } from "./custom-pages";

describe("vagas das páginas personalizadas", () => {
  it("são cinco, no catálogo, do Avançado e em branco", () => {
    expect(CUSTOM_PAGES_MAX).toBe(5);
    for (const id of CUSTOM_PAGE_IDS) {
      expect(PAGES[id].tier).toBe(CUSTOM_PAGES_TIER);
      expect(PAGES[id].templateOnly).toBeFalsy();
      expect(PAGES[id].soon).toBeFalsy();
      // o id entra em dashboard_page_types (mesma regra do banco)
      expect(id).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });

  it("não entram na biblioteca de páginas prontas (quem cria é o editor)", () => {
    expect(PAGE_LIBRARY.some((p) => isCustomPage(p))).toBe(false);
  });

  it("isCustomPage só reconhece as vagas", () => {
    expect(isCustomPage("personalizada-1")).toBe(true);
    expect(isCustomPage("personalizada-6")).toBe(false);
    expect(isCustomPage("funil")).toBe(false);
  });
});

describe("cleanPageTitle", () => {
  it("tira espaços das pontas e os repetidos", () => {
    expect(cleanPageTitle("  Resumo   do \n mês ")).toBe("Resumo do mês");
  });
  it("corta no tamanho máximo, sem deixar espaço no fim", () => {
    const long = `${"a".repeat(CUSTOM_PAGE_NAME_MAX - 1)} bcd`;
    const out = cleanPageTitle(long);
    expect(out).toBe("a".repeat(CUSTOM_PAGE_NAME_MAX - 1));
    expect(out.length).toBeLessThanOrEqual(CUSTOM_PAGE_NAME_MAX);
  });
  it("vazio ou que não é texto vira inválido", () => {
    expect(cleanPageTitle("   ")).toBe("");
    expect(cleanPageTitle(null)).toBe("");
    expect(cleanPageTitle(12)).toBe("");
  });
});

describe("nextCustomPageId", () => {
  it("dá a primeira vaga livre, inclusive uma que ficou no meio", () => {
    expect(nextCustomPageId(["visao-geral"])).toBe("personalizada-1");
    expect(nextCustomPageId(["personalizada-1", "personalizada-3"])).toBe("personalizada-2");
  });
  it("sem vaga, null", () => {
    expect(nextCustomPageId([...CUSTOM_PAGE_IDS])).toBeNull();
  });
});

describe("titlesFor", () => {
  it("só os nomes das páginas personalizadas da lista, limpos", () => {
    expect(titlesFor(["visao-geral", "personalizada-2"], { "visao-geral": "Outro", "personalizada-1": "Fora da lista", "personalizada-2": "  Extra " })).toEqual({ "personalizada-2": "Extra" });
    expect(titlesFor(["personalizada-1"], null)).toEqual({});
    expect(titlesFor(["personalizada-1"], { "personalizada-1": "  " })).toEqual({});
  });
});
