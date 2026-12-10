"use client";

import { useLayoutEffect, useRef, useState } from "react";

export type Size = { width: number; height: number };

/**
 * Mede o elemento: a primeira medida sai na hora, no layout effect da hidratação (o gráfico
 * desenha com a caixa que o CSS já deu, sem esperar o ResizeObserver e mais um quadro); as
 * mudanças depois vêm do ResizeObserver com debounce de 1 quadro (várias no mesmo quadro,
 * como a sidebar recolhendo, viram uma medida só).
 */
export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const width = Math.floor(el.clientWidth);
      const height = Math.floor(el.clientHeight);
      setSize((s) => (s && s.width === width && s.height === height ? s : { width, height }));
    };
    measure();
    const ro = new ResizeObserver(() => {
      if (!raf) raf = requestAnimationFrame(measure);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);
  return [ref, size] as const;
}
