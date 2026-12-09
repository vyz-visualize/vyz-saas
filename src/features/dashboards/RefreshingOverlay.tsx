"use client";

// Enquanto o servidor refaz a conta (trocou o período ou um filtro), o dashboard antigo fica
// coberto: os números aparecem apagados e desfocados, com o aviso no centro da tela e uma
// barra de progresso. Assim nunca se lê o período novo com os números do antigo. Sem espera,
// não muda nada no desenho.

import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

export function RefreshingOverlay({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <div className="relative" aria-busy={active} data-refreshing={active || undefined}>
      <div className={active ? "pointer-events-none opacity-30 blur-[10px] transition-[opacity,filter] duration-200 select-none" : "transition-[opacity,filter] duration-200"} aria-hidden={active || undefined} inert={active || undefined}>
        {children}
      </div>
      {active && (
        <div className="pointer-events-none fixed inset-x-0 top-[40vh] z-[80] flex justify-center print:hidden" role="status" aria-live="polite">
          <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-line bg-card px-4 py-2.5 text-[13.5px] font-medium text-fg shadow-pop">
            <LoaderCircle size={16} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" />
            Atualizando os números…
          </div>
        </div>
      )}
    </div>
  );
}
