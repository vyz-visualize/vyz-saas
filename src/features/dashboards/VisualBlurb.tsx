// Texto do visual na escolha (Novo dashboard, Trocar modelo, primeiro acesso): para quem é, o que
// só ele tem e o selo "Recomendado para …" quando combina com o objetivo escolhido. Qualquer
// visual funciona com qualquer objetivo; o selo só ajuda a escolher.

import { LayoutGrid, Rows3, Sparkles } from "lucide-react";
import { isFramedSkin } from "./skins/blocks";
import { OBJECTIVES, recommendedFor, VISUALS, type ObjectiveId, type Visual } from "@/features/templates/dashboards/composed";

/** O que dá para mudar no visual: o Vyz monta com qualquer gráfico; os com moldura têm o desenho fixo e os cards de cada plataforma. */
export function visualEditing(v: Pick<Visual, "skin">): { free: boolean; label: string; hint: string } {
  return isFramedSkin(v.skin)
    ? { free: false, label: "Cards por plataforma", hint: "O desenho do visual é fixo; você escolhe os cards de cada plataforma." }
    : { free: true, label: "Gráficos livres", hint: "Adicione, tire e arrume gráficos em qualquer página." };
}

export function VisualBlurb({ v, objective, className = "" }: { v: Pick<Visual, "description" | "forWhom" | "only" | "recommended" | "skin">; objective?: ObjectiveId | null; className?: string }) {
  const editing = visualEditing(v);
  const Icon = editing.free ? LayoutGrid : Rows3;
  const goal = OBJECTIVES.find((o) => o.id === objective);
  return (
    <span className={`block min-w-0 ${className}`}>
      {recommendedFor(v, objective) && goal && (
        <span className="mb-1 inline-flex items-center gap-1 rounded-chip bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-fg" data-recomendado>
          <Sparkles size={11} aria-hidden /> Recomendado para {goal.label.charAt(0).toLowerCase() + goal.label.slice(1)}
        </span>
      )}
      <span className="block text-[12.5px] text-fg-2">{v.forWhom ?? v.description}</span>
      {v.only && (
        <span className="mt-0.5 block text-[12px] text-fg-2">
          <span className="font-semibold text-fg">Só nele:</span> {v.only}.
        </span>
      )}
      <span className="mt-1 flex items-start gap-1.5 text-[12px] text-fg-2" data-visual-edicao={editing.free ? "livre" : "cards"} title={editing.hint}>
        <Icon size={12} aria-hidden className="mt-[3px] shrink-0 text-fg" />
        <span>
          <span className="font-semibold text-fg">{editing.label}:</span> {editing.hint.charAt(0).toLowerCase() + editing.hint.slice(1)}
        </span>
      </span>
    </span>
  );
}

/** O visual de um modelo novo (visual + objetivo), para os cartões que só têm o modelo. */
export const visualOf = (id: string | undefined) => VISUALS.find((v) => v.id === id);
