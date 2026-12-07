// As abas de dentro da página de Criativos (Galeria | Comparativo | Conteúdo) e as páginas
// antigas que hoje moram nela. Puro: painel, link compartilhado, visuais e servidor usam igual.
//
//   - "criativos-ao-vivo" (o comparativo de criativos, que era um recurso à parte) virou a aba
//     Comparativo; "conteudo" (os posts do orgânico) virou a aba Conteúdo.
//   - Os dashboards já gravados continuam com essas páginas na lista: nada é migrado. Com a
//     página Criativos no dashboard, elas saem da navegação e o link antigo (?pagina=conteudo)
//     abre Criativos na aba certa. Sem a página Criativos (só orgânico, por exemplo), ficam
//     como páginas, do jeito de antes.

import type { PageId } from "@/features/templates/types";
import type { CreativesLevel, CreativesTab } from "../types";

export const CREATIVES_PAGE: PageId = "criativos";

/** Páginas que viraram abas de Criativos, e a aba de cada uma. */
export const MERGED_PAGES: Partial<Record<PageId, CreativesTab>> = { "criativos-ao-vivo": "comparativo", conteudo: "conteudo" };

/** A página mora dentro de Criativos neste dashboard? */
export const isMergedPage = (pages: readonly PageId[], page: PageId | undefined): boolean => !!page && page in MERGED_PAGES && pages.includes(CREATIVES_PAGE);

/** As páginas que viram abas do dashboard: sem as que moram dentro de Criativos. */
export function navPages(pages: readonly PageId[]): PageId[] {
  return pages.filter((p) => !isMergedPage(pages, p));
}

/** A página e a aba de Criativos que um endereço pede (o link antigo de uma página que virou aba cai em Criativos). */
export function creativesLanding<T extends { page?: PageId; tab: CreativesTab }>(pages: readonly PageId[], q: T): T {
  if (!isMergedPage(pages, q.page)) return q;
  return { ...q, page: CREATIVES_PAGE, tab: MERGED_PAGES[q.page!]! };
}

/** O dashboard mostra os posts do orgânico dentro de Criativos? */
export const hasContentTab = (pages: readonly PageId[]): boolean => pages.includes("conteudo") && isMergedPage(pages, "conteudo");

export type CreativeTabItem = { id: CreativesTab; label: string; /** O plano não libera: a aba abre a amostra com o caminho para liberar. */ locked: boolean };

/**
 * As abas de Criativos para este plano:
 *   - Galeria: sempre (no Básico, a lista);
 *   - Comparativo: aberto no plano que tem (ENTITLEMENTS.creatives = "compare"); nos outros,
 *     travado, e só onde há oferta de plano (no link compartilhado ele não aparece);
 *   - Conteúdo: quando o dashboard tem o orgânico.
 * `level` nulo = não se sabe o plano (prévias): só a galeria e o conteúdo.
 */
export function creativeTabs(o: { level: CreativesLevel | null; upsell: boolean; content: boolean }): CreativeTabItem[] {
  const tabs: CreativeTabItem[] = [{ id: "galeria", label: "Galeria", locked: false }];
  if (o.level === "compare") tabs.push({ id: "comparativo", label: "Comparativo", locked: false });
  else if (o.level && o.upsell) tabs.push({ id: "comparativo", label: "Comparativo", locked: true });
  if (o.content) tabs.push({ id: "conteudo", label: "Conteúdo", locked: false });
  return tabs;
}

/** A aba aberta: a pedida, se existe neste dashboard; senão, a galeria. */
export const pickTab = (tabs: readonly CreativeTabItem[], asked: CreativesTab | undefined): CreativesTab => (asked && tabs.some((t) => t.id === asked) ? asked : "galeria");

// ---- galeria em telas ------------------------------------------------------------------------------

export type GridFit = { cols: number; rows: number; per: number; /** A altura não comporta nem um cartão: a área rola por dentro. */ tight: boolean };

/**
 * Quantos cartões cabem na área, sem rolar: colunas pela largura mínima do cartão, fileiras pela
 * altura confortável (`rowHeight`: a imagem grande). Sempre pelo menos um cartão por tela; abaixo
 * da altura mínima (`minRow`) a área fica apertada e rola por dentro, em vez de cortar o cartão.
 */
export function gridFit(width: number, height: number, o: { minCol: number; rowHeight: number; minRow: number; gap: number; maxCols?: number }): GridFit {
  const cols = Math.max(1, Math.min(o.maxCols ?? 12, Math.floor((width + o.gap) / (o.minCol + o.gap))));
  const rows = Math.max(1, Math.floor((height + o.gap) / (o.rowHeight + o.gap)));
  return { cols, rows, per: cols * rows, tight: height < o.minRow };
}

/** A tela que mostra o item `first` quando a quantidade por tela muda (a pessoa não perde o lugar). */
export const screenOf = (first: number, per: number): number => Math.floor(Math.max(0, first) / Math.max(1, per));
