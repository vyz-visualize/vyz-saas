// @vitest-environment happy-dom

// O detalhe do criativo com o dia a dia: o gráfico aparece, troca de métrica e diz o pico.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CreativeDetailModal } from "./CardMetrics";
import type { CardCreative } from "./card-metrics";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const days = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"].map((date, i) => ({ date, spend: 10 + i, impressions: 1000 * (i + 1), linkClicks: [5, 9, 30, 4][i], result: [1, 6, 2, 0][i] }));
const c: CardCreative = {
  id: "ad1", name: "Vídeo teste", campaignName: "Campanha", format: "Vídeo", video: false, thumbnailUrl: null, postUrl: null, status: "active",
  spend: 46, impressions: 10000, reach: null, frequency: 1.1, linkClicks: 48, linkCtr: 0.0048, cpc: 0.96, cpm: 4.6,
  thruplays: null, p25: null, p50: null, p75: null, p100: null, hookRate: null,
  result: { label: "leads", value: 9 }, costPerResult: 5.1, revenue: null, roas: null, daily: days, cents: false,
};

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("detalhe do criativo", () => {
  it("mostra o dia a dia com o pico do resultado e troca de métrica", () => {
    act(() => root.render(createElement(CreativeDetailModal, { c, open: true, onClose: () => {} })));
    const box = document.querySelector("[data-dia-a-dia]")!;
    expect(box).toBeTruthy();
    expect(box.textContent).toContain("Pico em 02/11");
    const clicks = [...box.querySelectorAll("button")].find((b) => b.textContent === "Cliques")!;
    act(() => clicks.click());
    expect(box.textContent).toContain("Pico em 03/11");
    expect(box.textContent).toContain("30");
  });

  it("métrica sem dado sai da grade e vai para a nota", () => {
    act(() => root.render(createElement(CreativeDetailModal, { c, open: true, onClose: () => {} })));
    expect(document.body.textContent).toContain("Sem dado para este criativo: Alcance (soma dos dias), Receita, ROAS.");
  });
});
