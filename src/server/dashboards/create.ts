import "server-only";

// Regras de criação de dashboard que o site (Server Actions) e o app (API v1)
// repetem: modelo liberado no plano, páginas, contas e marca, e a criação em si.
// Tudo com o cliente de quem pede (RLS); o banco confere de novo (gatilhos).

import { isGenericAdPlatform } from "@/features/accounts/connection-modes";
import { allowedPages, settingsToDb } from "@/features/dashboards/model";
import type { DashboardFields } from "@/features/dashboards/schema";
import { canUse } from "@/features/pricing/entitlements";
import { isCrmSyncPlatform } from "@/features/sync/crm";
import { anyDashboardTemplate, REAL_DATA_PLATFORMS, usesAccounts } from "@/features/templates/live";
import type { DashboardTemplate } from "@/features/templates/types";
import type { WorkspaceSession } from "@/features/workspace/session";
import { appError, unwrap } from "@/server/supabase/errors";
import type { DB } from "@/server/supabase/server";

export function templateFor(id: string, session: WorkspaceSession): DashboardTemplate {
  const t = anyDashboardTemplate(id);
  if (!t) throw appError("dashboard:template_unavailable");
  if (!canUse(session.access.tier ?? "base", t.tier)) throw appError("plan:template");
  return t;
}

/** Páginas pedidas que o plano libera; se nenhuma vale, explica o porquê. */
export function pagesFor(t: DashboardTemplate, session: WorkspaceSession, asked: readonly string[]) {
  const pages = allowedPages(t, session.access.entitlements?.pages ?? "base", asked);
  if (pages.length === 0) throw appError("dashboard:no_pages", "Escolha pelo menos uma página liberada no seu plano.");
  if (pages.length < new Set(asked).size) throw appError("plan:page");
  return pages;
}

/**
 * Contas de um dashboard com dados reais, conferidas no banco: do workspace, da
 * plataforma do template e ativas. As que já estavam ligadas (keep) podem ficar
 * mesmo desativadas: o histórico continua visível.
 */
export async function sourcesFor(db: DB, session: WorkspaceSession, t: DashboardTemplate, ids: readonly string[], keep: readonly string[] = []): Promise<string[]> {
  if (!usesAccounts(t)) return [];
  const unique = [...new Set(ids)];
  // as contas são opcionais: sem conta, o dashboard mostra a amostra
  if (unique.length === 0) return [];
  const rows = unwrap(await db.from("ad_accounts").select("id, name, platform_id, is_enabled").eq("workspace_id", session.workspace.id).in("id", unique)) ?? [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const id of unique) {
    const a = byId.get(id);
    if (!a || !(t.sources.includes(a.platform_id as never) || isGenericAdPlatform(a.platform_id) || isCrmSyncPlatform(a.platform_id))) throw appError("dashboard:source_platform");
    if (!(REAL_DATA_PLATFORMS as readonly string[]).includes(a.platform_id)) throw appError("dashboard:source_platform");
    if (!a.is_enabled && !keep.includes(id)) throw appError("dashboard:source_disabled", `Ative a conta “${a.name}” em Contas antes de usá-la num dashboard.`);
  }
  return unique;
}

/** Marca própria só no Personalizado; tirar a marca nunca exige plano. */
export function brandFor(session: WorkspaceSession, f: Pick<DashboardFields, "brandColor" | "hideVyz">) {
  const wants = !!f.brandColor || f.hideVyz;
  if (wants && !session.access.entitlements?.whiteLabel) throw appError("plan:white_label");
  return { brand_color: f.brandColor, hide_vyz_brand: f.hideVyz };
}

/**
 * Grava o dashboard pelo RPC create_dashboard. Sem conta ligada, o banco poria no workspace
 * (cliente) mais antigo: com projectId, vai para o escolhido (o RLS confere o acesso).
 */
export async function insertDashboard(
  db: DB,
  session: WorkspaceSession,
  input: { templateId: string; name: string; client: string; pages: string[]; accountIds: string[]; settings: ReturnType<typeof settingsToDb>; projectId?: string | null },
): Promise<string> {
  const id = unwrap(
    await db.rpc("create_dashboard", {
      p_workspace_id: session.workspace.id,
      p_template_id: input.templateId,
      p_name: input.name,
      p_client_name: input.client,
      p_settings: input.settings,
      p_page_type_ids: input.pages,
      p_ad_account_ids: input.accountIds,
    }),
  );
  if (!id) throw appError("unknown");
  const project = input.projectId;
  if (!input.accountIds.length && project && session.projects?.some((p) => p.id === project)) await db.from("dashboards").update({ project_id: project }).eq("id", id);
  return id;
}
