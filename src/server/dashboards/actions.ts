"use server";

// Ações de dashboard (Server Actions): criar, editar, duplicar, apagar e
// registrar a exportação. O plano e o papel são conferidos aqui para a mensagem
// sair cedo e de novo no banco (RLS e gatilhos: limit:dashboards, plan:page,
// plan:template, plan:white_label, dashboard:source_disabled). Ocultar página vale em todos
// os planos; página personalizada, só no Avançado (plan:custom_page aqui, plan:page no banco). Tudo com a
// sessão de quem pede; a chave de serviço entra só para o arquivo da logo (copiar ao duplicar,
// apagar junto com o dashboard).

import { randomBytes } from "node:crypto";
import { CARD_MAX, cardMetric } from "@/features/analytics/creatives/card-metrics";
import { withCreativeCards } from "@/features/dashboards/metric-prefs";
import { dashboardLogoPath, isOwnDashboardLogo } from "@/features/dashboards/logo";
import { showsSampleData } from "@/features/dashboards/sample-gate";
import { refresh, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { catalogForTemplate } from "@/features/dashboards/data";
import { pageRules } from "@/features/dashboards/layout/page-rules";
import { canArrangeLayout, fixedGrid, normalizeGrid, type DashboardLayout } from "@/features/dashboards/layout/model";
import type { PageId } from "@/features/templates/types";
import { cleanPageTitle, CUSTOM_PAGE_NAME_MAX, CUSTOM_PAGES_MAX, isCustomPage, nextCustomPageId, titlesFor, type PageTitles } from "@/features/templates/custom-pages";
import { canAddCustomPages } from "@/features/pricing/entitlements";
import { resolvePages } from "@/features/dashboards/pages-change";
import { normalizeScope, withScope, type MetricScope, type ScopePrefs } from "@/features/dashboards/metric-prefs";
import { allowedPages, copyName, defaultPages, settingsToDb, visiblePages, type DashboardDetail } from "@/features/dashboards/model";
import { savedPeriod } from "@/features/dashboards/model";
import { createDashboardSchema, dashboardFieldsSchema, type CreateDashboardInput, type DashboardFields } from "@/features/dashboards/schema";
import type { Json } from "@/lib/supabase/database.types";
import { ACTIVE_PROJECT_COOKIE } from "@/lib/supabase/cookies";
import { anyDashboardTemplate, usesAccounts } from "@/features/templates/live";
import { dashboardTag } from "@/server/analytics/queries";
import { BRAND_BUCKET } from "@/lib/supabase/storage";
import { authorize } from "@/server/auth/workspace";
import { createAdminSupabase } from "@/server/supabase/admin";
import { logActivity } from "@/server/history/log";
import { appError, toActionError, unwrap, type ActionResult } from "@/server/supabase/errors";
import { createServerSupabase } from "@/server/supabase/server";
import { parseMetricGoals } from "@/features/dashboards/goals";
import { brandFor, insertDashboard, pagesFor, sourcesFor, templateFor } from "./create";
import { getDashboard } from "./queries";

const Id = z.uuid();

function fieldErrors(issues: z.core.$ZodIssue[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const key = String(i.path[0] ?? "form");
    out[key] ??= i.message;
  }
  return out;
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw appError("validation", undefined, fieldErrors(r.error.issues));
  return r.data;
}

/** Argumentos do set_dashboard_pages: a lista na ordem, as ocultas dela e os nomes das páginas personalizadas. */
function pagesArgs(dashboardId: string, pages: readonly string[], hidden: readonly string[], titles: PageTitles) {
  return { p_dashboard_id: dashboardId, p_page_type_ids: [...pages], p_hidden: visiblePages(pages, hidden).hidden, p_titles: titlesFor(pages, titles) as Json };
}

/** Cria o dashboard (member) e abre. Erros de plano e limite voltam com a mensagem do banco. */
export async function createDashboard(input: CreateDashboardInput): Promise<ActionResult<{ id: string }>> {
  let id: string;
  try {
    const data = savedPeriod(parse(createDashboardSchema, input));
    const session = await authorize("member");
    const t = templateFor(data.templateId, session);
    const pages = pagesFor(t, session, data.pages);
    const db = await createServerSupabase();
    const accountIds = await sourcesFor(db, session, t, data.accountIds);
    const brand = brandFor(session, data);

    // sem conta ligada, vai para o workspace aberto
    const projectId = (await cookies()).get(ACTIVE_PROJECT_COOKIE)?.value ?? null;
    id = await insertDashboard(db, session, { templateId: t.id, name: data.name, client: data.client, pages, accountIds, settings: settingsToDb(data, data.margin), projectId });
    // create_dashboard não recebe a marca: só grava quando há (Personalizado)
    if (brand.brand_color || brand.hide_vyz_brand) unwrap(await db.from("dashboards").update(brand).eq("id", id));

    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "dashboard.created", entityType: "dashboard", entityId: id, metadata: { template: t.id, pages, accounts: accountIds.length } });
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
  redirect(`/painel/dashboards/${id}?novo=1`);
}

/**
 * Troca o modelo (visual e objetivo) de um dashboard que já existe (member). Só entre os
 * modelos compostos, que têm as mesmas páginas: contas, metas, métricas, marca e filtros
 * ficam. Com outro visual, a arrumação da Visão geral volta ao padrão dele (os blocos são
 * outros). O banco confere de novo o plano e se o modelo está ativo (gatilho).
 */
export async function changeDashboardTemplate(dashboardId: string, templateId: string): Promise<ActionResult> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const session = await authorize("member");
    const target = templateFor(z.string().max(60).parse(templateId), session);
    if (!target.composed) throw appError("dashboard:template_unavailable");
    const current = await getDashboard(dashboardId);
    if (!current) throw appError("dashboard:not_found");
    if (current.templateId === target.id) return { ok: true, data: undefined };
    const before = anyDashboardTemplate(current.templateId);
    const db = await createServerSupabase();
    // páginas que o modelo novo não tem (modelo antigo, fora dos compostos): ficam as que valem.
    // As ocultas e as personalizadas (que não são de modelo nenhum) continuam no dashboard.
    const fits = (p: PageId) => isCustomPage(p) || (target.pages as readonly string[]).includes(p);
    const keep = current.allPages.every(fits);
    const layout: DashboardLayout = { ...current.layout };
    if (before?.skin !== target.skin) delete layout["visao-geral"];
    unwrap(await db.from("dashboards").update({ template_id: target.id, layout: layout as Json }).eq("id", dashboardId));
    if (!keep) {
      const kept = current.allPages.filter(fits);
      pagesFor(target, session, kept.filter((p) => !isCustomPage(p)));
      unwrap(await db.rpc("set_dashboard_pages", pagesArgs(dashboardId, kept, current.hiddenPages, current.pageTitles)));
    }
    updateTag(dashboardTag(dashboardId));
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "dashboard.template_changed", entityType: "dashboard", entityId: dashboardId, metadata: { from: current.templateId, to: target.id } });
    refresh();
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

/**
 * Edita nome, cliente, metas, período, páginas e contas (member). Nas páginas: a ordem, as
 * ocultas (todos os planos; sobra pelo menos uma visível) e as personalizadas (o nome; apagar
 * uma leva os blocos dela). Página personalizada nova entra por addDashboardCustomPage.
 */
export async function updateDashboard(dashboardId: string, input: DashboardFields): Promise<ActionResult> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const data = savedPeriod(parse(dashboardFieldsSchema, input));
    const session = await authorize("member");
    const current = await getDashboard(dashboardId);
    if (!current) throw appError("dashboard:not_found");
    const t = anyDashboardTemplate(current.templateId);
    if (!t) throw appError("dashboard:template_unavailable");
    const change = resolvePages(current, data, canAddCustomPages(session.access.entitlements?.pages));
    if (!change.ok) throw appError(change.code);
    // páginas iguais ficam como estão (mesmo as de um plano anterior); trocar passa pelas regras.
    // Ocultar, mostrar e renomear não trocam a lista: valem em qualquer plano.
    const samePages = change.sameList;
    if (!samePages && change.standard.length) pagesFor(t, session, change.standard);
    // página personalizada apagada: os blocos dela saem junto (a vaga volta vazia)
    const layout: DashboardLayout = { ...current.layout };
    for (const p of change.removedCustom) delete layout[p];
    const layoutChanged = change.removedCustom.some((p) => p in current.layout);
    const db = await createServerSupabase();
    const accountIds = await sourcesFor(
      db,
      session,
      t,
      data.accountIds,
      current.sources.map((s) => s.id),
    );

    // Marca: só muda o que mudou (o gatilho do plano olha a marca nova)
    const brandChanged = (data.brandColor ?? null) !== (current.brand?.color || null) || data.hideVyz !== !!current.brand?.hideVyz;
    const brand = brandChanged ? brandFor(session, data) : {};
    // metas por métrica: só quando o editor manda (uma por métrica)
    const goals = data.metricGoals ? { metric_goals: parseMetricGoals(data.metricGoals) as Json } : {};
    unwrap(
      await db
        .from("dashboards")
        .update({ name: data.name, client_name: data.client, ...settingsToDb(data, data.margin), ...brand, ...goals, ...(layoutChanged ? { layout: layout as Json } : {}) })
        .eq("id", dashboardId),
    );
    // Páginas e contas são trocas atômicas em funções próprias (cada uma numa transação)
    if (!change.same) unwrap(await db.rpc("set_dashboard_pages", pagesArgs(dashboardId, change.pages, change.hidden, change.titles)));
    const before = current.sources.map((s) => s.id).sort();
    if (usesAccounts(t) && [...accountIds].sort().join() !== before.join()) {
      unwrap(await db.rpc("set_dashboard_sources", { p_dashboard_id: dashboardId, p_ad_account_ids: accountIds }));
    }
    // margem e contas mudam o que o dashboard lê: o próximo acesso já vem novo
    updateTag(dashboardTag(dashboardId));
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "dashboard.updated", entityType: "dashboard", entityId: dashboardId, metadata: { pages_changed: !samePages, hidden_pages: change.hidden.length, custom_pages: Object.keys(change.titles).length, brand_changed: brandChanged, accounts: accountIds.length, goals: data.metricGoals?.length ?? null } });
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
  redirect(`/painel/dashboards/${dashboardId}`);
}

/**
 * Cria uma página personalizada no dashboard (member; Avançado e Personalizado): em branco, no
 * fim das abas, com o nome dado. Grava na hora (não espera o Salvar do editor), para a pessoa já
 * montar os blocos dela pelo Personalizar. O banco confere o plano de novo (plan:page) e o nome.
 */
export async function addDashboardCustomPage(dashboardId: string, name: string): Promise<ActionResult<{ id: PageId; title: string }>> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const title = cleanPageTitle(name);
    if (!title) throw appError("dashboard:page_title");
    if (typeof name !== "string" || name.trim().length > CUSTOM_PAGE_NAME_MAX) throw appError("validation", `Use até ${CUSTOM_PAGE_NAME_MAX} caracteres no nome da página.`);
    const session = await authorize("member");
    if (!canAddCustomPages(session.access.entitlements?.pages)) throw appError("plan:custom_page");
    const current = await getDashboard(dashboardId);
    if (!current) throw appError("dashboard:not_found");
    const id = nextCustomPageId(current.allPages);
    if (!id) throw appError("limit:custom_pages", `Este dashboard já tem ${CUSTOM_PAGES_MAX} páginas personalizadas. Apague uma e salve para criar outra.`);
    const db = await createServerSupabase();
    // a página nasce vazia: blocos que sobraram nesta vaga (de uma página apagada fora do editor) saem antes
    if (id in current.layout) {
      const layout: DashboardLayout = { ...current.layout };
      delete layout[id];
      unwrap(await db.from("dashboards").update({ layout: layout as Json }).eq("id", dashboardId));
    }
    unwrap(await db.rpc("set_dashboard_pages", pagesArgs(dashboardId, [...current.allPages, id], current.hiddenPages, { ...current.pageTitles, [id]: title })));
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "dashboard.page_added", entityType: "dashboard", entityId: dashboardId, metadata: { page: id, title } });
    return { ok: true, data: { id, title } };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

/**
 * Oculta ou mostra uma página do dashboard (member; todos os planos), direto do painel de edição.
 * Grava na hora. A última página visível não se oculta: o dashboard precisa de uma aba.
 */
export async function setDashboardPageHidden(dashboardId: string, page: string, hidden: boolean): Promise<ActionResult> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const session = await authorize("member");
    const current = await getDashboard(dashboardId);
    if (!current) throw appError("dashboard:not_found");
    const id = current.allPages.find((p) => p === page);
    if (!id) throw appError("validation", "Página não encontrada neste dashboard.");
    const rest = current.hiddenPages.filter((p) => p !== id);
    const next = hidden ? [...rest, id] : rest;
    if (current.allPages.every((p) => next.includes(p))) throw appError("validation", "O dashboard precisa de pelo menos uma página visível.");
    const db = await createServerSupabase();
    unwrap(await db.rpc("set_dashboard_pages", pagesArgs(dashboardId, current.allPages, next, current.pageTitles)));
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: hidden ? "dashboard.page_hidden" : "dashboard.page_shown", entityType: "dashboard", entityId: dashboardId, metadata: { page: id } });
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

/** Salva as métricas escolhidas de uma plataforma do dashboard (member). Vale em todos os planos. */
export async function saveDashboardMetricPrefs(dashboardId: string, scope: MetricScope, value: ScopePrefs): Promise<ActionResult> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const session = await authorize("member", { access: false });
    const current = await getDashboard(dashboardId);
    if (!current) throw appError("dashboard:not_found");
    const t = anyDashboardTemplate(current.templateId);
    if (!t) throw appError("dashboard:template_unavailable");
    const catalog = catalogForTemplate(t, current.pages);
    if (scope !== catalog.scope) throw appError("validation");
    const clean = normalizeScope(catalog.metrics, value, catalog.pageKpis);
    const db = await createServerSupabase();
    const next = withScope(current.metricPrefs, scope, clean);
    unwrap(await db.from("dashboards").update({ metric_prefs: next as Json }).eq("id", dashboardId));
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "dashboard.metrics_changed", entityType: "dashboard", entityId: dashboardId, metadata: { scope } });
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

/** Métricas dos cards de criativo do dashboard (member): 1 a 4, do catálogo, na ordem escolhida. Vazio volta ao padrão. */
export async function saveDashboardCreativeCards(dashboardId: string, ids: string[]): Promise<ActionResult> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const clean = [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => typeof id === "string" && !!cardMetric(id));
    if (clean.length > CARD_MAX || (ids.length && !clean.length)) throw appError("validation");
    const session = await authorize("member", { access: false });
    const current = await getDashboard(dashboardId);
    if (!current) throw appError("dashboard:not_found");
    const db = await createServerSupabase();
    unwrap(await db.from("dashboards").update({ metric_prefs: withCreativeCards(current.metricPrefs, clean) as Json }).eq("id", dashboardId));
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "dashboard.metrics_changed", entityType: "dashboard", entityId: dashboardId, metadata: { scope: "creatives" } });
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

/** Disposição de uma aba (member+). null = volta para a do template. Só dashboards de exemplo. */
export async function saveDashboardLayout(dashboardId: string, page: string, items: unknown): Promise<ActionResult> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const session = await authorize("member", { access: false });
    const arrange = canArrangeLayout(session.access.tier);
    const current = await getDashboard(dashboardId);
    if (!current) throw appError("dashboard:not_found");
    const t = anyDashboardTemplate(current.templateId);
    if (!t) throw appError("dashboard:template_unavailable");
    // as ocultas também: a pessoa arruma a página antes de mostrar
    if (current.live || !current.allPages.includes(page as PageId)) throw appError("validation");
    const pageId = page as PageId;
    const next: DashboardLayout = { ...current.layout };
    if (items == null) delete next[pageId];
    else {
      const rules = pageRules(t, pageId);
      const valid = normalizeGrid(items, rules.accept, 1);
      // fora do Avançado nada muda de lugar nem de tamanho: o modelo sem os blocos ocultos (o vizinho ocupa o espaço) e, no próximo espaço livre, os cards de plataforma e os blocos pedidos
      const clean = arrange ? valid : fixedGrid(rules.base(), valid);
      if (clean.length === 0) throw appError("validation", "A aba precisa de pelo menos um bloco.");
      next[pageId] = clean;
    }
    const db = await createServerSupabase();
    unwrap(await db.from("dashboards").update({ layout: next as Json }).eq("id", dashboardId));
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: items == null ? "dashboard.layout_reset" : "dashboard.layout_changed", entityType: "dashboard", entityId: dashboardId, metadata: { page: pageId, blocks: next[pageId]?.length ?? 0 } });
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

/** Duplica com as páginas e contas que ainda valem (member). Conta no limite do plano. */
export async function duplicateDashboard(dashboardId: string): Promise<ActionResult> {
  let id: string;
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const session = await authorize("member");
    const d: DashboardDetail | null = await getDashboard(dashboardId);
    if (!d) throw appError("dashboard:not_found");
    const t = templateFor(d.templateId, session);
    const pagesTier = session.access.entitlements?.pages ?? "base";
    const kept = allowedPages(t, pagesTier, d.allPages);
    const pages = kept.length ? kept : defaultPages(t, pagesTier);
    if (pages.length === 0) throw appError("dashboard:no_pages");
    const accountIds = d.sources.filter((s) => s.isEnabled).map((s) => s.id);

    const db = await createServerSupabase();
    id = await insertDashboard(db, session, { templateId: t.id, name: copyName(d.name), client: d.client, pages, accountIds, settings: settingsToDb(d.settings, d.margin) });
    // as ocultas vão junto; as páginas personalizadas também, no plano que as cria (com os blocos, na disposição abaixo)
    const custom: PageId[] = canAddCustomPages(pagesTier) ? d.allPages.filter(isCustomPage) : [];
    const full = kept.length ? d.allPages.filter((p) => kept.includes(p) || custom.includes(p)) : [...pages, ...custom];
    if (custom.length || d.hiddenPages.some((p) => full.includes(p))) unwrap(await db.rpc("set_dashboard_pages", pagesArgs(id, full, d.hiddenPages, d.pageTitles)));
    // a cópia mantém as métricas escolhidas
    if (Object.keys(d.metricPrefs).length) unwrap(await db.from("dashboards").update({ metric_prefs: d.metricPrefs as Json }).eq("id", id));
    // e a disposição de cada aba (menos a das páginas personalizadas que não foram)
    const layout: DashboardLayout = { ...d.layout };
    for (const p of d.allPages.filter(isCustomPage)) if (!custom.includes(p)) delete layout[p];
    if (Object.keys(layout).length) unwrap(await db.from("dashboards").update({ layout: layout as Json }).eq("id", id));
    if (d.brand && session.access.entitlements?.whiteLabel) {
      unwrap(await db.from("dashboards").update({ brand_color: d.brand.color || null, hide_vyz_brand: d.brand.hideVyz }).eq("id", id));
    }
    // a logo do dashboard vai junto: um arquivo novo, na pasta da cópia (apagar um não quebra o outro)
    if (isOwnDashboardLogo(session.workspace.id, d.id, d.logoPath)) {
      const ext = d.logoPath.slice(d.logoPath.lastIndexOf(".") + 1) as "png" | "jpg" | "webp";
      const path = dashboardLogoPath(session.workspace.id, id, randomBytes(8).toString("hex"), ext);
      const copied = await createAdminSupabase({ actorId: session.user.id }).storage.from(BRAND_BUCKET).copy(d.logoPath, path);
      if (copied.error) console.error("[vyz] copiar logo do dashboard", copied.error.message);
      else {
        const saved = await db.from("dashboards").update({ brand_logo_path: path }).eq("id", id);
        if (saved.error) console.error("[vyz] gravar logo da cópia", saved.error.message);
      }
    }
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "dashboard.duplicated", entityType: "dashboard", entityId: id, metadata: { from: d.id } });
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
  redirect(`/painel/dashboards/${id}`);
}

/**
 * Apaga o dashboard (member). Links, agendamentos e páginas vão junto (cascata);
 * o histórico de exportações e envios fica, com o nome.
 */
export async function deleteDashboard(dashboardId: string): Promise<ActionResult> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const session = await authorize("member", { access: false });
    const db = await createServerSupabase();
    const gone = unwrap(await db.from("dashboards").delete().eq("id", dashboardId).eq("workspace_id", session.workspace.id).select("id, name, brand_logo_path")) ?? [];
    if (gone.length === 0) throw appError("dashboard:not_found");
    // a logo dele não serve para mais nada
    const logo = gone[0].brand_logo_path;
    if (isOwnDashboardLogo(session.workspace.id, dashboardId, logo)) {
      const removed = await createAdminSupabase({ actorId: session.user.id }).storage.from(BRAND_BUCKET).remove([logo]);
      if (removed.error) console.error("[vyz] apagar logo do dashboard", removed.error.message);
    }
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "dashboard.deleted", entityType: "dashboard", entityId: dashboardId, metadata: { name: gone[0].name } });
    refresh();
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

const ExportInput = z.object({
  dashboardId: Id,
  period: z.string().max(10),
  pages: z.number().int().min(1).max(20),
});

/** Registra a exportação em PDF (o PDF sai da impressão do navegador). */
export async function recordExport(input: { dashboardId: string; period: string; pages: number }): Promise<ActionResult> {
  try {
    const data = parse(ExportInput, input);
    const session = await authorize("member");
    const d = await getDashboard(data.dashboardId);
    if (!d) throw appError("dashboard:not_found");
    // PDF com dados de exemplo não sai: primeiro uma conta ligada
    if (showsSampleData(d)) throw appError("dashboard:sample_only");
    const db = await createServerSupabase();
    unwrap(
      await db.from("dashboard_exports").insert({ workspace_id: session.workspace.id, dashboard_id: d.id, dashboard_name: d.name, kind: "pdf", created_by: session.user.id }),
    );
    await logActivity({ workspaceId: session.workspace.id, actorId: session.user.id, event: "dashboard.exported", entityType: "dashboard", entityId: d.id, metadata: { format: "pdf", period: data.period, pages: data.pages } });
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

const TemplateSearchInput = z.object({
  query: z.string().trim().min(1).max(300),
  via: z.enum(["text", "voice", "example"]),
  suggested: z.array(z.string().max(60)).max(5),
});

/** Registra o pedido feito ao assistente ao criar um dashboard (o que a pessoa procurou e o que foi sugerido). */
export async function recordTemplateSearch(input: { query: string; via: "text" | "voice" | "example"; suggested: string[] }): Promise<ActionResult> {
  try {
    const data = parse(TemplateSearchInput, input);
    const session = await authorize("member", { access: false });
    await logActivity({
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      event: "dashboard.template_search",
      metadata: { query: data.query, via: data.via, suggested: data.suggested.filter((id) => !!anyDashboardTemplate(id)) },
    });
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}
