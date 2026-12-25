import { describe, expect, it } from "vitest";
import { BRAND_COLOR_PRESETS, brandColorContrastWarning, brandInitials, contrastRatio } from "./whitelabel";

describe("white-label: contraste e fallback de marca", () => {
  it("calcula contraste WCAG corretamente", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 1);
    expect(contrastRatio("invalido", "#FFFFFF")).toBeNull();
  });

  it("todas as cores sugeridas da paleta têm bom contraste sobre branco", () => {
    for (const preset of BRAND_COLOR_PRESETS) {
      expect(brandColorContrastWarning(preset.hex)).toBeNull();
    }
  });

  it("avisa automaticamente quando a cor escolhida é muito clara", () => {
    expect(brandColorContrastWarning("#FDE047")).toContain("muito clara");
    expect(brandColorContrastWarning("#E5E7EB")).toContain("muito clara");
    expect(brandColorContrastWarning("#1D4ED8")).toBeNull();
  });

  it("gera iniciais elegantes quando não há logo", () => {
    expect(brandInitials("Agência Impulso Digital")).toBe("AI");
    expect(brandInitials("Vyzualize")).toBe("VY");
    expect(brandInitials("")).toBe("AG");
  });
});
