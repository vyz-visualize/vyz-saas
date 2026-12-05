"use server";

// Prévia dos dashboards na lista (miniatura do cartão e popup ao passar o mouse): os números
// reais da primeira aba, lidos do que já foi sincronizado. Só consulta: nada é gravado e a
// prévia não conta como visita (quem registra "dashboard.viewed" é a página do dashboard).
// A permissão é a mesma da página: sessão com plano ativo (viewer para cima) e o dashboard
// lido com o RLS de quem pede, no workspace aberto. Vários por pedido: as Server Actions saem
// do navegador uma de cada vez, então o lote é lido em paralelo aqui.

import { z } from "zod";
import { pickDashboardLogo } from "@/features/dashboards/logo";
import { hasNumbers, PREVIEW_BATCH, previewSource, previewTab, sourceReady, type DashboardPreviewData } from "@/features/dashboards/preview/model";
import { hasCoverSkin } from "@/features/dashboards/skins/blocks";
import { anyDashboardTemplate } from "@/features/templates/live";
import type { WorkspaceSession } from "@/features/workspace/session";
import { authorize } from "@/server/auth/workspace";
import { appError, toActionError, type ActionResult } from "@/server/supabase/errors";
import { createServerSupabase } from "@/server/supabase/server";
import { loadCoverData } from "./cover";
import { getDashboard } from "./queries";
import { loadDashboardData } from "./real-data";

const Ids = z.array(z.uuid()).min(1).max(PREVIEW_BATCH);

/** Por id: os dados da prévia, ou null quando não há o que mostrar (sem conta ativa, sem dado, dashboard de outro workspace). */
export async function loadDashboardPreviews(ids: unknown): Promise<ActionResult<Record<string, DashboardPreviewData | null>>> {
  try {
    const parsed = Ids.safeParse(ids);
    if (!parsed.success) throw appError("validation");
    const session = await authorize("viewer");
    const started = performance.now();
    const unique = [...new Set(parsed.data)];
    const loaded = await Promise.all(
      unique.map(async (id) => {
        try {
          return [id, await loadOne(id, session)] as const;
        } catch (err) {
          // um dashboard com erro não derruba os outros do lote: o cartão dele fica com a faixa neutra
          console.warn("[vyz] prévia do dashboard não foi lida", id, err instanceof Error ? err.message : err);
          return [id, null] as const;
        }
      }),
    );
    const data = Object.fromEntries(loaded);
    if (process.env.NODE_ENV !== "production") {
      const kb = Math.round(JSON.stringify(data).length / 1024);
      console.info(`[vyz] prévia: ${unique.length} dashboard(s), ${loaded.filter(([, v]) => v).length} com dados, ${Math.round(performance.now() - started)} ms, ${kb} kB`);
    }
    return { ok: true, data };
  } catch (err) {
    return toActionError(err);
  }
}

async function loadOne(id: string, session: WorkspaceSession): Promise<DashboardPreviewData | null> {
  const d = await getDashboard(id);
  if (!d || previewSource(d) !== "real") return null;
  const template = anyDashboardTemplate(d.templateId);
  if (!template) return null;
  const tab = previewTab(template, d.pages);
  if (tab.kind === "none") return null;
  // o período padrão do dashboard (o que abre ao clicar): a leitura cai no mesmo cache da página.
  // Sem a aba de MMM na conta: a prévia não mostra o MMM e essa leitura é à parte.
  const data = await loadDashboardData({ ...d, pages: d.pages.filter((p) => p !== "mmm") }, template, { period: d.settings.period, customDays: d.settings.customDays });
  if (!data.realData) return null;
  if (!sourceReady(tab, data.sourceExtras) || !hasNumbers({ dataset: data.realData, sourceExtras: data.sourceExtras })) return null;
  // visuais com capa: a planilha do lançamento entra nos números do funil, como na tela do dashboard
  const cover = tab.kind === "skin" && hasCoverSkin(template.skin) ? await loadCoverData(await createServerSupabase(), d.id, session.workspace.id) : null;
  const syncedAt = data.sync?.lastSyncedAt ?? null;
  // a marca, como na página do dashboard: cor própria e "sem VYZ" só no Personalizado; a logo do dashboard, senão a do workspace (cliente), senão a da organização
  const ws = session.workspace;
  const whiteLabel = !!session.access.entitlements?.whiteLabel;
  const clientLogo = (d.projectId && session.projects?.find((p) => p.id === d.projectId)?.logoUrl) || null;
  return {
    dataset: data.realData,
    linkedPlatforms: data.linkedPlatforms ?? [],
    sourceExtras: data.sourceExtras,
    syncedAt,
    syncHours: syncedAt ? Math.max(0, (Date.now() - Date.parse(syncedAt)) / 3_600_000) : null,
    timeZone: data.sync?.timeZone ?? ws.timezone,
    metricPrefs: d.metricPrefs,
    grid: d.layout[tab.page] ?? null,
    metricGoals: d.metricGoals,
    brand: { color: (whiteLabel && d.brand?.color) || ws.brandColor || "", logo: pickDashboardLogo(d.logoUrl, clientLogo, ws.brandLogoUrl) ?? undefined, hideVyz: whiteLabel && (ws.hideVyzBrand || !!d.brand?.hideVyz) },
    ...(cover ? { cover: cover.cover, sheet: cover.sheet ? { link: cover.sheet.link, rows: cover.sheet.rows, summary: cover.sheet.summary, error: cover.sheet.error } : null } : {}),
  };
}
