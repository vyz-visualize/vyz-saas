"use client";

// Encaixe na altura da tela (16:9, sem rolar a página), como a grade dos blocos: a moldura
// fica com a altura livre e o miolo se divide nela; o que não cabe vira telas ou rola dentro
// do bloco, nunca a página. Arquivo à parte: as páginas das fontes e a de Criativos usam.

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { GRID_MIN_WIDTH } from "./model";
import { FIT_BOTTOM, useFitHeight } from "./useFitHeight";

type Props = {
  fit: boolean;
  /** O miolo. Como função, recebe se o encaixe está valendo (para trocar rolagem por telas). */
  children: ReactNode | ((on: boolean) => ReactNode);
  /** Só encaixa a partir desta largura (no celular a página rola normalmente). Padrão: a mesma da grade dos blocos. */
  minWidth?: number;
  className?: string;
};

// @container: os cards e as colunas se ajustam à largura da página (sem ele, ficam 2 por linha e enormes)
export function FitFrame({ fit, children, minWidth = GRID_MIN_WIDTH, className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(minWidth === 0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!fit || !minWidth || !el) return;
    const measure = () => setWide(el.clientWidth >= minWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, minWidth]);
  const h = useFitHeight(ref, fit && wide, FIT_BOTTOM);
  const on = fit && wide && h != null && h > 240;
  return (
    <div ref={ref} data-fit-on={on ? "" : undefined} style={on ? { height: h } : undefined} className={`@container ${on ? "flex min-h-0 flex-col overflow-hidden" : ""} ${className}`}>
      {typeof children === "function" ? children(on) : children}
    </div>
  );
}
