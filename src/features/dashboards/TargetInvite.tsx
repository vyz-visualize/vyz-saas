// Convites de configuração no dashboard ("Defina a verba do mês", "Defina o alvo",
// "defina a margem"): para quem pode editar, um link que abre o editor na aba Metas,
// já no campo certo; para quem só vê, texto normal (quem chama já troca o texto).

import Link from "next/link";
import type { ReactNode } from "react";

/** Campos da aba Metas que um convite abre (o mesmo nome do ?campo= do editor). */
export type TargetField = "verba" | "margem" | "meta";

export const targetHref = (dashboardId: string, field: TargetField) => `/painel/dashboards/${dashboardId}/editar?aba=metas&campo=${field}`;

export function TargetInvite({ editId, field, children, className = "font-medium text-accent", style }: { editId?: string; field: TargetField; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  if (!editId) return <span>{children}</span>;
  return (
    <Link href={targetHref(editId, field)} scroll={false} data-invite={field} className={`${className} underline underline-offset-2 hover:decoration-2`} style={style} onClick={(e) => e.stopPropagation()}>
      {children}
    </Link>
  );
}
