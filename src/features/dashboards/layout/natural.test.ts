import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { naturalHeights } = await import("./GridCanvas");
const { GAP, ROW } = await import("./model");

describe("fileiras no tamanho do conteúdo (quando a aba não cabe sem cortar)", () => {
  it("cada fileira cresce até o bloco mais alto dela pedir; as outras ficam com ROW", () => {
    const items = [
      { id: "a", x: 0, y: 0, w: 6, h: 2 },
      { id: "b", x: 6, y: 0, w: 6, h: 1 },
      { id: "c", x: 0, y: 2, w: 12, h: 1 },
    ];
    const h = naturalHeights(items, new Map([["a", 200 - GAP], ["b", 150 - GAP]]));
    expect(h).toEqual([150, 100, ROW]);
    // a altura das duas fileiras de "a" (com o respiro) cobre o que ele pede
    expect(h[0] + h[1] - GAP).toBeGreaterThanOrEqual(200 - GAP);
  });
});
