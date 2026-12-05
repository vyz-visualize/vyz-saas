import { describe, expect, it } from "vitest";
import { offsetInBox } from "../layout/useFitHeight";
import { createHoverIntent } from "./hover";
import { canHover, placePreview, PREVIEW_POPUP } from "./position";

// O popup da prévia: ao lado do cartão, do lado com mais espaço (sem lado livre, embaixo, em
// cima ou por cima da lista), sempre dentro da janela; em celular ou tela de toque não abre;
// só abre com o mouse parado em cima.

const card = (left: number, top: number, width = 360, height = 264) => ({ left, top, right: left + width, bottom: top + height });
const inside = (p: { left: number; top: number; width: number; height: number }, v: { width: number; height: number }) =>
  p.left >= PREVIEW_POPUP.margin && p.top >= PREVIEW_POPUP.margin && p.left + p.width <= v.width - PREVIEW_POPUP.margin && p.top + p.height <= v.height - PREVIEW_POPUP.margin;

describe("posição do popup da prévia", () => {
  const view = { width: 1440, height: 900 };

  it("abre do lado com mais espaço, encostado no cartão", () => {
    const first = placePreview(card(285, 233), view)!;
    expect(first.side).toBe("right");
    expect(first.left).toBe(285 + 360 + PREVIEW_POPUP.gap);
    const last = placePreview(card(1040, 233), view)!;
    expect(last.side).toBe("left");
    expect(last.left + last.width).toBe(1040 - PREVIEW_POPUP.gap);
  });

  it("nunca sai da janela, em qualquer canto da lista e em vários tamanhos de tela", () => {
    for (const v of [view, { width: 1024, height: 640 }, { width: 1280, height: 720 }, { width: 1920, height: 1080 }, { width: 2560, height: 1300 }, { width: 1100, height: 500 }]) {
      for (const left of [0, 285, 662, 1040, v.width - 360]) {
        for (const top of [-200, 0, 233, v.height - 100, v.height + 50]) {
          const p = placePreview(card(left, top), v);
          if (p) expect(inside(p, v), `${v.width}x${v.height} cartão em ${left},${top}`).toBe(true);
        }
      }
    }
  });

  it("a tela do dashboard fica em 16:9 e a legenda cabe embaixo", () => {
    const p = placePreview(card(285, 233), view)!;
    expect(p.height).toBe(p.screen + PREVIEW_POPUP.caption);
    expect(p.width / p.screen).toBeCloseTo(PREVIEW_POPUP.designWidth / PREVIEW_POPUP.designHeight, 1);
    expect(p.width).toBeLessThanOrEqual(PREVIEW_POPUP.maxWidth);
  });

  it("fica na altura do cartão e prende nas bordas de cima e de baixo", () => {
    const top = placePreview(card(285, 0), view)!;
    expect(top.top).toBe(PREVIEW_POPUP.margin);
    const bottom = placePreview(card(285, 800), view)!;
    expect(bottom.top + bottom.height).toBe(view.height - PREVIEW_POPUP.margin);
  });

  it("janela baixa: encolhe para caber na altura", () => {
    const p = placePreview(card(285, 100), { width: 1440, height: 420 })!;
    expect(p.height).toBeLessThanOrEqual(420 - 2 * PREVIEW_POPUP.margin);
  });

  it("sem espaço ao lado, abre embaixo ou em cima do cartão", () => {
    // cartão ocupando a largura toda: não há lado livre
    const v = { width: 1200, height: 800 };
    const under = placePreview(card(100, 100, 1000), v)!;
    expect(under.side).toBe("below");
    expect(under.top).toBe(100 + 264 + PREVIEW_POPUP.gap);
    expect(inside(under, v)).toBe(true);
    const over = placePreview(card(100, 500, 1000), v)!;
    expect(over.side).toBe("above");
    expect(over.top + over.height).toBe(500 - PREVIEW_POPUP.gap);
    // notebook com o menu aberto: duas colunas largas, pouco espaço de cada lado
    const laptop = { width: 1100, height: 700 };
    const p = placePreview(card(300, 120, 380), laptop)!;
    expect(p).not.toBeNull();
    expect(p.width).toBeGreaterThanOrEqual(PREVIEW_POPUP.minWidth);
    expect(inside(p, laptop)).toBe(true);
  });

  it("sem espaço em volta do cartão, abre por cima da lista, dentro da janela", () => {
    const v = { width: 1000, height: 800 };
    const p = placePreview(card(300, 100, 400, 560), v)!;
    expect(p.side).toBe("over");
    expect(inside(p, v)).toBe(true);
  });

  it("só não abre em tela de celular ou em janela baixa demais para ler", () => {
    expect(placePreview(card(16, 100, 340), { width: 390, height: 800 })).toBeNull();
    expect(placePreview(card(285, 100), { width: 1440, height: 300 })).toBeNull();
  });

  it("só máquina com mouse tem hover", () => {
    const media = (matches: boolean) => ({ matchMedia: () => ({ matches }) }) as unknown as Window;
    expect(canHover(media(true))).toBe(true);
    expect(canHover(media(false))).toBe(false);
    expect(canHover(undefined)).toBe(false);
  });
});

describe("intenção de hover", () => {
  function setup(opens = true) {
    const log: string[] = [];
    let pending: { run: () => void; ms: number } | null = null;
    const intent = createHoverIntent({
      onOpen: () => {
        log.push("abre");
        return opens;
      },
      onClose: () => log.push("fecha"),
      timers: { set: (run, ms) => (pending = { run, ms }), clear: () => (pending = null) },
    });
    return {
      intent,
      log,
      delay: () => pending?.ms,
      /** O tempo de espera passou. */
      tick: () => {
        const p = pending;
        pending = null;
        p?.run();
      },
    };
  }

  it("espera o mouse parar (de 350 a 500 ms) antes de abrir", () => {
    const t = setup();
    t.intent.enter("mouse");
    expect(t.log).toEqual([]);
    expect(t.delay()).toBeGreaterThanOrEqual(350);
    expect(t.delay()).toBeLessThanOrEqual(500);
    t.tick();
    expect(t.log).toEqual(["abre"]);
  });

  it("quem só atravessa o cartão não vê nada abrir", () => {
    const t = setup();
    t.intent.enter("mouse");
    t.intent.leave();
    t.tick();
    expect(t.log).toEqual([]);
  });

  it("some ao sair do cartão", () => {
    const t = setup();
    t.intent.enter("mouse");
    t.tick();
    t.intent.leave();
    expect(t.log).toEqual(["abre", "fecha"]);
  });

  it("toque e caneta não abrem", () => {
    const t = setup();
    t.intent.enter("touch");
    t.intent.enter("pen");
    t.tick();
    expect(t.log).toEqual([]);
  });

  it("clique, tecla ou rolagem dispensam; só um novo entrar abre de novo", () => {
    const t = setup();
    t.intent.enter("mouse");
    t.tick();
    t.intent.dismiss();
    t.tick();
    expect(t.log).toEqual(["abre", "fecha"]);
    t.intent.enter("mouse");
    t.tick();
    expect(t.log).toEqual(["abre", "fecha", "abre"]);
  });

  it("quando não abriu (celular, janela baixa demais), não há o que fechar", () => {
    const t = setup(false);
    t.intent.enter("mouse");
    t.tick();
    t.intent.leave();
    expect(t.log).toEqual(["abre"]);
  });
});

describe("encaixe da tela dentro da prévia reduzida", () => {
  it("a distância até o topo volta para a medida da área quando ela é desenhada em escala", () => {
    // área de 630 px mostrada com 315 (metade): o bloco aparece 60 px abaixo, mas está a 120 px na medida dela
    expect(offsetInBox(160, 100, 315, 630)).toBe(120);
  });

  it("na tela do dashboard (sem escala) nada muda, nem com diferença de arredondamento", () => {
    expect(offsetInBox(160, 100, 800, 800)).toBe(60);
    expect(offsetInBox(160, 100, 799.6, 800)).toBe(60);
    expect(offsetInBox(160, 100, 0, 0)).toBe(60);
  });
});
