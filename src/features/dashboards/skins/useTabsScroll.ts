"use client";

// Abas que não cabem na largura: rolam de lado, com a borda esmaecida do lado em que há mais
// (assim ninguém acha que a última aba cortada é a última). A roda do mouse também rola de lado
// e a aba aberta fica sempre à vista.

import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

const FADE = 36;

function maskFor(left: boolean, right: boolean): string | undefined {
  if (!left && !right) return undefined;
  const start = left ? `transparent, #000 ${FADE}px` : "#000";
  const end = right ? `#000 calc(100% - ${FADE}px), transparent` : "#000";
  return `linear-gradient(to right, ${start}, ${end})`;
}

/** `active`: a aba aberta (muda: ela entra na tela). Devolve [ref da nav, estilo do esmaecido]. */
export function useTabsScroll<T extends HTMLElement>(active: string): [RefObject<T | null>, CSSProperties | undefined] {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    // roda vertical do mouse: rola as abas de lado, só quando há para onde rolar
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      const max = el.scrollWidth - el.clientWidth;
      const next = Math.max(0, Math.min(max, el.scrollLeft + e.deltaY));
      if (next === el.scrollLeft) return;
      e.preventDefault();
      el.scrollLeft = next;
    };
    el.addEventListener("scroll", update, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      el.removeEventListener("wheel", onWheel);
      ro?.disconnect();
    };
  }, [update]);

  // a aba aberta sempre à vista (sem rolar a página: só a faixa das abas)
  useEffect(() => {
    const el = ref.current;
    const tab = el?.querySelector<HTMLElement>("[aria-current=page], [aria-selected=true]");
    if (!el || !tab) return;
    const l = tab.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
    if (l < el.scrollLeft + FADE) el.scrollLeft = Math.max(0, l - FADE);
    else if (l + tab.offsetWidth > el.scrollLeft + el.clientWidth - FADE) el.scrollLeft = l + tab.offsetWidth - el.clientWidth + FADE;
    update();
  }, [active, update]);

  const mask = maskFor(edges.left, edges.right);
  const style: CSSProperties | undefined = mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined;
  return [ref, style];
}
