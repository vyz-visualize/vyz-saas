// @vitest-environment happy-dom

// Criativos nos dashboards com as contas ligadas (dados reais, em todos os visuais): o
// Comparativo e o Conteúdo são abas de dentro da página, não páginas à parte; o Comparativo
// segue o plano e mostra a imagem de cada criativo.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleRows } from "@/features/analytics/preview";
import { datasetFromWarehouse } from "@/features/metrics/warehouse-dataset";
import type { Tier } from "@/features/pricing/entitlements";
import { dashboardTemplate } from "@/features/templates/dashboards";
import { composePages } from "@/features/templates/dashboards/composed";
import type { PageId } from "@/features/templates/types";
import { DashboardBody } from "./DashboardBody";
import { DEFAULT_SETTINGS } from "./data";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const today = "2026-11-12";
const rows = { meta: sampleRows("meta", { period: "30d", today }), google: sampleRows("google", { period: "30d", today }) };
const IMG = "https://exemplo.test/criativo.jpg";

function datasetOf(templateId: string, image: string | null = IMG) {
  const t = dashboardTemplate(templateId)!;
  const ds = datasetFromWarehouse([rows.meta, rows.google], { profile: t.profile, today, current: rows.meta.current, previous: rows.meta.previous }, []);
  // como nas contas ligadas: cada anúncio com a imagem dele (ou sem: vídeo sem capa, link expirado)
  return { ...ds, creatives: ds.creatives.map((c) => ({ ...c, imageUrl: image })) };
}

let root: Root | null = null;
let host: HTMLElement;
type Access = { tier?: Tier | null; upsell?: boolean };
async function mount(templateId: string, pages: PageId[], o: { access?: Access; page?: PageId; image?: string | null } = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(DashboardBody, { dataset: datasetOf(templateId, o.image === undefined ? IMG : o.image), spec: { templateId, name: "Real", client: "Cliente", pages, settings: DEFAULT_SETTINGS }, initialPage: o.page ?? "criativos", creativesAccess: o.access }));
    await new Promise((r) => setTimeout(r, 20));
  });
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const tabs = () => [...host.querySelectorAll("[data-abas-criativos] button")];
const labels = () => tabs().map((b) => b.textContent);
const open = async (label: string) => {
  const b = tabs().find((x) => x.textContent === label);
  expect(b).toBeTruthy();
  await act(async () => (b as HTMLElement).click());
};

const PAID = composePages(["meta", "google"]);
const WITH_ORGANIC = composePages(["meta", "google", "instagram"]);
const VISUALS = ["vyz-ecommerce", "lavanda-ecommerce", "pulso-ecommerce", "noturno-ecommerce", "areia-leads", "fachada-imob"];

describe("Criativos com as contas ligadas: abas de dentro", () => {
  for (const id of VISUALS) {
    it(`${id}: Avançado tem Galeria e Comparativo, e o comparativo mostra a imagem de cada criativo`, async () => {
      await mount(id, PAID, { access: { tier: "avancado", upsell: true } });
      expect([id, labels()]).toEqual([id, ["Galeria", "Comparativo"]]);
      // a Galeria: os criativos em si, com a imagem
      expect(host.querySelectorAll(`img[src="${IMG}"]`).length).toBeGreaterThan(0);
      await open("Comparativo");
      const compare = host.querySelector("[data-comparativo]")!;
      expect(compare).toBeTruthy();
      // o duelo: a imagem dos dois criativos, não só o nome no seletor
      const sides = [...compare.querySelectorAll("[data-duelo-lado]")];
      expect(sides.map((s) => s.getAttribute("data-duelo-lado"))).toEqual(["a", "b"]);
      for (const s of sides) {
        expect(s.querySelector("img")?.getAttribute("src")).toBe(IMG);
        expect(s.querySelector("select")).toBeTruthy();
      }
      // o ranking: uma imagem por linha, além das duas do duelo
      expect(compare.querySelectorAll(`img[src="${IMG}"]`).length).toBeGreaterThan(3);
    });
  }

  it("criativo sem imagem: a miniatura neutra no lugar, nunca um buraco", async () => {
    await mount("vyz-ecommerce", PAID, { access: { tier: "avancado", upsell: true }, image: null });
    await open("Comparativo");
    const sides = [...host.querySelectorAll("[data-comparativo] [data-duelo-lado]")];
    expect(sides).toHaveLength(2);
    for (const s of sides) {
      expect(s.querySelector("img")).toBeNull();
      expect(s.querySelector("[data-sem-imagem]")).toBeTruthy();
    }
  });

  it("Padrão no painel: o Comparativo aparece travado e abre a amostra com o caminho para liberar", async () => {
    await mount("vyz-ecommerce", PAID, { access: { tier: "pro", upsell: true } });
    expect(labels()).toEqual(["Galeria", "Comparativo"]);
    expect(tabs()[1].querySelector('[aria-label="recurso de outro plano"]')).toBeTruthy();
    await open("Comparativo");
    expect(host.textContent).toContain("Compare criativos lado a lado");
    expect(host.textContent).toContain("Liberar no Avançado");
    expect(host.querySelector("[data-duelo-lado]")).toBeNull();
  });

  it("Padrão no link compartilhado: sem o Comparativo e sem oferta de plano", async () => {
    await mount("vyz-ecommerce", PAID, { access: { tier: "pro", upsell: false } });
    expect(host.querySelector("[data-abas-criativos]")).toBeNull();
    expect(host.textContent).not.toContain("Liberar");
  });

  it("sem saber o plano (prévias): a página de Criativos como sempre, sem abas", async () => {
    await mount("vyz-ecommerce", PAID);
    expect(host.querySelector("[data-abas-criativos]")).toBeNull();
  });

  it("dashboard já gravado com a página antiga do comparativo: ela vira a aba, e o link antigo abre nela", async () => {
    const stored: PageId[] = ["visao-geral", "criativos", "publico", "criativos-ao-vivo", "funil"];
    await mount("vyz-ecommerce", stored, { page: "criativos-ao-vivo" });
    expect(labels()).toEqual(["Galeria", "Comparativo"]);
    expect(host.querySelector("[data-criativos-aba]")?.getAttribute("data-criativos-aba")).toBe("comparativo");
    expect(host.querySelectorAll("[data-duelo-lado]")).toHaveLength(2);
  });

  it("o plano manda também no dashboard antigo: fora do Avançado, a aba fica travada", async () => {
    const stored: PageId[] = ["visao-geral", "criativos", "publico", "criativos-ao-vivo", "funil"];
    await mount("vyz-ecommerce", stored, { page: "criativos-ao-vivo", access: { tier: "pro", upsell: true } });
    expect(host.querySelector("[data-duelo-lado]")).toBeNull();
    expect(host.textContent).toContain("Liberar no Avançado");
  });
});

describe("Conteúdo dentro de Criativos", () => {
  for (const id of VISUALS) {
    it(`${id}: com o orgânico, o Conteúdo é aba de Criativos (e o link antigo abre nela)`, async () => {
      expect(WITH_ORGANIC).toContain("conteudo");
      await mount(id, WITH_ORGANIC, { access: { tier: "avancado", upsell: true } });
      expect([id, labels()]).toEqual([id, ["Galeria", "Comparativo", "Conteúdo"]]);
      await act(async () => root?.unmount());
      await mount(id, WITH_ORGANIC, { access: { tier: "base", upsell: false }, page: "conteudo" });
      expect([id, labels()]).toEqual([id, ["Galeria", "Conteúdo"]]);
      const on = tabs().find((b) => b.getAttribute("aria-current") === "page" || b.getAttribute("aria-pressed") === "true" || b.getAttribute("aria-selected") === "true");
      expect([id, on?.textContent]).toEqual([id, "Conteúdo"]);
    });
  }

  it("só orgânico (sem a página Criativos): o Conteúdo segue como página", async () => {
    const pages = composePages(["instagram"]);
    expect(pages).toEqual(["instagram", "conteudo"]);
    await mount("vyz-ecommerce", pages, { page: "conteudo", access: { tier: "base", upsell: true } });
    expect(host.querySelector("[data-abas-criativos]")).toBeNull();
    expect(host.textContent?.length).toBeGreaterThan(0);
  });
});
