"use client";

import type { ReactNode } from "react";

/**
 * Renderiza o conteúdo numa largura fixa e escala (só transform) para caber
 * no contêiner. Usado nas miniaturas reais da galeria.
 *
 * A escala vem do próprio CSS (a largura do contêiner dividida pela largura do desenho), então
 * já sai certa no primeiro quadro, no servidor e no navegador: antes era medida num efeito e a
 * miniatura aparecia no tamanho errado (0,4) e saltava depois.
 */
export function ScaledPreview({ width = 760, height, children, className = "" }: { width?: number; height: number; children: ReactNode; className?: string }) {
  return (
    <div className={`relative overflow-hidden [container-type:inline-size] ${className}`} style={{ height }} aria-hidden>
      <div className="pointer-events-none absolute top-0 left-0 origin-top-left select-none" style={{ width, transform: `scale(calc(100cqi / ${width}px))` }} inert>
        {children}
      </div>
    </div>
  );
}
