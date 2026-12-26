"use client";

// O ordenador de criativos: "Ordenar por" + dropdown com todas as métricas de performance
// e o botão compacto que inverte a direção (maior → menor / menor → maior).
// Usado na galeria, em "Anúncios do período", na lista e nos visuais (Pulso, Noturno, Areia,
// Fachada, Lavanda). As cores vêm dos tokens, então acompanha o tema e a paleta de cada visual.

import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { naturalDir, sortCreatives, sortOptions, type CreativeSortId, type SortDir, type SortMetrics } from "./creative-sort";

/** "modelo": mantém a ordem própria do visual (fila de decisão, agrupado por campanha…). */
export type SortChoice = CreativeSortId | "modelo";

export function useCreativeSort<T>(items: readonly T[], read: (item: T) => SortMetrics, opts: { hideSpend?: boolean; modelOrder?: boolean; defaultMetric?: CreativeSortId } = {}) {
  const metrics = useMemo(() => items.map(read), [items, read]);
  const options = useMemo(() => sortOptions(metrics, { hideSpend: opts.hideSpend }), [metrics, opts.hideSpend]);
  const fallback: SortChoice = opts.modelOrder ? "modelo" : (opts.defaultMetric ?? (opts.hideSpend ? "ctr" : "spend"));
  const [choice, setChoice] = useState<SortChoice>(fallback);
  const [dirs, setDirs] = useState<Partial<Record<CreativeSortId, SortDir>>>({});
  const valid = choice === "modelo" ? !!opts.modelOrder : options.some((o) => o.id === choice);
  const current: SortChoice = valid ? choice : options.some((o) => o.id === fallback) ? fallback : (options[0]?.id ?? "modelo");
  const dir: SortDir = current === "modelo" ? "desc" : (dirs[current] ?? naturalDir(current));
  const sorted = useMemo(() => (current === "modelo" ? [...items] : sortCreatives(items, read, current, dir)), [items, read, current, dir]);
  const toggle = () => {
    if (current === "modelo") return;
    setDirs((d) => ({ ...d, [current]: dir === "desc" ? "asc" : "desc" }));
  };
  return { sorted, choice: current, setChoice, dir, toggle, options, modelOrder: !!opts.modelOrder };
}

export function CreativeSortControl({ sort, className = "" }: { sort: Pick<ReturnType<typeof useCreativeSort>, "choice" | "setChoice" | "dir" | "toggle" | "options" | "modelOrder">; className?: string }) {
  const id = useId();
  if (sort.options.length === 0) return null;
  const desc = sort.dir === "desc";
  const Icon = desc ? ArrowDownWideNarrow : ArrowUpNarrowWide;
  return (
    <div className={`flex flex-wrap items-center gap-1.5 print:hidden ${className}`} data-ordenar-criativos>
      <label htmlFor={id} className="text-[12.5px] whitespace-nowrap text-fg-2">
        Ordenar por
      </label>
      <select
        id={id}
        value={sort.choice}
        onChange={(e) => sort.setChoice(e.target.value as SortChoice)}
        aria-label="Ordenar criativos por"
        className="h-8 max-w-[220px] min-w-0 cursor-pointer rounded-control border border-line bg-card px-2 text-[12.5px] font-medium text-fg outline-none transition-colors hover:border-fg-2/60 focus-visible:border-accent focus-visible:ring-1 focus-visible:ring-accent"
      >
        {sort.modelOrder && <option value="modelo">Ordem do modelo</option>}
        {sort.options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      {sort.choice !== "modelo" && (
        <button
          type="button"
          onClick={sort.toggle}
          aria-label={desc ? "Maior primeiro. Clique para ver o menor primeiro." : "Menor primeiro. Clique para ver o maior primeiro."}
          title={desc ? "Maior primeiro" : "Menor primeiro"}
          data-direcao={sort.dir}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-control border border-line bg-card px-2 text-[12px] font-medium text-fg outline-none transition-colors hover:border-fg-2/60 focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Icon size={15} aria-hidden />
          <span className="hidden sm:inline">{desc ? "Maior primeiro" : "Menor primeiro"}</span>
        </button>
      )}
    </div>
  );
}
