"use client";

// Altura livre da tela para a grade: do topo dela até o pé da área visível, menos o respiro
// de baixo. Vale para a tela do dashboard no painel (a área que rola é o .shell-content) e,
// sem área própria, para a janela. Refaz a conta quando a janela muda ou quando algo acima
// da grade muda de altura (filtros ativos, controles que quebram de linha).

import { useLayoutEffect, useState, type RefObject } from "react";

/** Respiro entre o pé da grade e o pé da tela, no encaixe. */
export const FIT_BOTTOM = 16;

function scroller(el: HTMLElement): HTMLElement | null {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.clientHeight > 0) return n;
  }
  return null;
}

/**
 * Distância do topo da área até o elemento, na medida da própria área. Área desenhada em
 * escala (a prévia da lista de dashboards reduz a tela com transform): os retângulos vêm no
 * tamanho que aparece e a altura da área não, então a distância volta para a medida dela.
 * Diferença de arredondamento (até 1%) não é escala: a tela do dashboard segue como estava.
 */
export function offsetInBox(elTop: number, boxTop: number, boxShownHeight: number, boxHeight: number): number {
  const scale = boxHeight > 0 && boxShownHeight > 0 ? boxShownHeight / boxHeight : 1;
  return (elTop - boxTop) / (Math.abs(scale - 1) > 0.01 ? scale : 1);
}

export function useFitHeight(ref: RefObject<HTMLElement | null>, enabled: boolean, bottom: number): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) {
      setHeight(null);
      return;
    }
    let raf = 0;
    const measure = () => {
      raf = 0;
      const box = scroller(el);
      const rect = el.getBoundingClientRect();
      const view = box ? box.clientHeight : window.innerHeight;
      const boxRect = box?.getBoundingClientRect();
      const top = box && boxRect ? offsetInBox(rect.top, boxRect.top, boxRect.height, box.offsetHeight) + box.scrollTop : rect.top + window.scrollY;
      // barra fixa no pé (a da pré-visualização do editor): o dashboard termina acima dela
      const reserve = Number(el.closest<HTMLElement>("[data-fit-reserve]")?.dataset.fitReserve) || 0;
      const next = Math.max(0, Math.floor(view - top - bottom - reserve));
      setHeight((h) => (h === next ? h : next));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    // tudo o que fica acima da grade: os ancestrais e os irmãos anteriores de cada um
    const ro = new ResizeObserver(schedule);
    const box = scroller(el);
    for (let n: HTMLElement | null = el; n && n !== box && n !== document.body; n = n.parentElement) {
      for (let s = n.previousElementSibling; s; s = s.previousElementSibling) ro.observe(s);
      if (n !== el) ro.observe(n);
    }
    if (box) ro.observe(box);
    window.addEventListener("resize", schedule);
    void document.fonts?.ready.then(schedule);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(raf);
    };
  }, [ref, enabled, bottom]);
  return enabled ? height : null;
}
