// Onde o popup da prévia abre: ao lado do cartão, do lado com mais espaço, no maior tamanho
// que cabe (a tela do dashboard em 16:9 mais a legenda), sempre dentro da janela. Em tela
// estreita, ou quando não sobra espaço para uma prévia legível, não abre (null).

export type Box = { left: number; top: number; right: number; bottom: number };
export type Placement = { side: "left" | "right"; left: number; top: number; width: number; height: number; /** Altura só da tela do dashboard (sem a legenda). */ screen: number };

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
  /** Janela mais estreita que isso: sem popup (a lista fica em uma ou duas colunas largas). */
  minViewport: 1024,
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
  const width = Math.floor(Math.min(o.maxWidth, Math.max(right, left), byHeight));
  if (width < o.minWidth) return null;
  const screen = Math.round(width / ratio);
  const height = screen + o.caption;
  // encostado no cartão e na altura do meio dele, preso às bordas da janela
  const clamp = (v: number, size: number, max: number) => Math.round(Math.min(Math.max(v, o.margin), max - o.margin - size));
  const x = side === "right" ? edge(anchor.right) + o.gap : edge(anchor.left) - o.gap - width;
  const y = (anchor.top + anchor.bottom) / 2 - height / 2;
  return { side, left: clamp(x, width, viewport.width), top: clamp(y, height, viewport.height), width, height, screen };
}

/** O mouse desta máquina passa por cima das coisas? (toque não tem hover) */
export function canHover(win: Pick<Window, "matchMedia"> | undefined = typeof window === "undefined" ? undefined : window): boolean {
  return !!win?.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
}
