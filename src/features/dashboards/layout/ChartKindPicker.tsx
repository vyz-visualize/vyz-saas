"use client";

// Escolha do tipo do gráfico (linha, barras, área) de um bloco de série por dia: três botões
// lado a lado, com o ícone de cada desenho. Aparece só nos blocos que aceitam a troca
// (chartKindsOf), no pedido ao Vyz e na lista de gráficos do editor.

import { ChartArea, ChartColumn, ChartLine, type LucideIcon } from "lucide-react";
import { CHART_KIND_LABEL, type ChartKind } from "./chart-kind";

const ICON: Record<ChartKind, LucideIcon> = { line: ChartLine, bar: ChartColumn, area: ChartArea };

export function ChartKindPicker({ kinds, value, onChange, labels = false, what }: { kinds: readonly ChartKind[]; value: ChartKind; onChange: (k: ChartKind) => void; /** Com o nome ao lado do ícone (onde há espaço). */ labels?: boolean; /** Nome do bloco, para leitores de tela. */ what: string }) {
  if (kinds.length < 2) return null;
  return (
    <div role="radiogroup" aria-label={`Tipo do gráfico de ${what}`} data-chart-kind={value} className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-field/60 p-0.5">
      {kinds.map((k) => {
        const Icon = ICON[k];
        const on = k === value;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={on}
            title={CHART_KIND_LABEL[k]}
            onClick={() => onChange(k)}
            className={`inline-flex h-6 items-center justify-center gap-1 rounded-full text-[11.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${labels ? "px-2" : "w-6"} ${on ? "bg-accent text-on-accent" : "text-fg-2 hover:bg-surface-2 hover:text-fg"}`}
          >
            <Icon size={13} aria-hidden />
            {/* sem espaço para o nome, ele fica só para leitores de tela */}
            <span className={labels ? undefined : "sr-only"}>{CHART_KIND_LABEL[k]}</span>
          </button>
        );
      })}
    </div>
  );
}
