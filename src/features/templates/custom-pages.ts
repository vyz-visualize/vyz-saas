// Páginas personalizadas do dashboard: páginas que a pessoa cria no editor, com o nome que
// ela der, e monta pelo Personalizar (cards por plataforma, blocos pedidos, "Pedir ao Vyz").
//
// São vagas fixas do catálogo (personalizada-1 a personalizada-5): o banco guarda cada uma
// como uma página comum do dashboard (dashboard_pages), com o nome na coluna `title`, e
// confere o plano pela regra de sempre das páginas (dashboard_page_types.min_plan_id). O
// limite por dashboard é o número de vagas. Puro: painel, servidor e testes usam igual.

import type { PageId } from "./types";

export const CUSTOM_PAGE_IDS = ["personalizada-1", "personalizada-2", "personalizada-3", "personalizada-4", "personalizada-5"] as const satisfies readonly PageId[];
export type CustomPageId = (typeof CUSTOM_PAGE_IDS)[number];

/** Páginas personalizadas por dashboard (o número de vagas). */
export const CUSTOM_PAGES_MAX = CUSTOM_PAGE_IDS.length;
/** Tamanho do nome (o banco confere: dashboard_pages.title). */
export const CUSTOM_PAGE_NAME_MAX = 40;
/** Plano mínimo para criar uma página personalizada (Avançado e Personalizado). Quem confere é canAddCustomPages, em pricing/entitlements. */
export const CUSTOM_PAGES_TIER = "avancado" as const;
/** Nome no catálogo (o de cada página vem do dashboard). */
export const CUSTOM_PAGE_NAME = "Página personalizada";

export const isCustomPage = (id: string): id is CustomPageId => (CUSTOM_PAGE_IDS as readonly string[]).includes(id);

/** Nome das páginas personalizadas de um dashboard, por página. */
export type PageTitles = Partial<Record<PageId, string>>;

/** O nome como fica guardado: sem espaço nas pontas nem repetido, até o tamanho máximo. "" = inválido. */
export function cleanPageTitle(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, CUSTOM_PAGE_NAME_MAX).trim();
}

/** A primeira vaga livre; null quando o dashboard já tem todas. */
export function nextCustomPageId(pages: readonly string[]): CustomPageId | null {
  return CUSTOM_PAGE_IDS.find((id) => !pages.includes(id)) ?? null;
}

/** Só os nomes das páginas personalizadas que estão na lista, limpos. */
export function titlesFor(pages: readonly string[], titles: Readonly<Record<string, unknown>> | null | undefined): PageTitles {
  const out: PageTitles = {};
  for (const p of pages) {
    if (!isCustomPage(p)) continue;
    const name = cleanPageTitle(titles?.[p]);
    if (name) out[p] = name;
  }
  return out;
}
