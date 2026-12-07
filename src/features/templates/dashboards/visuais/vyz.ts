import type { Visual } from "../composed";

/** Vyz: O visual da casa: claro ou escuro, números grandes e leitura rápida. */
export default {
  id: "vyz",
  name: "Vyz",
  tier: "base",
  description: "O visual da casa: claro ou escuro, números grandes e leitura rápida.",
  forWhom: "Para uma visão rápida.",
  only: "números grandes, claro ou escuro",
} satisfies Visual;
