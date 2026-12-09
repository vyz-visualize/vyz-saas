// O período escolhido começa antes dos dados das contas (antes da primeira sincronização ou
// fora do histórico carregado): a tela diz isso, em vez de mostrar R$ 0 como se não tivesse
// havido investimento. Puro: o servidor decide e desenha.

import { CalendarX } from "lucide-react";
import { ddmmyyyyIso } from "@/features/analytics/ranges";

export type Coverage = { current: { from: string; to: string }; dataFrom: string | null };

/** O texto do aviso, ou null quando o período está todo coberto (ou não se sabe de quando são os dados). */
export function coverageText(c: Coverage | undefined): string | null {
  if (!c?.dataFrom || c.current.from >= c.dataFrom) return null;
  const first = ddmmyyyyIso(c.dataFrom);
  if (c.current.to < c.dataFrom) return `Sem dados neste período: as contas têm números a partir de ${first}, data da primeira sincronização.`;
  return `Sem dados antes de ${first}, data da primeira sincronização: o período mostra os números de ${first} a ${ddmmyyyyIso(c.current.to)}.`;
}

export function CoverageNotice({ coverage }: { coverage?: Coverage }) {
  const text = coverageText(coverage);
  if (!text) return null;
  return (
    <div role="status" data-coverage-notice className="mb-4 flex items-start gap-2 rounded-card border border-line bg-card px-4 py-3 text-[14px] font-medium text-fg print:shadow-none">
      <CalendarX size={17} aria-hidden className="mt-0.5 shrink-0 text-fg-2" />
      {text}
    </div>
  );
}
