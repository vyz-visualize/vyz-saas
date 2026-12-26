// @vitest-environment happy-dom

// Criativos sem paginação (todos na grade, no scroll da página) e o ordenador por métrica.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CreativeVM } from "../types";
import type { Creative } from "@/features/metrics/source";
import { CreativeGallery } from "./CreativeGallery";
import { CreativesWidget } from "@/features/dashboards/widgets/CreativesWidget";
import { SkinCreatives } from "@/features/dashboards/skins/CreativeViews";
import { fromDataset } from "./card-metrics";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
    unobserve() {}
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
});

const mount = async (el: React.ReactElement) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(el));
};

const galleryCard = (id: string, name: string, spend: number, clicks: number, impressions: number): CreativeVM => ({
  id,
  name,
  campaignName: "Campanha",
  format: "Imagem",
  status: "active",
  headline: null,
  thumbnailUrl: null,
  spend,
  value: 0,
  conversions: 1,
  roas: 0,
  result: { label: "leads", value: 1 },
  costPerResult: spend,
  hasRevenue: false,
  linkCtr: clicks / impressions,
  frequency: 1.2,
  hookRate: null,
  holdRate: null,
  fatigue: null,
  ctrSpark: [],
  raw: { impressions, reach: null, clicks, linkClicks: clicks, cpm: null, cpc: null, videoViews: null, thruplays: null, p25: null, p50: null, p75: null, p100: null },
});

const dsCreative = (id: string, name: string, spend: number, clicks: number, impressions: number): Creative => ({ id, name, format: "Imagem", platform: "meta", spend, impressions, clicks, conversions: 1, frequency: 1.1, tone: 0 });

const names = () => [...host.querySelectorAll("article")].map((a) => a.getAttribute("aria-label") ?? a.querySelector("p")?.textContent ?? "");

const choose = async (value: string) => {
  const select = host.querySelector<HTMLSelectElement>("[data-ordenar-criativos] select")!;
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

const noPager = () => {
  expect(host.querySelector("[data-gallery-pager]")).toBeNull();
  expect(host.querySelector("[data-paged-grid]")).toBeNull();
  expect(host.textContent).not.toMatch(/\d+ a \d+ de \d+/);
};

// seis anúncios: antes a tela encaixada mostrava 5 e paginava
const six = [
  galleryCard("1", "Alfa", 100, 10, 10000),
  galleryCard("2", "Beta", 600, 20, 10000),
  galleryCard("3", "Gama", 300, 90, 10000),
  galleryCard("4", "Delta", 200, 5, 10000),
  galleryCard("5", "Épsilon", 500, 40, 10000),
  galleryCard("6", "Zeta", 400, 30, 10000),
];

describe("galeria de criativos", () => {
  it("mostra todos os anúncios, sem paginação, com o dropdown de ordenação", async () => {
    await mount(createElement(CreativeGallery, { data: { gallery: six, hideSpend: false, currency: "BRL", breakEvenRoas: 2.5 }, fit: true }));
    expect(host.querySelectorAll("article")).toHaveLength(6);
    noPager();
    const options = [...host.querySelectorAll("[data-ordenar-criativos] option")].map((o) => o.textContent);
    expect(options).toEqual(expect.arrayContaining(["Investimento", "Leads", "Custo por lead", "CTR", "CPC", "CPM", "Impressões", "Cliques", "Frequência"]));
    expect(options).not.toContain("ROAS");
  });

  it("trocar a ordenação reordena os cards; inverter muda a direção", async () => {
    await mount(createElement(CreativeGallery, { data: { gallery: six, hideSpend: false, currency: "BRL", breakEvenRoas: 2.5 } }));
    expect(names().map((n) => n.trim())).toEqual(["Beta", "Épsilon", "Zeta", "Gama", "Delta", "Alfa"]);
    await choose("ctr");
    expect(names().map((n) => n.trim())).toEqual(["Gama", "Épsilon", "Zeta", "Beta", "Alfa", "Delta"]);
    const dir = host.querySelector<HTMLButtonElement>("[data-ordenar-criativos] button")!;
    expect(dir.dataset.direcao).toBe("desc");
    await act(async () => dir.click());
    expect(dir.dataset.direcao).toBe("asc");
    expect(names().map((n) => n.trim())[0]).toBe("Delta");
    await choose("cpc");
    // CPC começa do menor para o maior
    expect(host.querySelector<HTMLButtonElement>("[data-ordenar-criativos] button")!.dataset.direcao).toBe("asc");
  });
});

describe("Anúncios do período (dashboards de modelo)", () => {
  const creatives = six.map((c, i) => dsCreative(c.id, c.name, c.spend ?? 0, c.raw!.clicks, c.raw!.impressions + i));
  const ctx = { ds: { creatives }, profile: "ecommerce", hideSpend: false } as never;

  it("mostra todos os anúncios sem paginação e ordena pelo dropdown", async () => {
    await mount(createElement(CreativesWidget, { ctx }));
    expect(host.querySelectorAll("article")).toHaveLength(6);
    noPager();
    expect(host.textContent).toContain("6 anúncios");
    expect(host.querySelector("[data-ordenar-criativos] select")).not.toBeNull();
    expect(names()).toEqual(["Beta", "Épsilon", "Zeta", "Gama", "Delta", "Alfa"]);
    await choose("ctr");
    expect(names()[0]).toBe("Gama");
  });
});

describe("visuais (Pulso, Noturno, Areia, Fachada, Lavanda)", () => {
  const list = fromDataset({ creatives: six.map((c) => dsCreative(c.id, c.name, c.spend ?? 0, c.raw!.clicks, c.raw!.impressions)) }, "leads");
  for (const kind of ["pulso", "noturno", "areia", "fachada", "lavanda"] as const) {
    it(`${kind}: todos os criativos, sem paginação, e o ordenador reordena`, async () => {
      await mount(createElement(SkinCreatives, { kind, list, fit: true }));
      expect(host.querySelectorAll("article").length).toBe(6);
      noPager();
      const select = host.querySelector<HTMLSelectElement>("[data-ordenar-criativos] select")!;
      expect(select).not.toBeNull();
      expect(select.value).toBe("modelo");
      await choose("spend");
      const order = [...host.querySelectorAll("article")].map((a) => a.textContent ?? "");
      expect(order[0]).toContain("Beta");
      expect(host.querySelectorAll("article").length).toBe(6);
    });
  }
});
