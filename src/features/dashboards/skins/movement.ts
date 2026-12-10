// A variação de uma métrica em palavras, pelo sentido dela: custo "mais barato/mais caro", volume
// "a mais/a menos", taxa "subiu/caiu". O resumo em texto (Lavanda) usa isto: "subiu" num custo
// obriga quem lê a lembrar que subir é ruim, e um verbo solto depois de dois números não diz de
// qual deles fala.

import { delta } from "@/features/metrics/compute";
import type { MetricDef } from "@/features/metrics/definitions";
import { pct } from "@/lib/format";

export type Movement = {
  /** "56,3% mais barato", "13,1% a menos", "subiu 4,0%", "igual"; vazio sem base para comparar. */
  text: string;
  /** Melhorou (true), piorou (false) ou sem juízo (null: neutra, igual ou sem base). */
  good: boolean | null;
};

/** Abaixo disso (0,05%), a variação é "igual". */
const SAME = 0.0005;

export function movement(cur: number, prev: number, def: Pick<MetricDef, "better" | "format">): Movement {
  if (!prev || !Number.isFinite(cur) || !Number.isFinite(prev)) return { text: "", good: null };
  const d = delta(cur, prev);
  if (!Number.isFinite(d)) return { text: "", good: null };
  if (Math.abs(d) < SAME) return { text: "igual", good: null };
  const up = d > 0;
  const p = pct(Math.abs(d));
  const good = def.better === "neutral" ? null : up === (def.better === "up");
  // custo (quanto menor, melhor): o preço, nunca "subiu"/"caiu"
  if (def.better === "down") return { text: `${p} ${up ? "mais caro" : "mais barato"}`, good };
  // taxas e razões (ROAS, CTR, taxa de conversão): o verbo
  if (def.format === "pct" || def.format === "decimal") return { text: `${up ? "subiu" : "caiu"} ${p}`, good };
  // volumes e dinheiro (receita, vendas, investimento, leads)
  return { text: `${p} ${up ? "a mais" : "a menos"}`, good };
}
