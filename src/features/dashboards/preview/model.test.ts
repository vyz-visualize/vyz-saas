import { describe, expect, it } from "vitest";
import { sampleRows } from "@/features/analytics/preview";
import { datasetFromWarehouse } from "@/features/metrics/warehouse-dataset";
import { anyDashboardTemplate } from "@/features/templates/live";
import type { PageId } from "@/features/templates/types";
import type { SourceExtras } from "../SourcePages";
import { hasNumbers, previewSource, previewTab, sourceReady } from "./model";

// Regra da prévia na lista: dashboard com conta ativa nunca aparece com números de exemplo.

const today = "2026-11-12";
const meta = sampleRows("meta", { period: "30d", today });
const range = { current: meta.current, previous: meta.previous };
const extras = (over: Partial<SourceExtras> = {}): SourceExtras => ({ ...range, currency: "BRL", analytics: [], organic: {}, ...over });

describe("de onde vêm os números da prévia", () => {
  it("sem conta ativa ligada: a amostra do modelo", () => {
    expect(previewSource({ live: false, sources: [] })).toBe("sample");
    expect(previewSource({ live: false, sources: [{ isEnabled: false }] })).toBe("sample");
  });

  it("com conta ativa: só os números reais, nunca a amostra", () => {
    expect(previewSource({ live: false, sources: [{ isEnabled: true }] })).toBe("real");
    expect(previewSource({ live: false, sources: [{ isEnabled: false }, { isEnabled: true }] })).toBe("real");
  });

  it('dashboard "ao vivo" antigo: sem prévia (a faixa das contas)', () => {
    expect(previewSource({ live: true, sources: [] })).toBe("neutral");
    expect(previewSource({ live: true, sources: [{ isEnabled: true }] })).toBe("neutral");
  });
});

describe("a primeira aba na prévia", () => {
  const lavanda = anyDashboardTemplate("lavanda-leads")!;
  const vyz = anyDashboardTemplate("vyz-ecommerce")!;

  it("é a primeira aba do dashboard (a que abre ao clicar); sem abas gravadas, a do modelo", () => {
    expect(previewTab(vyz, ["campanhas", "visao-geral"])).toEqual({ kind: "grid", page: "campanhas" });
    expect(previewTab(vyz, [])).toEqual({ kind: "grid", page: vyz.pages[0] });
  });

  it("modelo com visual próprio: a aba do visual quando ela é a primeira; senão, os blocos padrão", () => {
    expect(previewTab(lavanda, lavanda.pages)).toEqual({ kind: "skin", page: lavanda.pages[0] });
    expect(previewTab(lavanda, ["funil", lavanda.pages[0]])).toEqual({ kind: "grid", page: "funil" });
  });

  it("página personalizada na frente: sem prévia (a miniatura não desenha a grade dela)", () => {
    expect(previewTab(vyz, ["personalizada-1", "visao-geral"])).toEqual({ kind: "none", page: "personalizada-1" });
    expect(previewTab(lavanda, ["personalizada-1", lavanda.pages[0]])).toEqual({ kind: "none", page: "personalizada-1" });
  });

  it("abas das fontes pedem a fonte ligada; recursos do Avançado ficam sem prévia", () => {
    expect(previewTab(vyz, ["site"])).toEqual({ kind: "source", page: "site" });
    for (const page of ["mmm", "previsao", "criativos-ao-vivo"] as PageId[]) expect(previewTab(vyz, [page]).kind).toBe("none");
  });

  it("aba de fonte sem a conta dela ligada não tem prévia (o dashboard mostraria exemplo ali)", () => {
    const site = previewTab(vyz, ["site"]);
    expect(sourceReady(site, undefined)).toBe(false);
    expect(sourceReady(site, extras())).toBe(false);
    expect(sourceReady(site, extras({ analytics: [{ date: today, channel: "Direct", sessions: 10, users: 8, engagedSessions: 5, keyEvents: 1, transactions: 0, revenue: 0 }] }))).toBe(true);
    expect(sourceReady(previewTab(vyz, ["instagram"]), extras())).toBe(false);
    // abas de anúncio não dependem das fontes
    expect(sourceReady(previewTab(vyz, ["visao-geral"]), undefined)).toBe(true);
  });
});

describe("há número para mostrar?", () => {
  const profile = anyDashboardTemplate("vyz-ecommerce")!.profile;
  const empty = { ...meta, accountDaily: [], campaigns: [], campaignDaily: [], ads: [], adDaily: [], breakdownDaily: [], searchTermDaily: [], products: [], productDaily: [] };

  it("conta com movimento: sim", () => {
    expect(hasNumbers({ dataset: datasetFromWarehouse([meta], { profile, today, ...range }) })).toBe(true);
  });

  it("conta ligada que ainda não sincronizou nada: não (fica a faixa neutra, não um dashboard zerado)", () => {
    expect(hasNumbers({ dataset: datasetFromWarehouse([empty], { profile, today, ...range }) })).toBe(false);
  });

  it("sem anúncio mas com site ou orgânico reais: sim", () => {
    const dataset = datasetFromWarehouse([empty], { profile, today, ...range });
    expect(hasNumbers({ dataset, sourceExtras: extras() })).toBe(false);
    expect(hasNumbers({ dataset, sourceExtras: extras({ analytics: [{ date: today, channel: "Direct", sessions: 10, users: 8, engagedSessions: 5, keyEvents: 1, transactions: 0, revenue: 0 }] }) })).toBe(true);
  });
});
