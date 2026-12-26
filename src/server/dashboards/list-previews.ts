import "server-only";

// Prévias dos dashboards já na primeira pintura da lista: o servidor lê os números reais dos
// primeiros cartões enquanto a página ainda mostra o esqueleto, e a grade abre com as miniaturas
// prontas (sem a faixa neutra das contas aparecendo antes e trocando depois). Os demais cartões
// (listas grandes, ou os que ficam fora da primeira tela) seguem sendo pedidos pelo navegador.

import type { DashboardListItem } from "@/features/dashboards/model";
import { PREVIEW_BATCH, previewSource, type DashboardPreviewData } from "@/features/dashboards/preview/model";
import { loadDashboardPreviews } from "./preview";

/** Quantos dashboards com dados reais a lista traz pré-carregados (o resto carrega no navegador). */
export const PRELOAD_PREVIEWS = 12;

/** Chave da prévia no cartão: a mesma do navegador (editar o dashboard pede a prévia de novo). */
export const previewKey = (d: Pick<DashboardListItem, "id" | "updatedAt">) => `${d.id}:${d.updatedAt}`;

export type InitialPreviews = Record<string, DashboardPreviewData | null>;

/**
 * Por chave `${id}:${updatedAt}`: os dados da prévia, ou null quando não há o que mostrar.
 * Um dashboard que falhou (ou um lote inteiro) simplesmente não entra: o cartão dele carrega
 * depois no navegador, e a página nunca cai por causa de uma prévia.
 */
export async function preloadListPreviews(items: readonly DashboardListItem[], max = PRELOAD_PREVIEWS): Promise<InitialPreviews> {
  const targets = items.filter((d) => previewSource(d) === "real").slice(0, max);
  if (!targets.length) return {};
  const batches: DashboardListItem[][] = [];
  for (let i = 0; i < targets.length; i += PREVIEW_BATCH) batches.push(targets.slice(i, i + PREVIEW_BATCH));
  const loaded = await Promise.all(
    batches.map(async (batch) => {
      try {
        // a mesma leitura (e a mesma permissão) do pedido que o navegador faria
        const res = await loadDashboardPreviews(batch.map((d) => d.id));
        return res.ok ? batch.map((d) => [previewKey(d), res.data[d.id]] as const).filter(([, v]) => v !== undefined) : [];
      } catch (err) {
        console.warn("[vyz] prévias da lista não foram pré-carregadas", err instanceof Error ? err.message : err);
        return [];
      }
    }),
  );
  return Object.fromEntries(loaded.flat());
}
