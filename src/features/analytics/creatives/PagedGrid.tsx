"use client";

// Grade de cartões que não rola: no encaixe da tela (fit), mede a área livre, mostra só os
// cartões que cabem e o resto vira telas, com as setas embaixo (e Page Down / Page Up).
// Fora do encaixe (celular, impressão, prévias), todos os cartões em fluxo, como sempre.

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useScreenKeys } from "@/features/dashboards/layout/ScreenPager";
import { gridFit, screenOf } from "./tabs";

const GAP = 12;
/** Até aqui, uma cápsula por tela; acima disso, "Tela 3 de 12". */
const MAX_DOTS = 8;

type Props<T> = {
  items: readonly T[];
  keyOf: (item: T) => string;
  /** `fill`: o cartão ocupa a altura da fileira (a imagem estica); sem isso, a altura é a do conteúdo. */
  render: (item: T, o: { fill: boolean; index: number }) => ReactNode;
  /** Encaixa na altura do pai (que precisa ter altura definida). */
  fit?: boolean;
  /** Largura mínima do cartão. */
  minCol: number;
  /** Altura confortável do cartão: decide quantas fileiras cabem. */
  rowHeight: number;
  /** Altura mínima do cartão: abaixo dela a área rola por dentro. */
  minRow: number;
  /** "anúncios", "criativos": o texto do contador ("Anúncios 1 a 5 de 22"). */
  noun?: string;
  className?: string;
};

export function PagedGrid<T>({ items, keyOf, render, fit = false, minCol, rowHeight, minRow, noun = "anúncios", className = "" }: Props<T>) {
  const area = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // o primeiro cartão da tela aberta: se a quantidade por tela muda (janela), a pessoa não perde o lugar
  const [first, setFirst] = useState(0);

  useLayoutEffect(() => {
    const el = area.current;
    if (!fit || !el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  const grid = fit && size ? gridFit(size.w, size.h, { minCol, rowHeight, minRow, gap: GAP }) : null;
  const per = grid?.per ?? items.length;
  const count = Math.max(1, Math.ceil(items.length / Math.max(1, per)));
  const index = Math.min(count - 1, screenOf(first, per));
  const go = (i: number) => setFirst(Math.max(0, Math.min(count - 1, i)) * per);
  useScreenKeys(!!grid && count > 1, index, count, go);

  if (!fit) {
    return (
      <ul className={`grid gap-3 ${className}`} style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${minCol}px, 100%), 1fr))` }}>
        {items.map((item, i) => (
          <li key={keyOf(item)} className="min-w-0">
            {render(item, { fill: false, index: i })}
          </li>
        ))}
      </ul>
    );
  }

  const from = index * per;
  const shown = grid ? items.slice(from, from + per) : [];
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  const arrow = "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-fg outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30";
  return (
    <div className={`flex min-h-0 flex-1 flex-col gap-2 ${className}`} data-paged-grid>
      {/* apertado (janela baixa demais para um cartão): a área rola por dentro, a página não */}
      <div ref={area} className={`min-h-0 flex-1 ${grid?.tight ? "overflow-y-auto" : ""}`}>
        {grid && (
          <ul
            className={`grid gap-3 ${grid.tight ? "" : "h-full"}`}
            style={{
              gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`,
              ...(grid.tight ? { gridAutoRows: `${minRow}px` } : { gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))` }),
            }}
          >
            {shown.map((item, i) => (
              <li key={keyOf(item)} className="min-h-0 min-w-0">
                {render(item, { fill: true, index: from + i })}
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* a faixa das telas tem altura fixa (com uma tela só também): a área de cima não muda de tamanho quando as telas aparecem */}
      <nav aria-label={`Telas de ${noun}`} data-gallery-pager className="grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 pb-1 print:hidden">
        <p className="min-w-0 truncate text-[12.5px] text-fg-2 tnum" aria-live="polite">
          {items.length > 0 && count > 1 ? `${Noun} ${from + 1} a ${Math.min(items.length, from + per)} de ${items.length}` : ""}
        </p>
        {count > 1 ? (
          <div className="flex items-center gap-1 rounded-full border-[1.5px] border-accent/70 bg-card p-1 shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_16%,transparent)]">
            <button type="button" aria-label="Tela anterior" disabled={index === 0} onClick={() => go(index - 1)} className={arrow}>
              <ChevronLeft size={16} aria-hidden />
            </button>
            {count <= MAX_DOTS ? (
              <ol className="flex items-center gap-1">
                {Array.from({ length: count }, (_, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      aria-label={`Tela ${i + 1} de ${count}`}
                      aria-current={i === index ? "page" : undefined}
                      onClick={() => go(i)}
                      className={`flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-[12.5px] font-medium tnum outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${i === index ? "bg-accent text-on-accent" : "text-fg hover:bg-surface-2"}`}
                    >
                      {i + 1}
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <span className="px-2 text-[12.5px] font-medium whitespace-nowrap text-fg tnum">
                Tela {index + 1} de {count}
              </span>
            )}
            <button type="button" aria-label="Próxima tela" disabled={index === count - 1} onClick={() => go(index + 1)} className={arrow}>
              <ChevronRight size={16} aria-hidden />
            </button>
          </div>
        ) : (
          <span />
        )}
        <span />
      </nav>
    </div>
  );
}
