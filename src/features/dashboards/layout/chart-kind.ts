// Tipo do gráfico de um bloco. Vale para os blocos de série por dia (a linha do modelo e o
// "por dia" pedido ao Vyz): linha, barras ou área. A escolha fica na disposição da aba, junto
// do lugar e do tamanho do bloco; linha é o padrão e não é guardada.

import type { PageLayout, WidgetSpec } from "@/features/templates/types";
import { customSpec } from "./custom-blocks";

export const CHART_KINDS = ["line", "bar", "area"] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

export const CHART_KIND_LABEL: Record<ChartKind, string> = { line: "Linha", bar: "Barras", area: "Área" };

export const isChartKind = (v: unknown): v is ChartKind => typeof v === "string" && (CHART_KINDS as readonly string[]).includes(v);

/** O que vai para a disposição: nada quando é o padrão (linha) ou um valor desconhecido. */
export const storedChartKind = (v: unknown): Exclude<ChartKind, "line"> | undefined => (isChartKind(v) && v !== "line" ? v : undefined);

/** Os tipos que o bloco aceita (lista vazia: o bloco só tem um desenho). */
export function chartKindsOf(spec: Pick<WidgetSpec, "type"> | null | undefined): readonly ChartKind[] {
  return spec && (spec.type === "line" || spec.type === "trend") ? CHART_KINDS : [];
}

/** O bloco que um id da grade desenha: o pedido ao Vyz (c:...) ou o do modelo (w0, w1...). null: não é gráfico (cards, bloco do visual). */
export function blockSpec(id: string, layout: PageLayout): Pick<WidgetSpec, "type"> | null {
  const custom = customSpec(id);
  if (custom) return custom;
  const m = /^w(\d+)$/.exec(id);
  return m ? (layout.widgets[Number(m[1])] ?? null) : null;
}
