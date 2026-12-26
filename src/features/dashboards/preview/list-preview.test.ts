// @vitest-environment happy-dom

// A lista de dashboards com as prévias: dashboard com conta ativa nunca mostra números de
// exemplo. Enquanto os reais não chegam, fica um esqueleto no lugar da miniatura; quando não há o
// que mostrar (ou a leitura falha), fica a faixa neutra das contas; quando chegam, a miniatura é
// desenhada com eles. O que o servidor pré-carregou já aparece no primeiro quadro. Sem conta,
// a amostra com o selo.

import { act, createElement, type ComponentProps } from "react";
import { renderToString } from "react-dom/server";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { sampleRows } from "@/features/analytics/preview";
import { currentTotals } from "@/features/metrics/compute";
import { datasetFromWarehouse } from "@/features/metrics/warehouse-dataset";
import { anyDashboardTemplate } from "@/features/templates/live";
import { brlCompact } from "@/lib/format";
import { DEFAULT_SETTINGS, datasetFor } from "../data";
import { DashboardsList } from "../DashboardsList";
import type { DashboardListItem } from "../model";
import type { LoadPreviews } from "./CardPreview";
import type { DashboardPreviewData } from "./model";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
// as ações do servidor não entram no teste (a lista só as chama em cliques)
vi.mock("@/server/dashboards/actions", () => ({}));
vi.mock("@/server/dashboards/preview", () => ({ loadDashboardPreviews: async () => ({ ok: false, error: { code: "teste", message: "" } }) }));
vi.mock("../NewDashboardDialog", () => ({ NewDashboardDialog: () => null }));
vi.mock("../ChangeTemplateModal", () => ({ ChangeTemplateModal: () => null }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// quem está "na tela": por padrão todos; o teste dos cartões fora da tela troca
// (o Link do Next também cria observadores: cada um com a própria lista)
let onScreen = (_el: Element) => true;
type Report = (entries: { target: Element; isIntersecting: boolean }[]) => void;
const observers: { report: Report; seen: Set<Element> }[] = [];
vi.stubGlobal(
  "IntersectionObserver",
  class {
    private self: { report: Report; seen: Set<Element> };
    constructor(report: Report) {
      this.self = { report, seen: new Set() };
      observers.push(this.self);
    }
    observe(el: Element) {
      this.self.seen.add(el);
      this.self.report([{ target: el, isIntersecting: onScreen(el) }]);
    }
    unobserve(el: Element) {
      this.self.seen.delete(el);
    }
    disconnect() {
      this.self.seen.clear();
    }
  },
);
/** A lista rolou: avisa de novo quem está na tela. */
const scrolled = () => observers.forEach((o) => o.report([...o.seen].map((target) => ({ target, isIntersecting: onScreen(target) }))));

const today = "2026-11-12";
const item = (id: string, real: boolean): DashboardListItem => ({
  id,
  templateId: "vyz-ecommerce",
  name: `Dashboard ${id}`,
  client: "Loja Verde",
  pages: ["visao-geral", "campanhas"],
  settings: DEFAULT_SETTINGS,
  live: false,
  sources: real ? [{ id: `${id}-meta`, name: "Conta da Loja Verde", platformId: "meta", isEnabled: true }] : [],
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
});

const rows = sampleRows("meta", { period: "30d", today });
const realData = (): DashboardPreviewData => ({
  dataset: datasetFromWarehouse([rows], { profile: anyDashboardTemplate("vyz-ecommerce")!.profile, today, current: rows.current, previous: rows.previous }),
  linkedPlatforms: ["meta"],
  syncedAt: null,
  syncHours: null,
  timeZone: "America/Sao_Paulo",
  metricPrefs: {},
  grid: null,
  metricGoals: [],
  brand: { color: "", hideVyz: false },
});

async function mount(items: DashboardListItem[], loadPreviews: LoadPreviews, initialPreviews?: ComponentProps<typeof DashboardsList>["initialPreviews"]) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(createElement(DashboardsList, { items, limit: 10, planLabel: "Padrão", canEdit: false, sources: [], tier: "pro", pagesTier: "pro", brand: { color: "", logoUrl: null, canEdit: false }, hasProject: true, loadPreviews, initialPreviews })),
  );
  return {
    card: (id: string) => host.querySelector(`a[href="/painel/dashboards/${id}"]`)!,
    settle: () => act(async () => void (await new Promise((r) => setTimeout(r, 0)))),
    unmount: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

/** Investimento do período, como o card mostra. */
const spend = (cents: number) => brlCompact(cents);

describe("prévia na lista de dashboards", () => {
  const sampleSpend = spend(currentTotals(datasetFor(item("real", true), 30)).spend);
  const realSpend = spend(currentTotals(realData().dataset).spend);

  it("os números de exemplo e os reais são diferentes (senão o teste não prova nada)", () => {
    expect(sampleSpend).not.toBe(realSpend);
  });

  it("com conta ativa, enquanto os números reais não chegam: um esqueleto, sem a faixa das contas nem exemplo", async () => {
    const asked: string[][] = [];
    const never: LoadPreviews = (ids) => {
      asked.push(ids);
      return new Promise(() => {});
    };
    const list = await mount([item("real", true), item("amostra", false)], never);
    await list.settle();
    const card = list.card("real");
    expect(card.querySelector("[data-preview-skeleton]")).not.toBeNull();
    expect(card.textContent).not.toContain("Dados reais · 1 conta");
    expect(card.textContent).not.toContain("Conta da Loja Verde");
    expect(card.textContent).not.toContain("Amostra");
    expect(card.textContent).not.toContain(sampleSpend);
    expect(card.querySelector("[data-preview-thumb]")).toBeNull();
    // só o dashboard com conta é pedido ao servidor; o de exemplo desenha a amostra, com o selo
    expect(asked).toEqual([["real"]]);
    expect(list.card("amostra").textContent).toContain("Amostra");
    expect(list.card("amostra").textContent).toContain(sampleSpendOf("amostra"));
    await list.unmount();
  });

  it("quando chegam, a miniatura mostra os números reais do dashboard (e nenhum de exemplo)", async () => {
    const list = await mount([item("pronto", true)], async (ids) => Object.fromEntries(ids.map((id) => [id, realData()])));
    await list.settle();
    const card = list.card("pronto");
    expect(card.querySelector("[data-preview-thumb]")).not.toBeNull();
    expect(card.textContent).toContain(realSpend);
    expect(card.textContent).not.toContain(spend(currentTotals(datasetFor(item("pronto", true), 30)).spend));
    expect(card.textContent).toContain("Dados reais");
    expect(card.textContent).not.toContain("Amostra");
    await list.unmount();
  });

  it("só os cartões que estão na tela são pedidos; os outros, quando aparecem", async () => {
    const asked: string[][] = [];
    const load: LoadPreviews = async (ids) => {
      asked.push(ids);
      return Object.fromEntries(ids.map((id) => [id, realData()]));
    };
    onScreen = (el) => !el.querySelector('a[href$="/longe"]');
    const list = await mount([item("perto", true), item("longe", true)], load);
    await list.settle();
    expect(asked).toEqual([["perto"]]);
    expect(list.card("longe").querySelector("[data-preview-thumb]")).toBeNull();
    // fora da tela e ainda sem pedido: o esqueleto, não a faixa das contas
    expect(list.card("longe").querySelector("[data-preview-skeleton]")).not.toBeNull();
    onScreen = () => true;
    await act(async () => scrolled());
    await list.settle();
    expect(asked).toEqual([["perto"], ["longe"]]);
    expect(list.card("longe").querySelector("[data-preview-thumb]")).not.toBeNull();
    await list.unmount();
  });

  it("sem dado nenhum ou com falha na leitura: continua a faixa neutra", async () => {
    const empty = await mount([item("vazio", true)], async (ids) => Object.fromEntries(ids.map((id) => [id, null])));
    await empty.settle();
    expect(empty.card("vazio").querySelector("[data-preview-thumb]")).toBeNull();
    expect(empty.card("vazio").textContent).toContain("Dados reais · 1 conta");
    await empty.unmount();

    const failed = await mount([item("falha", true)], async () => {
      throw new Error("sem rede");
    });
    await failed.settle();
    expect(failed.card("falha").querySelector("[data-preview-thumb]")).toBeNull();
    expect(failed.card("falha").textContent).toContain("Dados reais · 1 conta");
    expect(failed.card("falha").textContent).not.toContain("Amostra");
    await failed.unmount();
  });

  const key = (id: string) => `${id}:${item(id, true).updatedAt}`;

  it("pré-carregada no servidor: a miniatura real já vem no primeiro quadro (HTML do servidor), sem esqueleto nem faixa", () => {
    const html = renderToString(
      createElement(DashboardsList, {
        items: [item("pronta", true), item("semdado", true)],
        limit: 10,
        planLabel: "Padrão",
        canEdit: false,
        sources: [],
        tier: "pro",
        pagesTier: "pro",
        brand: { color: "", logoUrl: null, canEdit: false },
        hasProject: true,
        loadPreviews: () => new Promise<Record<string, DashboardPreviewData | null>>(() => {}),
        initialPreviews: { [key("pronta")]: realData(), [key("semdado")]: null },
      }),
    );
    const host = document.createElement("div");
    host.innerHTML = html;
    const pronta = host.querySelector('a[href="/painel/dashboards/pronta"]')!;
    expect(pronta.querySelector("[data-preview-thumb]")).not.toBeNull();
    expect(pronta.textContent).toContain(realSpend);
    expect(pronta.querySelector("[data-preview-skeleton]")).toBeNull();
    // pré-carregada: entra direto, sem a animação de aparecimento
    expect(pronta.querySelector("[data-preview-thumb] > div")!.className).not.toContain("fade-in");
    // o servidor disse que não há o que mostrar: a faixa neutra das contas, sem esqueleto
    const semdado = host.querySelector('a[href="/painel/dashboards/semdado"]')!;
    expect(semdado.textContent).toContain("Dados reais · 1 conta");
    expect(semdado.querySelector("[data-preview-skeleton]")).toBeNull();
  });

  it("pré-carregada no servidor: no navegador a miniatura real aparece direto e não é pedida de novo", async () => {
    const asked: string[][] = [];
    const load: LoadPreviews = (ids) => {
      asked.push(ids);
      return new Promise(() => {});
    };
    const list = await mount([item("pronta", true), item("depois", true)], load, { [key("pronta")]: realData() });
    await list.settle();
    const pronta = list.card("pronta");
    expect(pronta.querySelector("[data-preview-thumb]")).not.toBeNull();
    expect(pronta.textContent).toContain(realSpend);
    expect(pronta.textContent).not.toContain("Conta da Loja Verde");
    // só o cartão que não veio pré-carregado é pedido; enquanto isso, o esqueleto
    expect(asked).toEqual([["depois"]]);
    expect(list.card("depois").querySelector("[data-preview-skeleton]")).not.toBeNull();
    await list.unmount();
  });
});

function sampleSpendOf(id: string): string {
  return spend(currentTotals(datasetFor(item(id, false), 30)).spend);
}
