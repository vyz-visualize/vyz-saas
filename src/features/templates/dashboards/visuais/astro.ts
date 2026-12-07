import type { Visual } from "../composed";

/**
 * Astro: claro (ou escuro) com violeta e rosa, menu lateral flutuante que abre ao passar o
 * mouse, fileira de números com a minilinha e painéis com o item escolhido "em foco".
 * Cruza as plataformas entre si (quem rende mais) e com o site (quanto o GA4 confirma).
 * Rascunho: só aparece na bancada local até ser lançado (tirar o draft e rodar db:catalog).
 */
export default {
  id: "astro",
  name: "Astro",
  skin: "astro",
  tier: "avancado",
  description: "Violeta e rosa, menu flutuante e o item escolhido em foco, no claro ou no escuro.",
  forWhom: "Para quem anuncia em mais de uma plataforma.",
  only: "índice de força das campanhas e plataforma contra plataforma",
  recommended: ["leads", "ecommerce"],
  draft: true,
} satisfies Visual;
