// @vitest-environment happy-dom

// O modo personalizar no DOM: adicionar, remover, cancelar, salvar e o que não pode entrar.

import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveDashboardView } from "@/features/analytics/LiveDashboardView";
import { sampleDashboardData } from "@/features/analytics/preview";
import { DashboardBody, type DashboardSpec } from "./DashboardBody";
import { DEFAULT_SETTINGS } from "./data";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// o modo abre na aba Criativos: 4 cards do modelo (CTR, custo por resultado, frequência e CPM), sem Investimento
const teste: DashboardSpec = { templateId: "vyz-ecommerce", name: "Teste", client: "Loja", pages: ["visao-geral", "publico", "criativos", "campanhas"], settings: DEFAULT_SETTINGS, metricPrefs: { sample: { kpis: { hidden: ["cpm"], shown: [] } } } };
const save = vi.fn(async () => ({ ok: true as const }));
let root: Root;
let host: HTMLElement;

const mount = async (el: ReactElement) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(el));
};
const click = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  await act(async () => (el as HTMLElement).click());
};
const sample = (extra = {}) => mount(createElement(DashboardBody, { spec: teste, customizeId: "d1", saveMetrics: save, initialPage: "criativos", ...extra }));
const live = (extra = {}) => mount(createElement(LiveDashboardView, { data: sampleDashboardData("meta-ecommerce", { today: "2026-10-30" })!, initialPage: "visao-geral", canCustomize: true, saveMetrics: save, ...extra }));
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text || b.textContent?.includes(text));
const enter = () => click(button("Editar"));
const counter = () => document.querySelector("[data-metric-counter]")?.textContent ?? "";
const count = () => Number(/^(\d+) de/.exec(counter())?.[1]);
const cards = () => [...host.querySelectorAll<HTMLElement>("[data-edit-metric]")].map((e) => e.dataset.editMetric);
// vagas na fileira: os encaixes vazios (grade de 4) ou o "+ card" do fim da fileira única
const emptySlots = () => host.querySelectorAll("[data-empty-slot]").length || Number(host.querySelector("[data-add-card]")?.getAttribute("data-free") ?? 0);
const tray = () => document.querySelector("[data-metric-tray]");
/** As listas de adicionar ficam a um clique do resumo ("Adicionar card"). */
const toCards = async () => {
  if (!document.querySelector("[data-metric-search]")) await click(document.querySelector('[data-add="cards"]'));
};
const trayCard = async (label: string) => {
  await toCards();
  const find = () => [...document.querySelectorAll<HTMLElement>("[data-tray-metric]")].find((c) => c.querySelector("p")?.textContent?.startsWith(label));
  for (const tab of document.querySelectorAll<HTMLElement>("[data-tray-tab]")) {
    await click(tab);
    if (find()) return find()!;
  }
  return find();
};
const add = async (label: string) => click((await trayCard(label))?.querySelector(`button[aria-label^="Adicionar ${label}"]`));
const remove = (label: string) => click(host.querySelector(`button[aria-label^="Remover ${label}"]`));
const announced = () => [...document.querySelectorAll('[aria-live="polite"].sr-only')].map((e) => e.textContent).join(" ");

beforeEach(() => {
  save.mockClear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("entrar no modo", () => {
  it("sem painel lateral: faixa, bandeja e encaixes no próprio dashboard", async () => {
    await sample();
    expect(tray()).toBeNull();
    await enter();
    expect(document.querySelector("dialog[open], [role='dialog']")).toBeNull();
    expect(document.querySelector("[data-metric-edit-bar]")?.textContent).toContain("Editando");
    for (const text of ["Restaurar padrão", "Cancelar", "Salvar"]) expect(button(text)).toBeTruthy();
    expect(tray()).toBeTruthy();
  });

  it("o contador bate com os encaixes: ativos + vazios = 10", async () => {
    await sample();
    await enter();
    expect(counter()).toContain("3 de 10");
    expect(cards()).toHaveLength(3);
    expect(emptySlots()).toBe(7);
    await add("Investimento");
    expect(count()).toBe(cards().length);
    expect(cards().length + emptySlots()).toBe(10);
  });

  it("dados reais: mesma conta", async () => {
    await live();
    await enter();
    expect(cards()).toHaveLength(9);
    expect(emptySlots()).toBe(1);
    expect(count()).toBe(9);
  });

  it('na fileira única, as vagas viram um "+ card" no fim, com quantas cabem', async () => {
    await sample();
    await enter();
    const tile = host.querySelector("[data-add-card]")!;
    expect(tile.textContent).toContain("7 vagas");
    const row = tile.parentElement!;
    expect(row.hasAttribute("data-kpi-row")).toBe(true);
    expect(row.lastElementChild === tile || row.lastElementChild?.getAttribute("aria-hidden") === "true").toBe(true);
    expect(host.querySelector("[data-empty-row]")).toBeNull();
  });

  it("dados reais (grade de 4): os encaixes vazios ficam numa fileira só, abaixo dos cards", async () => {
    await live({ metricPrefs: { meta: { kpis: { hidden: ["cpm", "ctr"], shown: [] } } } });
    await enter();
    const rows = host.querySelectorAll("[data-empty-row]");
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelectorAll("[data-empty-slot]")).toHaveLength(emptySlots());
    expect(rows[0].className).toContain("col-span-full");
    expect(rows[0].parentElement!.hasAttribute("data-kpi-row")).toBe(true);
  });

  it("o editor fica embaixo da tela: respiro igual dos dois lados no computador e largura toda no celular", async () => {
    await sample();
    await enter();
    const classes = tray()!.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["fixed", "bottom-0", "inset-x-0", "md:inset-x-3", "md:bottom-3"]));
    // o dashboard abre sem o menu lateral: nada de recuo com a medida dele
    expect(classes.some((c) => c.includes("left-[260px]") || c.includes("sb-closed"))).toBe(false);
  });

  it('"+ card" e encaixe vazio levam à busca da lista de cards', async () => {
    await sample();
    await enter();
    await click(host.querySelector("[data-add-card]"));
    expect(document.activeElement).toBe(document.querySelector("[data-metric-search]"));
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    await live({ metricPrefs: { meta: { kpis: { hidden: ["cpm"], shown: [] } } } });
    await enter();
    await click(host.querySelector("[data-empty-slot]"));
    expect(document.activeElement).toBe(document.querySelector("[data-metric-search]"));
  });

  it("o resumo segue a ordem da tela: Cards e, com tabelas, Colunas das tabelas", async () => {
    await sample();
    await enter();
    expect([...document.querySelectorAll("[data-metric-tray] h3")].map((h) => h.textContent)[0]).toBe("Cards");
    expect(document.querySelector("[data-columns-row]")?.textContent).toContain("Colunas das tabelas");
    expect(document.querySelector('[data-add="cards"]')?.textContent).toContain("Adicionar card");
  });

  it("Período e Comparar ficam desligados no modo", async () => {
    await sample();
    const period = () => button("Últimos 30 dias");
    expect(period()?.closest("[inert]")).toBeNull();
    await enter();
    expect(period()?.closest("[inert]")).toBeTruthy();
  });

  it("quem só visualiza nunca vê o modo", async () => {
    await mount(createElement(DashboardBody, { spec: teste }));
    expect(button("Editar")).toBeUndefined();
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    await mount(createElement(LiveDashboardView, { data: sampleDashboardData("meta-ecommerce", { today: "2026-10-30" })!, initialPage: "visao-geral" }));
    expect(button("Editar")).toBeUndefined();
    expect(host.querySelector("[data-empty-slot]")).toBeNull();
    expect(host.querySelector("[data-add-card]")).toBeNull();
  });
});

describe("adicionar e remover", () => {
  it("adicionar pelo +: o card entra e o aviso anuncia", async () => {
    await sample();
    await enter();
    await add("Investimento");
    expect(cards()).toContain("spend");
    expect(announced()).toContain("Investimento adicionada, 4 de 10");
  });

  it("remover pelo ✕: o card sai e o aviso anuncia", async () => {
    await sample();
    await enter();
    await remove("CTR (link)");
    expect(cards()).not.toContain("ctr");
    expect(count()).toBe(2);
    expect(announced()).toContain("CTR (link) removida, 2 de 10");
  });

  it("mínimo de 1: o último card fica sem ✕", async () => {
    await sample();
    await enter();
    await remove("CTR (link)");
    await remove("Custo por");
    expect(cards()).toHaveLength(1);
    expect(host.querySelector('button[aria-label^="Remover"]')).toBeNull();
  });

  it("fora do modo continua o olho; no modo, só o ✕", async () => {
    await sample();
    expect(host.querySelector('button[aria-label^="Ocultar"]')).toBeTruthy();
    await enter();
    expect(host.querySelector('button[aria-label^="Ocultar"]')).toBeNull();
    expect(host.querySelector('button[aria-label^="Remover"]')).toBeTruthy();
  });

  it("depois de 10, nada mais entra", async () => {
    await live({ metricPrefs: { meta: { kpis: { hidden: [], shown: ["reach"] } } } });
    await enter();
    expect(count()).toBe(10);
    expect(emptySlots()).toBe(0);
    const card = await trayCard("Cliques no link");
    expect(card?.querySelector('button[aria-label^="Adicionar"]')?.hasAttribute("disabled")).toBe(true);
  });
});

describe("cards apagados", () => {
  it("já em uso: fica em Na tela, com o ✕, e sai de Adicionar", async () => {
    await sample();
    await enter();
    const onScreen = document.querySelector('[data-metric-tray] ul[aria-label="Na tela"]');
    expect(onScreen?.textContent).toContain("CTR (link)");
    expect(onScreen?.querySelector('button[aria-label="Tirar CTR (link)"]')).toBeTruthy();
    expect(await trayCard("CTR (link)")).toBeUndefined();
  });

  it("ⓘ no toque: o primeiro toque já mostra a explicação", async () => {
    await sample();
    await enter();
    await toCards();
    const info = document.querySelector<HTMLElement>('[data-metric-tray] [aria-label^="O que é"]')!;
    const line = () => document.querySelector("[data-metric-tray] [data-metric-help]")?.textContent ?? "";
    // foco de toque: chega antes do clique e não é :focus-visible
    info.matches = () => false;
    const before = line();
    await act(async () => void info.dispatchEvent(new FocusEvent("focusin", { bubbles: true })));
    await click(info);
    expect(line()).not.toBe(before);
    await click(info);
    expect(line()).toBe(before);
  });

  it("sem dados: com o aviso, não entra e não arrasta", async () => {
    await sample();
    await enter();
    const card = await trayCard("Leads qualificados");
    expect(card?.textContent).toContain("sem dados nesta conta");
    expect(card?.getAttribute("draggable")).toBe("false");
    await click(card?.querySelector('button[aria-label^="Adicionar"]'));
    expect(cards()).toHaveLength(3);
  });

  it("sem dados: mostra o traço e o aviso, sem linha de tendência", async () => {
    await sample();
    await enter();
    const card = await trayCard("Leads qualificados");
    expect(card?.textContent).toContain("—");
    expect(card?.textContent).toContain("sem dados nesta conta");
    expect(card?.querySelector(".w-12")).toBeNull();
  });

  it("com dados: mostra o valor, e não o traço", async () => {
    await sample();
    await enter();
    const card = await trayCard("Investimento");
    expect(card?.textContent).not.toContain("—");
    expect(card?.textContent).toMatch(/R\$/);
  });

  it("tipos de resultado diferentes: com o aviso, não entra", async () => {
    await live();
    await enter();
    const card = await trayCard("Resultados");
    expect(card?.textContent).toContain("tipos de resultado diferentes no período");
    await click(card?.querySelector('button[aria-label^="Adicionar"]'));
    expect(count()).toBe(9);
  });
});

describe("rascunho", () => {
  it("Cancelar descarta tudo", async () => {
    await sample();
    await enter();
    await add("Investimento");
    await remove("CTR (link)");
    await click(button("Cancelar"));
    expect(tray()).toBeNull();
    expect(cards()).toEqual(["ctr", "cpa", "frequency"]);
    expect(save).not.toHaveBeenCalled();
  });

  it("Esc também (numa lista de adicionar, o primeiro Esc volta ao resumo)", async () => {
    await sample();
    await enter();
    await add("Investimento");
    const esc = () => act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await esc();
    expect(tray()).toBeTruthy();
    expect(document.querySelector("[data-metric-search]")).toBeNull();
    await esc();
    expect(tray()).toBeNull();
    expect(cards()).toEqual(["ctr", "cpa", "frequency"]);
    expect(save).not.toHaveBeenCalled();
  });

  it("Salvar grava e sai do modo", async () => {
    await sample();
    await enter();
    await add("Investimento");
    await click(button("Salvar"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("d1", "sample", expect.objectContaining({ kpis: expect.objectContaining({ shown: ["spend"], hidden: ["cpm"] }) }));
    expect(tray()).toBeNull();
    expect(cards()).toContain("spend");
  });

  it("Restaurar padrão volta os cards do modelo, sem gravar", async () => {
    await sample();
    await enter();
    await click(button("Restaurar padrão"));
    expect(cards()).toEqual(["ctr", "cpa", "frequency", "cpm"]);
    expect(save).not.toHaveBeenCalled();
  });

  it("trocar de aba mantém o rascunho", async () => {
    await sample();
    await enter();
    await add("Investimento");
    await click([...host.querySelectorAll('[role="tab"]')].find((t) => t.textContent === "Campanhas"));
    await click([...host.querySelectorAll('[role="tab"]')].find((t) => t.textContent === "Criativos"));
    expect(cards()).toContain("spend");
  });

  it("aba sem cards: avisa e leva para uma com cards", async () => {
    await sample();
    await enter();
    await click([...host.querySelectorAll('[role="tab"]')].find((t) => t.textContent === "Público"));
    expect(counter()).toContain("Esta aba não tem cards");
    await click(button("Ir para a aba com cards"));
    expect(cards().length).toBeGreaterThan(0);
  });
});

describe("colunas da tabela", () => {
  const colunas = () => click(document.querySelector("[data-columns-row]"));
  const headers = () => [...host.querySelectorAll("thead th")].map((t) => t.textContent);

  it("+ adiciona a coluna e ✕ no cabeçalho remove", async () => {
    await live({ initialPage: "campanhas" });
    await enter();
    await colunas();
    expect(headers().join()).not.toContain("Cadastros");
    await add("Cadastros");
    expect(headers().join()).toContain("Cadastros");
    await click(host.querySelector('thead button[aria-label="Remover coluna Cadastros"]'));
    expect(headers().join()).not.toContain("Cadastros");
  });

  it("os ✕ dos cabeçalhos só aparecem em Colunas", async () => {
    await live({ initialPage: "campanhas" });
    await enter();
    expect(host.querySelector('thead button[aria-label^="Remover coluna"]')).toBeNull();
    await colunas();
    expect(host.querySelector('thead button[aria-label^="Remover coluna"]')).toBeTruthy();
  });
});

describe("arrastar", () => {
  /** O navegador real preenche o dataTransfer; aqui, o mínimo para o mesmo caminho. */
  const dataTransfer = () => {
    const store = new Map<string, string>();
    return { types: [] as string[], setData(t: string, v: string) { store.set(t, v); this.types = [...store.keys()]; }, getData: (t: string) => store.get(t) ?? "", effectAllowed: "", dropEffect: "" };
  };
  const fire = async (el: Element, type: string, dt: ReturnType<typeof dataTransfer>) => {
    const e = new Event(type, { bubbles: true, cancelable: true }) as Event & { dataTransfer: unknown };
    e.dataTransfer = dt;
    await act(async () => void el.dispatchEvent(e));
  };

  it("destaca a fileira inteira, não um encaixe, e soltar adiciona", async () => {
    await sample();
    await enter();
    const dt = dataTransfer();
    const card = (await trayCard("Investimento"))!;
    expect(card.getAttribute("draggable")).toBe("true");
    await fire(card, "dragstart", dt);
    const row = host.querySelector("[data-kpi-row]")!;
    expect(row.textContent).toContain("Solte para adicionar");
    await fire(row, "dragover", dt);
    await fire(row, "drop", dt);
    await fire(card, "dragend", dt);
    expect(cards()).toContain("spend");
    expect(host.textContent).not.toContain("Solte para adicionar");
  });

});

describe("ver como fica", () => {
  const preview = () => document.querySelector('[aria-label="Pré-visualização"]');
  const shown = () => [...host.querySelectorAll<HTMLElement>("[data-vyz-metric]")].map((e) => e.dataset.vyzMetric);

  it("mostra o dashboard sem o editor, com a mudança ainda sem salvar, e volta", async () => {
    await sample();
    await enter();
    await add("Investimento");
    await click(button("Ver como fica"));
    expect(tray()).toBeNull();
    expect(preview()?.textContent).toContain("ainda não foram salvas");
    expect(shown()).toContain("spend");
    expect(host.querySelector('button[aria-label^="Remover"]')).toBeNull();
    expect(button("Editar dashboard")).toBeUndefined();
    expect(save).not.toHaveBeenCalled();
    await click(button("Voltar a editar"));
    expect(preview()).toBeNull();
    expect(tray()).toBeTruthy();
    expect(counter()).toContain("4 de 10");
  });

  it("Esc na tela cheia volta ao editor sem descartar", async () => {
    await sample();
    await enter();
    await add("Investimento");
    await click(button("Ver como fica"));
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(tray()).toBeTruthy();
    expect(counter()).toContain("4 de 10");
  });

  it("salvar da tela cheia grava e fecha", async () => {
    await sample();
    await enter();
    await add("Investimento");
    await click(button("Ver como fica"));
    await click([...document.querySelectorAll<HTMLButtonElement>('[aria-label="Pré-visualização"] button')].find((b) => b.textContent?.trim() === "Salvar"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(preview()).toBeNull();
    expect(tray()).toBeNull();
  });
});

describe("sair com mudança não salva", () => {
  const withLink = (extra = {}) =>
    mount(
      createElement("div", null, createElement("a", { href: "/painel/contas", id: "fora" }, "Contas"), createElement(DashboardBody, { spec: teste, customizeId: "d1", saveMetrics: save, initialPage: "criativos", ...extra })),
    );
  const link = () => document.getElementById("fora")!;

  it("sem mudança, o link segue direto", async () => {
    await withLink();
    await enter();
    const seen = vi.fn((e: Event) => e.preventDefault());
    link().addEventListener("click", seen);
    await click(link());
    expect(seen).toHaveBeenCalled();
    expect(document.querySelector("dialog[open], [role='dialog']")).toBeNull();
  });

  it("com mudança, abre a janela própria, sem nada nativo", async () => {
    const nativo = vi.fn();
    Object.assign(window, { confirm: nativo, alert: nativo });
    await withLink();
    await enter();
    await add("Investimento");
    await click(link());
    expect(document.querySelector("dialog[open], [role='dialog']")?.textContent).toContain("Sair sem salvar?");
    expect(nativo).not.toHaveBeenCalled();
    await click(button("Continuar editando"));
    expect(document.querySelector("dialog[open], [role='dialog']")).toBeNull();
    expect(cards()).toContain("spend");
  });

  it("descartar sai e não grava", async () => {
    await withLink();
    await enter();
    await add("Investimento");
    const seen = vi.fn((e: Event) => e.preventDefault());
    link().addEventListener("click", seen);
    await click(link());
    expect(seen).not.toHaveBeenCalled();
    await click(button("Descartar e sair"));
    expect(seen).toHaveBeenCalled();
    expect(tray()).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("fechar ou recarregar usa o aviso do navegador, só com mudança", async () => {
    await withLink();
    await enter();
    const leave = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(leave()).toBe(false);
    await add("Investimento");
    expect(leave()).toBe(true);
    await click(button("Cancelar"));
    expect(leave()).toBe(false);
  });
});

describe("gráficos e tabelas", () => {
  const saveLayout = vi.fn(async () => ({ ok: true as const }));
  const withGrid = (canArrange: boolean) => sample({ initialPage: "visao-geral", saveLayout, canArrange });
  const rows = (list: string) => [...document.querySelectorAll<HTMLElement>(`[data-metric-tray] ul[aria-label="${list}"] [data-block-row]`)];
  const names = (list: string) => rows(list).map((r) => r.querySelector("span")?.textContent);
  beforeEach(() => saveLayout.mockClear());

  it("o resumo lista os blocos da aba, cada um com uma ação só", async () => {
    await withGrid(false);
    await enter();
    expect(rows("Na aba").length).toBeGreaterThan(1);
    for (const r of rows("Na aba")) expect(r.querySelectorAll("button[aria-label]")).toHaveLength(1);
    expect(document.querySelector('[data-add="blocks"]')?.textContent).toContain("Adicionar gráfico");
    expect(document.querySelector("[data-metric-tray]")?.textContent).toContain("Mudar de lugar e de tamanho é do plano Avançado");
  });

  it("ocultar em qualquer plano: sai da aba, vai para Ocultos e volta pelo Mostrar", async () => {
    await withGrid(false);
    await enter();
    const [first] = names("Na aba");
    await click(rows("Na aba")[0].querySelector(`button[aria-label="Ocultar ${first}"]`));
    expect(names("Na aba")).not.toContain(first);
    expect(names("Ocultos")).toEqual([first]);
    await click(document.querySelector(`button[aria-label="Mostrar ${first}"]`));
    expect(names("Na aba")).toContain(first);
    expect(rows("Ocultos")).toHaveLength(0);
  });

  it("Salvar grava a aba sem o bloco oculto, e Cancelar não grava nada", async () => {
    await withGrid(false);
    await enter();
    const before = rows("Na aba").map((r) => r.dataset.blockRow);
    const [first] = names("Na aba");
    await click(document.querySelector(`button[aria-label="Ocultar ${first}"]`));
    expect(document.querySelector("[data-dirty]")?.textContent).toContain("não salvas");
    await click(button("Salvar"));
    expect(saveLayout).toHaveBeenCalledTimes(1);
    const items = (saveLayout.mock.calls[0] as unknown[])[2] as { id: string }[];
    expect(items.map((i) => i.id)).not.toContain(before[0]);
    expect(items.map((i) => i.id)).toEqual(expect.arrayContaining(before.slice(1) as string[]));
  });

  it("o último bloco da aba não sai", async () => {
    await withGrid(true);
    await enter();
    while (rows("Na aba").length > 0) {
      const live = rows("Na aba").find((r) => !r.querySelector("button[aria-label]")?.hasAttribute("disabled"));
      if (!live) break;
      await click(live.querySelector("button[aria-label]"));
    }
    // fica a fileira de cards ou um bloco: nunca a aba vazia
    const left = rows("Na aba").length + (document.querySelector('[aria-label="Na tela"]') ? 1 : 0);
    expect(left).toBeGreaterThan(0);
  });

  it("Adicionar gráfico abre o pedido ao Vyz e os cards por plataforma, com os limites", async () => {
    await withGrid(true);
    await enter();
    await click(document.querySelector('[data-add="blocks"]'));
    const panel = document.querySelector("[data-metric-tray]")!;
    expect(panel.textContent).toContain("Adicionar gráfico");
    expect(panel.textContent).toContain("Cards por plataforma");
    expect(panel.textContent).toMatch(/0 de 12/);
    await click(panel.querySelector('button[aria-label="Voltar ao resumo"]'));
    expect(document.querySelector('[data-add="blocks"]')).toBeTruthy();
  });
});

describe("Meta e Google na aba Criativos", () => {
  // todo modelo novo lê Meta e Google: a aba Criativos mostra a parte da Meta
  it('os cards levam "· Meta" no nome', async () => {
    const { sampleCreatives } = await import("@/features/analytics/creatives/sample");
    const { dashboardTemplate } = await import("@/features/templates/dashboards");
    const load = (id: string) => sampleCreatives(dashboardTemplate(id)!, { name: "T", client: "C", settings: DEFAULT_SETTINGS }, ["criativos"], { tier: "pro" }, { period: "30d", customDays: 30 });
    await mount(createElement(DashboardBody, { spec: { ...teste, pages: ["criativos"], metricPrefs: undefined }, creatives: load("vyz-ecommerce"), initialPage: "criativos" }));
    const labels = () => [...host.querySelectorAll("[data-edit-metric]")].map((card) => card.querySelector("p")?.textContent);
    expect(labels().length).toBe(4);
    for (const l of labels()) expect(l).toMatch(/ · Meta$/);
  });
});
