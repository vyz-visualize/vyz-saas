// Onde o popup da prévia abre: ao lado do cartão, do lado com mais espaço, no maior tamanho
// que cabe (a tela do dashboard em 16:9 mais a legenda), sempre dentro da janela. Sem espaço
// ao lado (janela menor, menu aberto, cartão largo), abre embaixo ou em cima do cartão; se nem
// assim couber, por cima da lista (o popup não pega o mouse). Só não abre (null) em tela de
// celular ou quando a janela é baixa demais para uma prévia legível.

export type Box = { left: number; top: number; right: number; bottom: number };
export type Placement = { side: "left" | "right" | "below" | "above" | "over"; left: number; top: number; width: number; height: number; /** Altura só da tela do dashboard (sem a legenda). */ screen: number };

export const PREVIEW_POPUP = {
  /** Tamanho em que o dashboard é desenhado antes de ser reduzido (uma tela de notebook, 16:9). */
  designWidth: 1120,
  designHeight: 630,
  maxWidth: 860,
  /** Abaixo disso os números ficam ilegíveis: melhor não abrir. */
  minWidth: 440,
  /** Respiro até a borda da janela e distância do cartão. */
  margin: 16,
  gap: 12,
  /** Altura da legenda (nome, selo e período). */
  caption: 44,
  /** Janela mais estreita que isso (celular): sem popup. */
  minViewport: 640,
} as const;

type Options = Partial<typeof PREVIEW_POPUP>;

export function placePreview(anchor: Box, viewport: { width: number; height: number }, options: Options = {}): Placement | null {
  const o = { ...PREVIEW_POPUP, ...options };
  if (viewport.width < o.minViewport) return null;
  const ratio = o.designWidth / o.designHeight;
  // o que sobra de cada lado do cartão (a parte dele que está na janela)
  const edge = (x: number) => Math.min(Math.max(x, 0), viewport.width);
  const right = viewport.width - o.margin - (edge(anchor.right) + o.gap);
  const left = edge(anchor.left) - o.gap - o.margin;
  const side = right >= left ? "right" : "left";
  const byHeight = (viewport.height - 2 * o.margin - o.caption) * ratio;
  const clamp = (v: number, size: number, max: number) => Math.round(Math.min(Math.max(v, o.margin), max - o.margin - size));
  const sized = (width: number) => ({ width, screen: Math.round(width / ratio), height: Math.round(width / ratio) + o.caption });
  const middleX = (edge(anchor.left) + edge(anchor.right)) / 2;
  const middleY = (anchor.top + anchor.bottom) / 2;

  // 1. ao lado do cartão, na altura do meio dele, preso às bordas da janela
  const beside = Math.floor(Math.min(o.maxWidth, Math.max(right, left), byHeight));
  if (beside >= o.minWidth) {
    const size = sized(beside);
    const x = side === "right" ? edge(anchor.right) + o.gap : edge(anchor.left) - o.gap - size.width;
    return { side, left: clamp(x, size.width, viewport.width), top: clamp(middleY - size.height / 2, size.height, viewport.height), ...size };
  }

  // 2. embaixo ou em cima do cartão, centrado nele
  const edgeY = (y: number) => Math.min(Math.max(y, 0), viewport.height);
  const belowTop = Math.max(edgeY(anchor.bottom) + o.gap, o.margin);
  const aboveBottom = Math.min(edgeY(anchor.top) - o.gap, viewport.height - o.margin);
  const below = viewport.height - o.margin - belowTop;
  const above = aboveBottom - o.margin;
  const across = viewport.width - 2 * o.margin;
  const stacked = Math.floor(Math.min(o.maxWidth, across, (Math.max(below, above) - o.caption) * ratio));
  if (stacked >= o.minWidth) {
    const size = sized(stacked);
    const under = below >= above;
    const y = under ? belowTop : aboveBottom - size.height;
    return { side: under ? "below" : "above", left: clamp(middleX - size.width / 2, size.width, viewport.width), top: clamp(y, size.height, viewport.height), ...size };
  }

  // 3. por cima da lista, centrado no cartão (o popup não pega o mouse: sair do cartão fecha)
  const over = Math.floor(Math.min(o.maxWidth, across, byHeight));
  if (over < o.minWidth) return null;
  const size = sized(over);
  return { side: "over", left: clamp(middleX - size.width / 2, size.width, viewport.width), top: clamp(middleY - size.height / 2, size.height, viewport.height), ...size };
}

/** O mouse desta máquina passa por cima das coisas? (toque não tem hover) */
export function canHover(win: Pick<Window, "matchMedia"> | undefined = typeof window === "undefined" ? undefined : window): boolean {
  return !!win?.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
}
