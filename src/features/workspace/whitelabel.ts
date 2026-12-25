// Utilitários puros para a configuração didática de White-Label:
// paleta sugerida, cálculo de contraste WCAG 2.1 e monograma de fallback.

export type BrandPreset = {
  name: string;
  hex: string;
};

export const BRAND_COLOR_PRESETS: readonly BrandPreset[] = [
  { name: "Oliva VYZ", hex: "#4B5320" },
  { name: "Azul Agência", hex: "#1D4ED8" },
  { name: "Esmeralda", hex: "#047857" },
  { name: "Roxo Studio", hex: "#6D28D9" },
  { name: "Terracota", hex: "#C2410C" },
  { name: "Grafite", hex: "#1F2937" },
];

const HEX_RE = /^#([0-9a-fA-F]{6})$/;

function hexToRgb(hex: string): [number, number, number] | null {
  const m = HEX_RE.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Razão de contraste WCAG 2.1 entre duas cores hex #RRGGBB (1 a 21). */
export function contrastRatio(hexA: string, hexB: string): number | null {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return null;
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Avisa automaticamente quando a cor principal tem pouco contraste sobre fundo branco
 * (botões, links e gráficos ficam difíceis de ler para o cliente).
 */
export function brandColorContrastWarning(hex: string): string | null {
  const ratioOnWhite = contrastRatio(hex, "#FFFFFF");
  if (ratioOnWhite === null) return null;
  if (ratioOnWhite < 3.0) {
    return `Esta cor é muito clara (contraste ${ratioOnWhite.toFixed(1)}:1 no fundo branco). Escolha um tom mais escuro para facilitar a leitura dos gráficos e botões.`;
  }
  return null;
}

/** Iniciais elegantes para exibir como fallback quando a agência ainda não subiu logo. */
export function brandInitials(name: string | null | undefined): string {
  const clean = (name ?? "").trim();
  if (!clean) return "AG";
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
}
