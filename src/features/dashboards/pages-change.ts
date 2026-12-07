// O que muda nas páginas de um dashboard quando o editor salva: a lista (ordem), as ocultas
// e os nomes das páginas personalizadas. Regras puras, as mesmas que o banco repete
// (set_dashboard_pages): sobra pelo menos uma página visível, página personalizada tem nome
// e página personalizada nova só entra no plano que a libera. O servidor (updateDashboard)
// usa esta função; as páginas do modelo continuam passando pela regra do plano de sempre.

import { cleanPageTitle, isCustomPage, type CustomPageId, type PageTitles } from "@/features/templates/custom-pages";
import type { PageId } from "@/features/templates/types";
import type { DashboardDetail } from "./model";

export type PagesCurrent = Pick<DashboardDetail, "allPages" | "hiddenPages" | "pageTitles">;
export type PagesAsked = { pages: readonly string[]; hiddenPages?: readonly string[]; pageTitles?: Readonly<Record<string, string>> };

export type PagesProblem = "dashboard:no_pages" | "dashboard:no_visible_page" | "dashboard:page_title" | "plan:custom_page";

export type PagesChange = {
  ok: true;
  /** A lista pedida, sem repetir, na ordem (as do modelo ainda passam pela regra do plano). */
  pages: string[];
  /** As do modelo (as que a regra do plano confere quando a lista muda). */
  standard: string[];
  hidden: string[];
  titles: PageTitles;
  /** A lista (páginas e ordem) é a mesma de antes. */
  sameList: boolean;
  /** Nada mudou: nem lista, nem ocultas, nem nomes. */
  same: boolean;
  /** Páginas personalizadas que saíram: os blocos delas saem junto. */
  removedCustom: CustomPageId[];
};

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

export function resolvePages(current: PagesCurrent, asked: PagesAsked, canAddCustom: boolean): PagesChange | { ok: false; code: PagesProblem } {
  const pages = asked.pages.filter((p, i) => asked.pages.indexOf(p) === i);
  if (pages.length === 0) return { ok: false, code: "dashboard:no_pages" };
  const custom = pages.filter(isCustomPage);
  // página personalizada nova: só no plano que a libera (as que já existem ficam)
  if (!canAddCustom && custom.some((p) => !current.allPages.includes(p))) return { ok: false, code: "plan:custom_page" };

  const titles: PageTitles = {};
  for (const p of custom) {
    const name = cleanPageTitle(asked.pageTitles?.[p]) || current.pageTitles[p];
    if (!name) return { ok: false, code: "dashboard:page_title" };
    titles[p] = name;
  }

  // sem o campo, as ocultas ficam como estão (o que saiu da lista deixa de contar)
  const hidden = pages.filter((p) => (asked.hiddenPages ?? current.hiddenPages).includes(p as PageId));
  if (hidden.length >= pages.length) return { ok: false, code: "dashboard:no_visible_page" };

  const sameList = pages.join() === current.allPages.join();
  const sameTitles = custom.every((p) => titles[p] === current.pageTitles[p]);
  return {
    ok: true,
    pages,
    standard: pages.filter((p) => !isCustomPage(p)),
    hidden,
    titles,
    sameList,
    same: sameList && sameTitles && sameSet(hidden, current.hiddenPages),
    removedCustom: current.allPages.filter(isCustomPage).filter((p) => !pages.includes(p)),
  };
}
