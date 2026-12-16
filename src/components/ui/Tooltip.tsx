"use client";

// Tooltip da marca sobre Radix: 150 ms de espera, chip na cor da sidebar,
// 8 px de raio e seta. HelpTip, no fim do arquivo, é a dica de explicação
// (texto mais longo), que também abre no toque.

import { Info } from "lucide-react";
import { Tooltip as T } from "radix-ui";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { usePortalContainer } from "./portal";

/** Há um TooltipProvider em volta? Sem ele, cada Tooltip traz o seu (nunca quebra a página). */
const InProvider = createContext(false);

export const TooltipProvider = ({ children }: { children: ReactNode }) => (
  <T.Provider delayDuration={150} skipDelayDuration={300}>
    <InProvider value>{children}</InProvider>
  </T.Provider>
);

export function Tooltip({ content, children, side = "right", disabled = false }: { content: ReactNode; children: ReactNode; side?: "top" | "right" | "bottom" | "left"; disabled?: boolean }) {
  const container = usePortalContainer();
  const provided = use(InProvider);
  if (disabled) return <>{children}</>;
  const tip = (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal container={container}>
        <T.Content
          side={side}
          sideOffset={8}
          collisionPadding={8}
          className="pop z-[95] rounded-control bg-[var(--sidebar)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--sidebar-fg)] select-none"
        >
          {content}
          <T.Arrow width={10} height={5} className="fill-[var(--sidebar)]" />
        </T.Content>
      </T.Portal>
    </T.Root>
  );
  // fora de um TooltipProvider (ex.: o link público, que não tem o AppShell): o Radix exige um
  // Provider e derrubaria a página inteira com "`Tooltip` must be used within `TooltipProvider`"
  return provided ? tip : <TooltipProvider>{tip}</TooltipProvider>;
}

/**
 * Dica de explicação: o texto vira um botão com um ⓘ no fim. Passar o mouse ou chegar pelo
 * teclado mostra a explicação; o toque (ou o clique, ou Enter) fixa e tira; Esc, tocar fora,
 * rolar e sair do foco fecham. O Tooltip do Radix sozinho não abre no toque: por isso o "fixado"
 * mora aqui. Não precisa do TooltipProvider em volta (traz o dele).
 *
 * Quem lê por leitor de tela ouve o texto do botão e, com a dica aberta, a explicação
 * (aria-describedby do Radix). O cartão é claro, com borda e sombra, para aparecer também
 * em cima de fundo na cor de destaque (o chip do Tooltip sumiria ali).
 */
export function HelpTip({ tip, children, side = "top", className = "" }: { tip: ReactNode; children: ReactNode; side?: "top" | "right" | "bottom" | "left"; className?: string }) {
  const container = usePortalContainer();
  const trigger = useRef<HTMLButtonElement>(null);
  // o Radix fecha no pointerdown do próprio botão; aqui isso espera o clique, que decide (sem piscar)
  const pressing = useRef(false);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || pinned;
  // texto simples: separa a última palavra, que fica presa ao ⓘ
  const cut = typeof children === "string" ? children.lastIndexOf(" ") + 1 : 0;
  const head = typeof children === "string" ? children.slice(0, cut) : children;
  const tail = typeof children === "string" ? children.slice(cut) : null;
  // rolar a página (ou o carrossel) tira a dica fixada, como o Radix já faz com a do mouse
  useEffect(() => {
    if (!pinned) return;
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && e.target.contains(trigger.current)) setPinned(false);
    };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", onScroll, { capture: true });
  }, [pinned]);
  return (
    <T.Provider delayDuration={150} skipDelayDuration={300}>
      <T.Root
        open={open}
        onOpenChange={(next) => {
          if (!next && pressing.current) return;
          setHover(next);
        }}
      >
        <T.Trigger asChild>
          <button
            ref={trigger}
            type="button"
            data-help-tip
            aria-expanded={open}
            onPointerDown={() => {
              pressing.current = true;
              const release = () => {
                pressing.current = false;
                document.removeEventListener("pointerup", release);
                document.removeEventListener("pointercancel", release);
              };
              document.addEventListener("pointerup", release);
              document.addEventListener("pointercancel", release);
            }}
            onClick={() => {
              pressing.current = false;
              setPinned((v) => !v);
            }}
            onBlur={() => setPinned(false)}
            className={`group/tip cursor-help rounded-[4px] text-left decoration-dotted underline-offset-4 outline-current hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`}
          >
            {head}
            {/* o ⓘ anda junto da última palavra: nunca sobra sozinho na linha de baixo */}
            <span className="whitespace-nowrap">
              {tail}
              <Info size={13} aria-hidden className="ml-1 inline shrink-0 align-[-1.5px] opacity-55 transition-opacity group-hover/tip:opacity-100 group-focus-visible/tip:opacity-100 print:hidden" />
            </span>
          </button>
        </T.Trigger>
        <T.Portal container={container}>
          <T.Content
            side={side}
            sideOffset={6}
            collisionPadding={12}
            hideWhenDetached
            onEscapeKeyDown={() => setPinned(false)}
            onPointerDownOutside={(e) => {
              // tocar no próprio botão é o clique dele, que já tira o fixado
              if (!trigger.current?.contains(e.target as Node)) setPinned(false);
            }}
            className="pop z-[95] max-w-[min(19rem,calc(100vw-1.5rem))] rounded-control border border-line bg-card px-3 py-2.5 text-left text-[13px] leading-[1.45] font-normal text-fg shadow-pop"
          >
            {tip}
            <T.Arrow width={10} height={5} className="fill-[var(--card)]" />
          </T.Content>
        </T.Portal>
      </T.Root>
    </T.Provider>
  );
}
