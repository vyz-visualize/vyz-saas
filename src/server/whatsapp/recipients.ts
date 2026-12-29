import "server-only";

// Gerenciamento completo de destinatários do WhatsApp (clientes e equipe),
// validação de planos/limites, escopo isolado, link dedicado do Portal do
// Cliente (AES-GCM), códigos de verificação (hash + RPC atômica), envio de
// relatórios/alertas e trilha de auditoria detalhada no banco.

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { normalizePhone } from "@/features/checkout/phone";
import type { Insight } from "@/features/insights/insights";
import {
  DEFAULT_WHATSAPP_BLOCKS,
  isWhatsappBlock,
  isWhatsappRecipientKind,
  isWhatsappScope,
  recipientAlertParams,
  recipientDailyParams,
  recipientWeeklyParams,
  recipientWelcomeParams,
  type WhatsappBlock,
  type WhatsappRecipientKind,
  type WhatsappScope,
} from "@/features/whatsapp/recipient-reports";
import {
  decideRecipientConsent,
  splitRecipientTargets,
  type SpaceTarget,
} from "@/features/whatsapp/recipient-space";
import {
  alertKey,
  allowedWhatsappReportKinds,
  evaluateWhatsappLimit,
  filterReportsForTier,
  pickAlerts,
  WHATSAPP_INVITE_TTL_MS,
  type WhatsappLimitEvaluation,
} from "@/features/whatsapp/rules";
import { isReportKind, type ReportKind, type TemplateId } from "@/features/whatsapp/templates";
import { hasRole, type WorkspaceSession } from "@/features/workspace/session";
import type { Json, Tables } from "@/lib/supabase/database.types";
import { serverEnv } from "@/server/env";
import { logActivity } from "@/server/history/log";
import { appOrigin } from "@/server/http/request";
import { loadWorkspaceInsights, userProjectIds } from "@/server/insights/load";
import { hitRateLimit } from "@/server/security/rate-limit";
import { newShareToken } from "@/server/share/token";
import { appError, fromPostgrest } from "@/server/supabase/errors";
import type { DB } from "@/server/supabase/server";
import { sendTemplate, type SendResult } from "./client";
import { decryptPortalToken, encryptPortalToken } from "./crypto";
import { ReportContext } from "./service";

export type RecipientRow = Tables<"whatsapp_recipients">;

export type RecipientEventType =
  | "created"
  | "updated"
  | "deleted"
  | "code_sent"
  | "code_failed"
  | "verified"
  | "opt_in"
  | "opt_out"
  | "resumed"
  | "paused"
  | "unpaused"
  | "expired"
  | "report_sent"
  | "report_failed"
  | "report_skipped"
  | "portal_link_created"
  | "portal_link_revoked"
  | "limit_blocked"
  | "delivery_updated";

export type RecipientEventSource = "web" | "api" | "mobile" | "webhook" | "cron";

export type MessageTriggeredBy =
  | "cron_daily"
  | "cron_weekly"
  | "cron_alerts"
  | "manual_test"
  | "verification"
  | "welcome"
  | "webhook_inbound"
  | "api";

const MAX_ATTEMPTS = 5;

export function hashRecipientCode(recipientId: string, code: string): string {
  return createHmac("sha256", serverEnv().SUPABASE_SERVICE_ROLE_KEY)
    .update(`recipient:${recipientId}:${code}`)
    .digest("hex");
}

function mapDeliveryStatus(status: SendResult["status"]): "sent" | "simulated" | "failed" {
  if (status === "simulado") return "simulated";
  return status;
}

/** Grava um evento imutável na trilha whatsapp_recipient_events (nunca inclui OTP em claro). */
export async function recordRecipientEvent(
  db: DB,
  input: {
    workspaceId: string;
    recipientId?: string | null;
    subscriptionId?: string | null;
    actorId?: string | null;
    eventType: RecipientEventType;
    source: RecipientEventSource;
    phone?: string | null;
    details?: Record<string, Json | undefined>;
  },
) {
  const cleanDetails: Record<string, Json> = {};
  for (const [k, v] of Object.entries(input.details ?? {})) {
    if (v !== undefined) cleanDetails[k] = v;
  }
  const { error } = await db.from("whatsapp_recipient_events").insert({
    workspace_id: input.workspaceId,
    recipient_id: input.recipientId ?? null,
    subscription_id: input.subscriptionId ?? null,
    actor_id: input.actorId ?? null,
    event_type: input.eventType,
    source: input.source,
    phone: input.phone ?? null,
    details: cleanDetails,
  });
  if (error) console.error("[vyz] whatsapp event log", error);
}

/** Grava uma mensagem detalhada em whatsapp_messages. */
export async function recordRecipientMessage(
  db: DB,
  input: {
    workspaceId: string;
    recipientId?: string | null;
    subscriptionId?: string | null;
    phone: string;
    direction: "out" | "in";
    kind: TemplateId | "convite" | "teste" | "texto" | "resposta";
    result?: SendResult;
    body?: string | null;
    providerMessageId?: string | null;
    refKey?: string | null;
    scope?: string | null;
    projectIds?: string[] | null;
    dashboardIds?: string[] | null;
    blocks?: string[] | null;
    templateParams?: Json | null;
    providerPayload?: Json | null;
    triggeredBy?: MessageTriggeredBy | null;
    actorId?: string | null;
  },
) {
  const r = input.result;
  const status = r ? r.status : "received";
  const deliveryStatus = r ? mapDeliveryStatus(r.status) : "received";
  const failedAt = r?.status === "failed" ? new Date().toISOString() : null;
  const { error } = await db.from("whatsapp_messages").insert({
    workspace_id: input.workspaceId,
    recipient_id: input.recipientId ?? null,
    subscription_id: input.subscriptionId ?? null,
    phone: input.phone,
    direction: input.direction,
    kind: input.kind,
    template: r?.template ?? null,
    status,
    delivery_status: deliveryStatus,
    provider_message_id: r?.providerMessageId ?? input.providerMessageId ?? null,
    ref_key: input.refKey ?? null,
    body: input.body ?? r?.body ?? null,
    error: r?.error ?? null,
    error_code: r?.errorCode != null ? String(r.errorCode) : null,
    failed_at: failedAt,
    scope: input.scope ?? null,
    project_ids: input.projectIds ?? null,
    dashboard_ids: input.dashboardIds ?? null,
    blocks: input.blocks ?? null,
    template_params: input.templateParams ?? null,
    provider_payload: input.providerPayload ?? null,
    triggered_by: input.triggeredBy ?? null,
    actor_id: input.actorId ?? null,
  });
  if (error) console.error("[vyz] whatsapp message log", error);
}

export type RecipientView = {
  id: string;
  workspaceId: string;
  kind: WhatsappRecipientKind;
  name: string;
  phone: string;
  notes: string | null;
  scope: WhatsappScope;
  /** Espaço do cadastro (um cadastro por telefone em cada espaço); null no escopo organização. */
  projectId: string | null;
  projectIds: string[];
  dashboardIds: string[];
  reports: ReportKind[];
  blocks: WhatsappBlock[];
  portalDashboardId: string | null;
  hasPortalLink: boolean;
  audioSummary: boolean;
  status: "pending" | "active" | "declined" | "expired";
  verificationMethod: string;
  consentDeclaredAt: string | null;
  verifiedAt: string | null;
  optedInAt: string | null;
  optInSource: string | null;
  optedOutAt: string | null;
  optOutReason: string | null;
  paused: boolean;
  pausedAt: string | null;
  welcomeSentAt: string | null;
  lastSentAt: string | null;
  lastSentKind: string | null;
  lastSentStatus: string | null;
  lastError: string | null;
  inviteSentAt: string | null;
  inviteExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function toRecipientView(r: RecipientRow): RecipientView {
  return {
    id: r.id,
    workspaceId: r.workspace_id,
    kind: isWhatsappRecipientKind(r.kind) ? r.kind : "client",
    name: r.name,
    phone: r.phone,
    notes: r.notes,
    scope: isWhatsappScope(r.scope) ? r.scope : "projects",
    projectId: r.scope === "organization" ? null : (r.project_id ?? r.project_ids?.[0] ?? null),
    projectIds: r.project_ids ?? [],
    dashboardIds: r.dashboard_ids ?? [],
    reports: (r.reports ?? []).filter(isReportKind),
    blocks: (r.blocks ?? []).filter(isWhatsappBlock),
    portalDashboardId: r.portal_dashboard_id,
    hasPortalLink: Boolean(r.portal_share_link_id && r.portal_token_enc),
    audioSummary: r.audio_summary,
    status: (r.status as RecipientView["status"]) ?? "pending",
    verificationMethod: r.verification_method,
    consentDeclaredAt: r.consent_declared_at,
    verifiedAt: r.verified_at,
    optedInAt: r.opted_in_at,
    optInSource: r.opt_in_source,
    optedOutAt: r.opted_out_at,
    optOutReason: r.opt_out_reason,
    paused: r.paused,
    pausedAt: r.paused_at,
    welcomeSentAt: r.welcome_sent_at,
    lastSentAt: r.last_sent_at,
    lastSentKind: r.last_sent_kind,
    lastSentStatus: r.last_sent_status,
    lastError: r.last_error,
    inviteSentAt: r.invite_sent_at,
    inviteExpiresAt: r.invite_expires_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const CreateRecipientSchema = z.object({
  kind: z.enum(["client", "member"]).default("client"),
  name: z.string().trim().min(1, "Informe o nome do destinatário.").max(120),
  phone: z.string().trim().min(8, "Informe um WhatsApp válido com DDD."),
  notes: z.string().trim().max(200).nullable().optional(),
  scope: z.enum(["projects", "organization", "dashboards"]).default("projects"),
  projectIds: z.array(z.uuid()).max(50).default([]),
  dashboardIds: z.array(z.uuid()).max(50).default([]),
  reports: z.array(z.string()).max(4).optional(),
  blocks: z.array(z.string()).max(7).optional(),
  portalDashboardId: z.uuid().nullable().optional(),
  consentDeclared: z.boolean().refine((v) => v === true, "Confirme que o destinatário autorizou receber relatórios pelo WhatsApp."),
});

export const UpdateRecipientSchema = z.object({
  kind: z.enum(["client", "member"]).optional(),
  name: z.string().trim().min(1, "Informe o nome do destinatário.").max(120).optional(),
  phone: z.string().trim().min(8, "Informe um WhatsApp válido com DDD.").optional(),
  notes: z.string().trim().max(200).nullable().optional(),
  scope: z.enum(["projects", "organization", "dashboards"]).optional(),
  projectIds: z.array(z.uuid()).max(50).optional(),
  dashboardIds: z.array(z.uuid()).max(50).optional(),
  reports: z.array(z.string()).max(4).optional(),
  blocks: z.array(z.string()).max(7).optional(),
  portalDashboardId: z.uuid().nullable().optional(),
  paused: z.boolean().optional(),
});

export type CreateRecipientInput = z.input<typeof CreateRecipientSchema>;
export type UpdateRecipientInput = z.input<typeof UpdateRecipientSchema>;

function assertManagePermission(session: WorkspaceSession) {
  if (!hasRole(session.role, "member")) {
    throw appError("forbidden", "Apenas membros ou administradores podem gerenciar destinatários de WhatsApp.");
  }
  if (!session.access.hasAccess || !session.access.entitlements?.whatsappReports) {
    throw appError("plan:whatsapp", "Relatórios no WhatsApp exigem um plano ativo.");
  }
}

async function allowedProjectSet(db: DB, session: WorkspaceSession): Promise<Set<string> | null> {
  if (hasRole(session.role, "admin")) return null;
  const ids = await userProjectIds(db, session.workspace.id, session.user.id);
  return ids ? new Set(ids) : null;
}

function canUserAccessRecipient(r: RecipientRow, allowedProjects: Set<string> | null, dashToProject: Map<string, string | null>): boolean {
  if (!allowedProjects) return true;
  if (r.scope === "organization") return true;
  if (r.scope === "projects") {
    return (r.project_ids ?? []).length > 0 && (r.project_ids ?? []).every((id) => allowedProjects.has(id));
  }
  if (r.scope === "dashboards") {
    return (r.dashboard_ids ?? []).length > 0 && (r.dashboard_ids ?? []).every((did) => {
      const pid = dashToProject.get(did);
      return pid ? allowedProjects.has(pid) : false;
    });
  }
  return false;
}

async function loadWorkspaceScopeCatalog(db: DB, workspaceId: string) {
  const [{ data: projects }, { data: dashboards }, { data: recipients }, { count: subsCount }] = await Promise.all([
    db.from("projects").select("id, name").eq("workspace_id", workspaceId).order("name"),
    db.from("dashboards").select("id, name, project_id").eq("workspace_id", workspaceId).order("name"),
    db.from("whatsapp_recipients").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
    db.from("whatsapp_subscriptions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).not("verified_at", "is", null).is("opted_out_at", null),
  ]);
  const dashToProject = new Map<string, string | null>((dashboards ?? []).map((d) => [d.id, d.project_id]));
  return {
    projects: projects ?? [],
    dashboards: dashboards ?? [],
    recipients: recipients ?? [],
    verifiedSubsCount: subsCount ?? 0,
    dashToProject,
  };
}

function resolveEffectiveProjectIds(
  scope: WhatsappScope,
  projectIds: string[],
  dashboardIds: string[],
  dashToProject: Map<string, string | null>,
): string[] {
  if (scope === "organization") return [];
  if (scope === "projects") return [...new Set(projectIds)];
  const resolved = dashboardIds.map((id) => dashToProject.get(id)).filter((v): v is string => Boolean(v));
  return [...new Set(resolved)];
}

/** Lista destinatários acessíveis ao usuário + catálogo de espaços/dashboards + avaliação de limites do plano. */
export async function listWorkspaceRecipients(db: DB, session: WorkspaceSession): Promise<{
  canManage: boolean;
  recipients: RecipientView[];
  limit: WhatsappLimitEvaluation;
  projects: { id: string; name: string }[];
  dashboards: { id: string; name: string; projectId: string | null }[];
}> {
  const [catalog, allowedProjects] = await Promise.all([
    loadWorkspaceScopeCatalog(db, session.workspace.id),
    allowedProjectSet(db, session),
  ]);

  const visibleProjects = allowedProjects
    ? catalog.projects.filter((p) => allowedProjects.has(p.id))
    : catalog.projects;

  const visibleDashboards = allowedProjects
    ? catalog.dashboards.filter((d) => d.project_id && allowedProjects.has(d.project_id))
    : catalog.dashboards;

  const visibleRecipients = hasRole(session.role, "member")
    ? catalog.recipients.filter((r) => canUserAccessRecipient(r, allowedProjects, catalog.dashToProject))
    : [];

  const limit = evaluateWhatsappLimit({
    tier: session.access.hasAccess ? session.access.tier : null,
    totalSpaces: catalog.projects.length,
    existingRecipients: catalog.recipients.map((r) => ({
      id: r.id,
      status: r.status,
      scope: r.scope,
      projectIds: resolveEffectiveProjectIds(
        isWhatsappScope(r.scope) ? r.scope : "projects",
        r.project_ids ?? [],
        r.dashboard_ids ?? [],
        catalog.dashToProject,
      ),
    })),
    existingSubscriptionsCount: catalog.verifiedSubsCount,
  });

  return {
    canManage: hasRole(session.role, "member"),
    recipients: visibleRecipients.map(toRecipientView),
    limit,
    projects: visibleProjects.map((p) => ({ id: p.id, name: p.name })),
    dashboards: visibleDashboards.map((d) => ({ id: d.id, name: d.name, projectId: d.project_id })),
  };
}

/** Busca um destinatário específico garantindo pertencimento ao workspace e acesso do usuário. */
export async function getWorkspaceRecipient(db: DB, session: WorkspaceSession, recipientId: string): Promise<RecipientRow> {
  if (!hasRole(session.role, "member")) {
    throw appError("forbidden", "Apenas membros ou administradores podem acessar destinatários.");
  }
  const { data: row } = await db
    .from("whatsapp_recipients")
    .select("*")
    .eq("id", recipientId)
    .eq("workspace_id", session.workspace.id)
    .maybeSingle();
  if (!row) throw appError("not_found", "Destinatário não encontrado.");

  const allowedProjects = await allowedProjectSet(db, session);
  if (allowedProjects) {
    const { data: dashes } = await db.from("dashboards").select("id, project_id").eq("workspace_id", session.workspace.id);
    const dashToProject = new Map<string, string | null>((dashes ?? []).map((d) => [d.id, d.project_id]));
    if (!canUserAccessRecipient(row, allowedProjects, dashToProject)) {
      throw appError("forbidden", "Você não tem acesso aos espaços deste destinatário.");
    }
  }
  return row;
}

async function createDedicatedPortalLink(
  db: DB,
  input: { workspaceId: string; dashboardId: string; recipientName: string; actorId: string; hideSpend: boolean },
): Promise<{ shareLinkId: string; tokenEnc: string }> {
  const { token, hash, hint } = newShareToken();
  const { data: link, error } = await db
    .from("share_links")
    .insert({
      workspace_id: input.workspaceId,
      dashboard_id: input.dashboardId,
      token_hash: hash,
      token_hint: hint,
      hide_spend: input.hideSpend,
      expires_at: null,
      created_by: input.actorId,
      recipient_name: `WhatsApp · ${input.recipientName}`.slice(0, 80),
    })
    .select("id")
    .single();
  if (error || !link) throw error ? fromPostgrest(error) : appError("unknown");
  return { shareLinkId: link.id, tokenEnc: encryptPortalToken(token) };
}

async function revokeDedicatedPortalLink(db: DB, workspaceId: string, shareLinkId: string | null) {
  if (!shareLinkId) return;
  await db
    .from("share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", shareLinkId)
    .eq("workspace_id", workspaceId)
    .is("revoked_at", null);
}

/** Envia (ou reenvia) código de confirmação de 6 dígitos para o destinatário (validade 48h). */
async function dispatchVerificationCode(
  db: DB,
  recipient: RecipientRow,
  actorId: string | null,
  source: RecipientEventSource,
): Promise<SendResult> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + WHATSAPP_INVITE_TTL_MS).toISOString();

  await db
    .from("whatsapp_verification_codes")
    .update({ consumed_at: now.toISOString() })
    .eq("recipient_id", recipient.id)
    .is("consumed_at", null);

  await db.from("whatsapp_verification_codes").insert({
    recipient_id: recipient.id,
    subscription_id: null,
    phone: recipient.phone,
    code_hash: hashRecipientCode(recipient.id, code),
    expires_at: expiresAt,
  });

  const r = await sendTemplate(recipient.phone, "codigo", [code]);
  // NUNCA gravar código OTP em claro em logs nem no banco
  const safeResult: SendResult = { ...r, body: r.body.replace(code, "******") };

  await recordRecipientMessage(db, {
    workspaceId: recipient.workspace_id,
    recipientId: recipient.id,
    phone: recipient.phone,
    direction: "out",
    kind: "codigo",
    result: safeResult,
    scope: recipient.scope,
    projectIds: recipient.project_ids,
    dashboardIds: recipient.dashboard_ids,
    blocks: recipient.blocks,
    templateParams: ["******"],
    triggeredBy: "verification",
    actorId,
  });

  await db
    .from("whatsapp_recipients")
    .update({
      invite_sent_at: now.toISOString(),
      invite_expires_at: expiresAt,
      last_sent_at: now.toISOString(),
      last_sent_kind: "codigo",
      last_sent_status: mapDeliveryStatus(r.status),
      last_error: r.error,
    })
    .eq("id", recipient.id);

  await recordRecipientEvent(db, {
    workspaceId: recipient.workspace_id,
    recipientId: recipient.id,
    actorId,
    eventType: r.status === "failed" ? "code_failed" : "code_sent",
    source,
    phone: recipient.phone,
    details: {
      status: mapDeliveryStatus(r.status),
      provider_message_id: r.providerMessageId,
      error: r.error,
      error_code: r.errorCode != null ? String(r.errorCode) : null,
      expires_at: expiresAt,
    },
  });

  if (r.status === "simulado") {
    console.info(`[vyz] whatsapp simulado (destinatário ${recipient.id}): código de verificação ${code}`);
  }

  return safeResult;
}

function validateScopeAndPortal(input: {
  scope: WhatsappScope;
  projectIds: string[];
  dashboardIds: string[];
  blocks: WhatsappBlock[];
  portalDashboardId: string | null;
  catalog: Awaited<ReturnType<typeof loadWorkspaceScopeCatalog>>;
  allowedProjects: Set<string> | null;
}) {
  const validProjectIds = new Set(input.catalog.projects.map((p) => p.id));
  const validDashboardIds = new Set(input.catalog.dashboards.map((d) => d.id));

  let projectIds = [...new Set(input.projectIds)];
  let dashboardIds = [...new Set(input.dashboardIds)];

  if (input.scope === "projects") {
    if (!projectIds.length) throw appError("validation", "Selecione pelo menos um espaço/cliente.");
    for (const pid of projectIds) {
      if (!validProjectIds.has(pid)) throw appError("validation", "Espaço inválido para esta organização.");
      if (input.allowedProjects && !input.allowedProjects.has(pid)) throw appError("forbidden", "Você não tem acesso a um dos espaços selecionados.");
    }
    dashboardIds = [];
  } else if (input.scope === "dashboards") {
    if (!dashboardIds.length) throw appError("validation", "Selecione pelo menos um dashboard.");
    for (const did of dashboardIds) {
      if (!validDashboardIds.has(did)) throw appError("validation", "Dashboard inválido para esta organização.");
      const pid = input.catalog.dashToProject.get(did);
      if (input.allowedProjects && (!pid || !input.allowedProjects.has(pid))) {
        throw appError("forbidden", "Você não tem acesso a um dos dashboards selecionados.");
      }
    }
    projectIds = resolveEffectiveProjectIds("dashboards", [], dashboardIds, input.catalog.dashToProject);
  } else {
    projectIds = [];
    dashboardIds = [];
  }

  let portalDashboardId: string | null = input.portalDashboardId;
  if (input.blocks.includes("portal")) {
    if (!portalDashboardId && dashboardIds.length === 1) {
      portalDashboardId = dashboardIds[0];
    }
    if (!portalDashboardId) {
      throw appError("validation", "Escolha qual dashboard será aberto no Link do Portal do Cliente.");
    }
    if (!validDashboardIds.has(portalDashboardId)) {
      throw appError("validation", "Dashboard do Portal inválido.");
    }
    const pid = input.catalog.dashToProject.get(portalDashboardId);
    if (input.allowedProjects && (!pid || !input.allowedProjects.has(pid))) {
      throw appError("forbidden", "Você não tem acesso ao dashboard escolhido para o Portal.");
    }
    if (input.scope === "projects" && pid && !projectIds.includes(pid)) {
      throw appError("validation", "O dashboard do Portal precisa pertencer a um dos espaços selecionados.");
    }
    if (input.scope === "dashboards" && !dashboardIds.includes(portalDashboardId)) {
      throw appError("validation", "O dashboard do Portal precisa estar entre os dashboards selecionados.");
    }
  } else {
    portalDashboardId = null;
  }

  return { projectIds, dashboardIds, portalDashboardId };
}

type ConsentFields = {
  status: "pending" | "active" | "declined";
  verified_at: string | null;
  opted_in_at: string | null;
  opt_in_source: string | null;
  opted_out_at: string | null;
  opt_out_reason: string | null;
};

type ConsentPlan =
  | { kind: "reuse"; fromId: string; fields: ConsentFields }
  | { kind: "blocked"; blockedById: string | null; fields: ConsentFields }
  | { kind: "verify"; fields: ConsentFields };

/**
 * Consentimento do telefone na organização: olha os outros cadastros do mesmo
 * telefone (exceto excludeId). PARAR em qualquer cadastro bloqueia; cadastro
 * verificado e ativo permite reaproveitar o opt-in sem novo código.
 */
async function planPhoneConsent(db: DB, workspaceId: string, phone: string, excludeId?: string): Promise<ConsentPlan> {
  const { data } = await db
    .from("whatsapp_recipients")
    .select("id, status, verified_at, opted_in_at, opt_in_source, opted_out_at")
    .eq("workspace_id", workspaceId)
    .eq("phone", phone);
  const siblings = (data ?? []).filter((s) => s.id !== excludeId);
  const decision = decideRecipientConsent(siblings);
  if (decision.kind === "blocked") {
    return {
      kind: "blocked",
      blockedById: decision.blockedByRecipientId,
      fields: {
        status: "declined",
        verified_at: null,
        opted_in_at: null,
        opt_in_source: null,
        opted_out_at: new Date().toISOString(),
        opt_out_reason: "PARAR",
      },
    };
  }
  if (decision.kind === "reuse") {
    const from = decision.from;
    return {
      kind: "reuse",
      fromId: from.id,
      fields: {
        status: "active",
        verified_at: from.verified_at,
        opted_in_at: from.opted_in_at ?? from.verified_at,
        opt_in_source: from.opt_in_source ?? "whatsapp",
        opted_out_at: null,
        opt_out_reason: null,
      },
    };
  }
  return {
    kind: "verify",
    fields: { status: "pending", verified_at: null, opted_in_at: null, opt_in_source: null, opted_out_at: null, opt_out_reason: null },
  };
}

/** Espaço de um cadastro existente (null no escopo organização). */
function recipientProjectId(r: Pick<RecipientRow, "scope" | "project_id" | "project_ids">): string | null {
  if (r.scope === "organization") return null;
  return r.project_id ?? r.project_ids?.[0] ?? null;
}

function sameSpace(
  r: Pick<RecipientRow, "scope" | "project_id" | "project_ids">,
  target: Pick<SpaceTarget, "scope" | "projectId">,
): boolean {
  if (target.scope === "organization") return r.scope === "organization";
  return r.scope !== "organization" && recipientProjectId(r) === target.projectId;
}

function limitLike(r: RecipientRow, dashToProject: Map<string, string | null>) {
  return {
    id: r.id,
    status: r.status,
    scope: r.scope,
    projectIds: resolveEffectiveProjectIds(
      isWhatsappScope(r.scope) ? r.scope : "projects",
      r.project_ids ?? [],
      r.dashboard_ids ?? [],
      dashToProject,
    ),
  };
}

/** Portal só entra no cadastro do espaço dono do dashboard escolhido. */
function portalForTarget(
  target: SpaceTarget,
  blocks: WhatsappBlock[],
  portalDashboardId: string | null,
  dashToProject: Map<string, string | null>,
): { blocks: WhatsappBlock[]; portalDashboardId: string | null } {
  if (!blocks.includes("portal") || !portalDashboardId) return { blocks, portalDashboardId: null };
  if (target.scope === "organization") return { blocks, portalDashboardId };
  const owner = dashToProject.get(portalDashboardId) ?? null;
  if (owner && owner === target.projectId) {
    if (target.scope === "dashboards" && !target.dashboardIds.includes(portalDashboardId)) {
      return { blocks: blocks.filter((b) => b !== "portal"), portalDashboardId: null };
    }
    return { blocks, portalDashboardId };
  }
  return { blocks: blocks.filter((b) => b !== "portal"), portalDashboardId: null };
}

function duplicateMessage(target: SpaceTarget): string {
  return target.scope === "organization"
    ? "Este número de WhatsApp já está cadastrado com escopo da organização inteira."
    : "Este número de WhatsApp já está cadastrado neste espaço.";
}

/**
 * Cadastra destinatário(s): valida plano/limite, cria portal link se marcado e
 * envia código de 6 dígitos. Um cadastro vale para um único espaço; se a seleção
 * tiver vários espaços (ou dashboards de espaços diferentes), cria um cadastro
 * por espaço, cada um com seus relatórios e blocos.
 *
 * Consentimento: se o telefone já confirmou em outro espaço da mesma organização,
 * o novo cadastro entra ativo sem novo código; se o telefone respondeu PARAR,
 * o novo cadastro fica bloqueado até o cliente responder VOLTAR.
 */
export async function createWorkspaceRecipient(
  db: DB,
  session: WorkspaceSession,
  rawInput: CreateRecipientInput,
  source: RecipientEventSource,
): Promise<{ recipient: RecipientView; recipients: RecipientView[]; created: number; simulated: boolean; codeSent: boolean }> {
  assertManagePermission(session);
  const parsed = CreateRecipientSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw appError("validation", parsed.error.issues[0]?.message ?? "Dados inválidos.");
  }

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) throw appError("validation", "Informe um WhatsApp válido com DDD.");

  const [catalog, allowedProjects] = await Promise.all([
    loadWorkspaceScopeCatalog(db, session.workspace.id),
    allowedProjectSet(db, session),
  ]);

  const blocks = (parsed.data.blocks ?? DEFAULT_WHATSAPP_BLOCKS).filter(isWhatsappBlock);
  const effectiveBlocks: WhatsappBlock[] = blocks.length ? [...new Set(blocks)] : DEFAULT_WHATSAPP_BLOCKS;

  const { projectIds, dashboardIds, portalDashboardId } = validateScopeAndPortal({
    scope: parsed.data.scope,
    projectIds: parsed.data.projectIds,
    dashboardIds: parsed.data.dashboardIds,
    blocks: effectiveBlocks,
    portalDashboardId: parsed.data.portalDashboardId ?? null,
    catalog,
    allowedProjects,
  });

  const targets = splitRecipientTargets({
    scope: parsed.data.scope,
    projectIds,
    dashboardIds,
    dashToProject: catalog.dashToProject,
  });
  if (!targets.length) throw appError("validation", "Selecione pelo menos um espaço/cliente.");
  if (targets.some((t) => t.scope === "dashboards" && !t.projectId)) {
    throw appError("validation", "Os dashboards escolhidos precisam pertencer a um espaço.");
  }

  for (const t of targets) {
    if (catalog.recipients.some((r) => r.phone === phone && sameSpace(r, t))) {
      throw appError("validation", duplicateMessage(t));
    }
  }

  // Limites: valida todos os cadastros que serão criados, acumulando o uso.
  const simulatedExisting = catalog.recipients.map((r) => limitLike(r, catalog.dashToProject));
  for (const [i, t] of targets.entries()) {
    const limitCheck = evaluateWhatsappLimit({
      tier: session.access.tier,
      totalSpaces: catalog.projects.length,
      existingRecipients: simulatedExisting,
      existingSubscriptionsCount: catalog.verifiedSubsCount,
      candidate: { scope: t.scope, projectIds: t.projectIds },
    });
    if (!limitCheck.allowed) {
      await recordRecipientEvent(db, {
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        eventType: "limit_blocked",
        source,
        phone,
        details: {
          tier: session.access.tier,
          mode: limitCheck.mode,
          used: limitCheck.used,
          max: limitCheck.max,
          scope: t.scope,
          project_id: t.projectId,
          project_ids: t.projectIds,
          requested_spaces: targets.length,
        },
      });
      throw appError("plan:whatsapp_limit", limitCheck.reason ?? "Limite de números do WhatsApp atingido no seu plano.");
    }
    simulatedExisting.push({ id: "novo-" + i, status: "pending", scope: t.scope, projectIds: t.projectIds });
  }

  const consent = await planPhoneConsent(db, session.workspace.id, phone);
  if (consent.kind === "verify") {
    if (!(await hitRateLimit("whatsapp_code_user", session.user.id)) || !(await hitRateLimit("whatsapp_code_phone", phone))) {
      throw appError("rate_limited");
    }
  }

  const requestedReports = (parsed.data.reports ?? allowedWhatsappReportKinds(session.access.tier)).filter(isReportKind);
  const reports = filterReportsForTier(requestedReports.length ? requestedReports : allowedWhatsappReportKinds(session.access.tier), session.access.tier);

  const createdRows: RecipientRow[] = [];
  let simulated = false;
  let codeSent = false;

  for (const [i, t] of targets.entries()) {
    const portal = portalForTarget(t, effectiveBlocks, portalDashboardId, catalog.dashToProject);
    let portalShareLinkId: string | null = null;
    let portalTokenEnc: string | null = null;
    if (portal.portalDashboardId) {
      const createdLink = await createDedicatedPortalLink(db, {
        workspaceId: session.workspace.id,
        dashboardId: portal.portalDashboardId,
        recipientName: parsed.data.name,
        actorId: session.user.id,
        hideSpend: !portal.blocks.includes("investimento"),
      });
      portalShareLinkId = createdLink.shareLinkId;
      portalTokenEnc = createdLink.tokenEnc;
    }

    const now = new Date().toISOString();
    const { data: inserted, error } = await db
      .from("whatsapp_recipients")
      .insert({
        workspace_id: session.workspace.id,
        created_by: session.user.id,
        updated_by: session.user.id,
        kind: parsed.data.kind,
        name: parsed.data.name,
        phone,
        notes: parsed.data.notes ?? null,
        scope: t.scope,
        project_id: t.projectId,
        project_ids: t.projectIds,
        dashboard_ids: t.dashboardIds,
        reports,
        blocks: portal.blocks,
        portal_dashboard_id: portal.portalDashboardId,
        portal_share_link_id: portalShareLinkId,
        portal_token_enc: portalTokenEnc,
        verification_method: "code",
        consent_declared_by: session.user.id,
        consent_declared_at: now,
        ...consent.fields,
      })
      .select("*")
      .single();

    if (error || !inserted) {
      if (portalShareLinkId) await revokeDedicatedPortalLink(db, session.workspace.id, portalShareLinkId);
      if (error?.code === "23505") throw appError("validation", duplicateMessage(t));
      // mantém os cadastros já criados nesta chamada; informa o erro
      throw error ? fromPostgrest(error) : appError("unknown");
    }
    createdRows.push(inserted);

    await recordRecipientEvent(db, {
      workspaceId: session.workspace.id,
      recipientId: inserted.id,
      actorId: session.user.id,
      eventType: "created",
      source,
      phone,
      details: {
        kind: inserted.kind,
        name: inserted.name,
        scope: inserted.scope,
        project_id: inserted.project_id,
        project_ids: inserted.project_ids,
        dashboard_ids: inserted.dashboard_ids,
        reports: inserted.reports,
        blocks: inserted.blocks,
        has_portal: Boolean(portalShareLinkId),
        status: inserted.status,
        split_index: i,
        split_total: targets.length,
      },
    });

    if (portalShareLinkId) {
      await recordRecipientEvent(db, {
        workspaceId: session.workspace.id,
        recipientId: inserted.id,
        actorId: session.user.id,
        eventType: "portal_link_created",
        source,
        phone,
        details: { share_link_id: portalShareLinkId, dashboard_id: portal.portalDashboardId },
      });
    }

    if (consent.kind === "reuse") {
      await recordRecipientEvent(db, {
        workspaceId: session.workspace.id,
        recipientId: inserted.id,
        actorId: session.user.id,
        eventType: "opt_in",
        source,
        phone,
        details: { reused_from_recipient_id: consent.fromId, reason: "telefone_ja_confirmado_na_organizacao" },
      });
    } else if (consent.kind === "blocked") {
      await recordRecipientEvent(db, {
        workspaceId: session.workspace.id,
        recipientId: inserted.id,
        actorId: session.user.id,
        eventType: "opt_out",
        source,
        phone,
        details: { reason: "telefone_respondeu_PARAR_na_organizacao", blocked_by_recipient_id: consent.blockedById, awaiting: "VOLTAR" },
      });
    }

    await logActivity({
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      event: "whatsapp.recipient_created",
      entityType: "whatsapp_recipient",
      entityId: inserted.id,
      metadata: { scope: inserted.scope, kind: inserted.kind, status: inserted.status, project_id: inserted.project_id },
    });
  }

  // Código: um único envio por telefone, mesmo quando vários espaços foram criados.
  if (consent.kind === "verify" && createdRows.length) {
    const sendRes = await dispatchVerificationCode(db, createdRows[0], session.user.id, source);
    simulated = sendRes.status === "simulado";
    codeSent = sendRes.status !== "failed";
    const expiresAt = new Date(Date.now() + WHATSAPP_INVITE_TTL_MS).toISOString();
    for (const row of createdRows.slice(1)) {
      await db
        .from("whatsapp_recipients")
        .update({ invite_sent_at: new Date().toISOString(), invite_expires_at: expiresAt })
        .eq("id", row.id);
    }
  } else if (consent.kind === "reuse") {
    for (const row of createdRows) {
      if (row.reports.includes("boas-vindas") && !row.welcome_sent_at) {
        await sendRecipientReport(new ReportContext(db), row, "boas-vindas", "welcome", session.user.id, source).catch((e) =>
          console.error("[vyz] whatsapp recipient boas-vindas", e),
        );
      }
    }
  }

  const ids = createdRows.map((r) => r.id);
  const { data: refreshed } = await db.from("whatsapp_recipients").select("*").in("id", ids);
  const byId = new Map((refreshed ?? []).map((r) => [r.id, r]));
  const views = createdRows.map((r) => toRecipientView(byId.get(r.id) ?? r));
  return { recipient: views[0], recipients: views, created: views.length, simulated, codeSent };
}

/** Atualiza destinatário (escopo, blocos, relatórios, pausa, portal link ou telefone). */
export async function updateWorkspaceRecipient(
  db: DB,
  session: WorkspaceSession,
  recipientId: string,
  rawInput: UpdateRecipientInput,
  source: RecipientEventSource,
): Promise<RecipientView> {
  assertManagePermission(session);
  const parsed = UpdateRecipientSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw appError("validation", parsed.error.issues[0]?.message ?? "Dados inválidos.");
  }

  const current = await getWorkspaceRecipient(db, session, recipientId);
  const [catalog, allowedProjects] = await Promise.all([
    loadWorkspaceScopeCatalog(db, session.workspace.id),
    allowedProjectSet(db, session),
  ]);

  let nextPhone = current.phone;
  let phoneChanged = false;
  if (parsed.data.phone !== undefined) {
    const normalized = normalizePhone(parsed.data.phone);
    if (!normalized) throw appError("validation", "Informe um WhatsApp válido com DDD.");
    if (normalized !== current.phone) {
      nextPhone = normalized;
      phoneChanged = true;
    }
  }

  const nextScope: WhatsappScope = parsed.data.scope ?? (isWhatsappScope(current.scope) ? current.scope : "projects");
  const nextBlocksRaw = parsed.data.blocks !== undefined ? parsed.data.blocks.filter(isWhatsappBlock) : current.blocks.filter(isWhatsappBlock);
  const nextBlocks: WhatsappBlock[] = nextBlocksRaw.length ? [...new Set(nextBlocksRaw)] : DEFAULT_WHATSAPP_BLOCKS;

  const { projectIds, dashboardIds, portalDashboardId } = validateScopeAndPortal({
    scope: nextScope,
    projectIds: parsed.data.projectIds ?? current.project_ids ?? [],
    dashboardIds: parsed.data.dashboardIds ?? current.dashboard_ids ?? [],
    blocks: nextBlocks,
    portalDashboardId: parsed.data.portalDashboardId !== undefined ? parsed.data.portalDashboardId : current.portal_dashboard_id,
    catalog,
    allowedProjects,
  });

  // Um cadastro por espaço: o cadastro editado fica com um dos espaços escolhidos;
  // os demais espaços marcados viram cadastros novos (um por espaço).
  const targets = splitRecipientTargets({
    scope: nextScope,
    projectIds,
    dashboardIds,
    dashToProject: catalog.dashToProject,
  });
  if (!targets.length) throw appError("validation", "Selecione pelo menos um espaço/cliente.");
  if (targets.some((t) => t.scope === "dashboards" && !t.projectId)) {
    throw appError("validation", "Os dashboards escolhidos precisam pertencer a um espaço.");
  }
  const currentProject = recipientProjectId(current);
  const keepIndex = Math.max(
    0,
    targets.findIndex((t) =>
      t.scope === "organization" ? current.scope === "organization" : t.scope === nextScope && t.projectId === currentProject,
    ),
  );
  const keepTarget = targets[keepIndex];
  const extraTargets = targets.filter((_, i) => i !== keepIndex);

  const others = catalog.recipients.filter((r) => r.id !== current.id);
  if (others.some((r) => r.phone === nextPhone && sameSpace(r, keepTarget))) {
    throw appError("validation", duplicateMessage(keepTarget));
  }
  for (const t of extraTargets) {
    if (catalog.recipients.some((r) => r.phone === nextPhone && sameSpace(r, t))) {
      throw appError("validation", duplicateMessage(t));
    }
  }

  // Se o escopo ou projetos mudaram, revalidar limite por espaço
  const limitCheck = evaluateWhatsappLimit({
    tier: session.access.tier,
    totalSpaces: catalog.projects.length,
    existingRecipients: catalog.recipients.map((r) => ({
      id: r.id,
      status: r.status,
      scope: r.scope,
      projectIds: resolveEffectiveProjectIds(
        isWhatsappScope(r.scope) ? r.scope : "projects",
        r.project_ids ?? [],
        r.dashboard_ids ?? [],
        catalog.dashToProject,
      ),
    })),
    existingSubscriptionsCount: catalog.verifiedSubsCount,
    candidate: {
      excludeId: current.id,
      scope: keepTarget.scope,
      projectIds: keepTarget.projectIds,
    },
  });

  if (!limitCheck.allowed) {
    await recordRecipientEvent(db, {
      workspaceId: session.workspace.id,
      recipientId: current.id,
      actorId: session.user.id,
      eventType: "limit_blocked",
      source,
      phone: nextPhone,
      details: { scope: nextScope, project_ids: projectIds, reason: limitCheck.reason },
    });
    throw appError("plan:whatsapp_limit", limitCheck.reason ?? "Limite de números do WhatsApp atingido no seu plano.");
  }

  const nextReports =
    parsed.data.reports !== undefined
      ? filterReportsForTier(parsed.data.reports.filter(isReportKind), session.access.tier)
      : filterReportsForTier(current.reports.filter(isReportKind), session.access.tier);

  // Gerencia portal share_link se bloco portal foi ligado/desligado ou dashboard mudou
  let portalShareLinkId = current.portal_share_link_id;
  let portalTokenEnc = current.portal_token_enc;
  const needsPortal = nextBlocks.includes("portal") && Boolean(portalDashboardId);
  const portalChanged =
    needsPortal !== Boolean(current.portal_share_link_id) ||
    (needsPortal && portalDashboardId !== current.portal_dashboard_id);

  if (portalChanged) {
    if (current.portal_share_link_id) {
      await revokeDedicatedPortalLink(db, session.workspace.id, current.portal_share_link_id);
      await recordRecipientEvent(db, {
        workspaceId: session.workspace.id,
        recipientId: current.id,
        actorId: session.user.id,
        eventType: "portal_link_revoked",
        source,
        phone: nextPhone,
        details: { share_link_id: current.portal_share_link_id },
      });
      portalShareLinkId = null;
      portalTokenEnc = null;
    }
    if (needsPortal && portalDashboardId) {
      const createdLink = await createDedicatedPortalLink(db, {
        workspaceId: session.workspace.id,
        dashboardId: portalDashboardId,
        recipientName: parsed.data.name ?? current.name,
        actorId: session.user.id,
        hideSpend: !nextBlocks.includes("investimento"),
      });
      portalShareLinkId = createdLink.shareLinkId;
      portalTokenEnc = createdLink.tokenEnc;
      await recordRecipientEvent(db, {
        workspaceId: session.workspace.id,
        recipientId: current.id,
        actorId: session.user.id,
        eventType: "portal_link_created",
        source,
        phone: nextPhone,
        details: { share_link_id: portalShareLinkId, dashboard_id: portalDashboardId },
      });
    }
  }

  const now = new Date().toISOString();
  const pauseChanged = parsed.data.paused !== undefined && parsed.data.paused !== current.paused;

  // Telefone alterado: aplica o consentimento do novo telefone na organização.
  let phoneConsent: ConsentPlan | null = null;
  if (phoneChanged) {
    phoneConsent = await planPhoneConsent(db, session.workspace.id, nextPhone, current.id);
    if (phoneConsent.kind === "verify") {
      if (!(await hitRateLimit("whatsapp_code_user", session.user.id)) || !(await hitRateLimit("whatsapp_code_phone", nextPhone))) {
        throw appError("rate_limited");
      }
    }
  }
  const keepPortal = portalForTarget(keepTarget, nextBlocks, portalDashboardId, catalog.dashToProject);
  if (keepPortal.portalDashboardId !== portalDashboardId && portalShareLinkId) {
    await revokeDedicatedPortalLink(db, session.workspace.id, portalShareLinkId);
    portalShareLinkId = null;
    portalTokenEnc = null;
  }

  const { data: updated, error } = await db
    .from("whatsapp_recipients")
    .update({
      updated_by: session.user.id,
      kind: parsed.data.kind ?? current.kind,
      name: parsed.data.name ?? current.name,
      phone: nextPhone,
      notes: parsed.data.notes !== undefined ? parsed.data.notes : current.notes,
      scope: keepTarget.scope,
      project_id: keepTarget.projectId,
      project_ids: keepTarget.projectIds,
      dashboard_ids: keepTarget.dashboardIds,
      reports: nextReports,
      blocks: keepPortal.blocks,
      portal_dashboard_id: keepPortal.portalDashboardId,
      portal_share_link_id: portalShareLinkId,
      portal_token_enc: portalTokenEnc,
      ...(pauseChanged
        ? {
            paused: parsed.data.paused,
            paused_at: parsed.data.paused ? now : null,
            paused_by: parsed.data.paused ? session.user.id : null,
          }
        : {}),
      ...(phoneChanged && phoneConsent
        ? {
            ...phoneConsent.fields,
            welcome_sent_at: null,
          }
        : {}),
    })
    .eq("id", current.id)
    .select("*")
    .single();

  if (error?.code === "23505") throw appError("validation", duplicateMessage(keepTarget));
  if (error || !updated) throw error ? fromPostgrest(error) : appError("unknown");

  if (pauseChanged) {
    await recordRecipientEvent(db, {
      workspaceId: session.workspace.id,
      recipientId: updated.id,
      actorId: session.user.id,
      eventType: updated.paused ? "paused" : "unpaused",
      source,
      phone: updated.phone,
    });
  }

  await recordRecipientEvent(db, {
    workspaceId: session.workspace.id,
    recipientId: updated.id,
    actorId: session.user.id,
    eventType: "updated",
    source,
    phone: updated.phone,
    details: {
      phone_changed: phoneChanged,
      scope: updated.scope,
      project_id: updated.project_id,
      reports: updated.reports,
      blocks: updated.blocks,
      paused: updated.paused,
    },
  });

  if (phoneChanged && phoneConsent) {
    if (phoneConsent.kind === "verify") {
      await dispatchVerificationCode(db, updated, session.user.id, source);
    } else if (phoneConsent.kind === "reuse") {
      await recordRecipientEvent(db, {
        workspaceId: session.workspace.id,
        recipientId: updated.id,
        actorId: session.user.id,
        eventType: "opt_in",
        source,
        phone: updated.phone,
        details: { reused_from_recipient_id: phoneConsent.fromId, reason: "telefone_ja_confirmado_na_organizacao", phone_changed: true },
      });
    } else {
      await recordRecipientEvent(db, {
        workspaceId: session.workspace.id,
        recipientId: updated.id,
        actorId: session.user.id,
        eventType: "opt_out",
        source,
        phone: updated.phone,
        details: { reason: "telefone_respondeu_PARAR_na_organizacao", blocked_by_recipient_id: phoneConsent.blockedById, awaiting: "VOLTAR" },
      });
    }
  }

  // Espaços adicionais marcados na edição viram cadastros novos (um por espaço).
  for (const t of extraTargets) {
    const portal = portalForTarget(t, nextBlocks, portalDashboardId, catalog.dashToProject);
    await createWorkspaceRecipient(
      db,
      session,
      {
        kind: (parsed.data.kind ?? current.kind) === "member" ? "member" : "client",
        name: parsed.data.name ?? current.name,
        phone: nextPhone,
        notes: parsed.data.notes !== undefined ? parsed.data.notes : current.notes,
        scope: t.scope,
        projectIds: t.projectIds,
        dashboardIds: t.dashboardIds,
        reports: nextReports,
        blocks: portal.blocks,
        portalDashboardId: portal.portalDashboardId,
        consentDeclared: true,
      },
      source,
    );
  }

  const { data: finalRow } = await db.from("whatsapp_recipients").select("*").eq("id", updated.id).single();
  return toRecipientView(finalRow ?? updated);
}

/** Remove destinatário, revoga portal link dedicado e registra evento imutável. */
export async function deleteWorkspaceRecipient(
  db: DB,
  session: WorkspaceSession,
  recipientId: string,
  source: RecipientEventSource,
): Promise<void> {
  if (!hasRole(session.role, "member")) {
    throw appError("forbidden", "Apenas membros ou administradores podem remover destinatários.");
  }
  const current = await getWorkspaceRecipient(db, session, recipientId);

  if (current.portal_share_link_id) {
    await revokeDedicatedPortalLink(db, session.workspace.id, current.portal_share_link_id);
    await recordRecipientEvent(db, {
      workspaceId: session.workspace.id,
      recipientId: current.id,
      actorId: session.user.id,
      eventType: "portal_link_revoked",
      source,
      phone: current.phone,
      details: { share_link_id: current.portal_share_link_id, reason: "recipient_deleted" },
    });
  }

  await recordRecipientEvent(db, {
    workspaceId: session.workspace.id,
    recipientId: current.id,
    actorId: session.user.id,
    eventType: "deleted",
    source,
    phone: current.phone,
    details: { name: current.name, scope: current.scope },
  });

  const { error } = await db.from("whatsapp_recipients").delete().eq("id", current.id).eq("workspace_id", session.workspace.id);
  if (error) throw fromPostgrest(error);

  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "whatsapp.recipient_removed",
    entityType: "whatsapp_recipient",
    entityId: current.id,
  });
}

/** Reenvia código de 6 dígitos para destinatário pendente/expirado. */
export async function resendWorkspaceRecipientCode(
  db: DB,
  session: WorkspaceSession,
  recipientId: string,
  source: RecipientEventSource,
): Promise<{ status: string; simulated: boolean }> {
  assertManagePermission(session);
  const current = await getWorkspaceRecipient(db, session, recipientId);
  if (current.opted_out_at) {
    throw appError("validation", "Este número respondeu PARAR. Ele só volta a receber quando responder VOLTAR no WhatsApp.");
  }
  if (!(await hitRateLimit("whatsapp_code_user", session.user.id)) || !(await hitRateLimit("whatsapp_code_phone", current.phone))) {
    throw appError("rate_limited");
  }
  if (current.status === "expired" || current.status === "declined") {
    await db.from("whatsapp_recipients").update({ status: "pending" }).eq("id", current.id);
  }
  const r = await dispatchVerificationCode(db, current, session.user.id, source);
  if (r.status === "failed") throw appError("whatsapp:send", r.error ?? "Não foi possível reenviar o código.");
  return { status: r.status, simulated: r.status === "simulado" };
}

type CodeRow = Tables<"whatsapp_verification_codes">;

function codeUsable(row: CodeRow | undefined, phone: string): row is CodeRow {
  return !!row && row.phone === phone && Date.parse(row.expires_at) >= Date.now() && row.attempts < MAX_ATTEMPTS;
}

function codeMatches(row: CodeRow, recipientId: string, code: string): boolean {
  const expected = Buffer.from(hashRecipientCode(recipientId, code));
  const actual = Buffer.from(row.code_hash);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Último código não consumido de cada destinatário. */
async function latestCodesByRecipient(db: DB, recipientIds: string[]): Promise<Map<string, CodeRow>> {
  const out = new Map<string, CodeRow>();
  if (!recipientIds.length) return out;
  const { data } = await db
    .from("whatsapp_verification_codes")
    .select("*")
    .in("recipient_id", recipientIds)
    .is("consumed_at", null)
    .order("created_at", { ascending: false });
  for (const row of data ?? []) {
    if (row.recipient_id && !out.has(row.recipient_id)) out.set(row.recipient_id, row);
  }
  return out;
}

/**
 * Ativa um destinatário após confirmação do código e, como o consentimento vale
 * para o telefone na organização, ativa também os outros cadastros pendentes do
 * mesmo telefone na mesma organização (um por espaço), registrando o reaproveitamento.
 */
async function activateRecipientWithSiblings(
  db: DB,
  recipient: RecipientRow,
  optInSource: "painel" | "whatsapp",
  actorId: string | null,
  eventSource: RecipientEventSource,
): Promise<RecipientRow> {
  const now = new Date().toISOString();
  const { data: activated, error } = await db
    .from("whatsapp_recipients")
    .update({
      status: "active",
      verified_at: now,
      opted_in_at: now,
      opt_in_source: optInSource,
      opted_out_at: null,
      opt_out_reason: null,
    })
    .eq("id", recipient.id)
    .select("*")
    .single();
  if (error || !activated) throw error ? fromPostgrest(error) : appError("unknown");

  await recordRecipientEvent(db, {
    workspaceId: activated.workspace_id,
    recipientId: activated.id,
    actorId,
    eventType: "verified",
    source: eventSource,
    phone: activated.phone,
    details: { method: optInSource, project_id: activated.project_id },
  });
  await recordRecipientEvent(db, {
    workspaceId: activated.workspace_id,
    recipientId: activated.id,
    actorId,
    eventType: "opt_in",
    source: eventSource,
    phone: activated.phone,
    details: { opt_in_source: optInSource },
  });

  const ctx = new ReportContext(db);
  if (activated.reports.includes("boas-vindas") && !activated.welcome_sent_at) {
    await sendRecipientReport(ctx, activated, "boas-vindas", "welcome", actorId, eventSource).catch((e) =>
      console.error("[vyz] whatsapp recipient boas-vindas", e),
    );
  }

  const { data: siblings } = await db
    .from("whatsapp_recipients")
    .select("*")
    .eq("workspace_id", activated.workspace_id)
    .eq("phone", activated.phone)
    .eq("status", "pending")
    .is("opted_out_at", null)
    .neq("id", activated.id);

  for (const sib of siblings ?? []) {
    const { data: sibActivated } = await db
      .from("whatsapp_recipients")
      .update({
        status: "active",
        verified_at: now,
        opted_in_at: now,
        opt_in_source: optInSource,
      })
      .eq("id", sib.id)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (!sibActivated) continue;
    await db
      .from("whatsapp_verification_codes")
      .update({ consumed_at: now })
      .eq("recipient_id", sib.id)
      .is("consumed_at", null);
    await recordRecipientEvent(db, {
      workspaceId: sibActivated.workspace_id,
      recipientId: sibActivated.id,
      actorId,
      eventType: "verified",
      source: eventSource,
      phone: sibActivated.phone,
      details: { method: optInSource, reused_from_recipient_id: activated.id, project_id: sibActivated.project_id },
    });
    await recordRecipientEvent(db, {
      workspaceId: sibActivated.workspace_id,
      recipientId: sibActivated.id,
      actorId,
      eventType: "opt_in",
      source: eventSource,
      phone: sibActivated.phone,
      details: { opt_in_source: optInSource, reused_from_recipient_id: activated.id, reason: "consentimento_do_telefone_na_organizacao" },
    });
    if (sibActivated.reports.includes("boas-vindas") && !sibActivated.welcome_sent_at) {
      await sendRecipientReport(ctx, sibActivated, "boas-vindas", "welcome", actorId, eventSource).catch((e) =>
        console.error("[vyz] whatsapp recipient boas-vindas", e),
      );
    }
  }

  return activated;
}

/** Confirma código de 6 dígitos pelo painel/API (opcional além da confirmação via resposta no WhatsApp). */
export async function confirmWorkspaceRecipientCode(
  db: DB,
  session: WorkspaceSession,
  recipientId: string,
  rawCode: string,
  source: RecipientEventSource,
): Promise<RecipientView> {
  assertManagePermission(session);
  if (!(await hitRateLimit("whatsapp_verify_user", session.user.id))) throw appError("rate_limited");
  const code = (rawCode ?? "").replace(/\D/g, "");
  if (code.length !== 6) throw appError("validation", "O código tem 6 dígitos.");

  const current = await getWorkspaceRecipient(db, session, recipientId);
  if (current.opted_out_at) {
    throw appError("validation", "Este número respondeu PARAR. Ele só volta a receber quando responder VOLTAR no WhatsApp.");
  }
  if (current.status === "active" && current.verified_at) return toRecipientView(current);

  // O código pode ter sido enviado por outro cadastro do mesmo telefone na mesma organização.
  const { data: samePhone } = await db
    .from("whatsapp_recipients")
    .select("*")
    .eq("workspace_id", current.workspace_id)
    .eq("phone", current.phone);
  const candidates = [current, ...(samePhone ?? []).filter((r) => r.id !== current.id)];
  const codes = await latestCodesByRecipient(db, candidates.map((r) => r.id));

  const own = codes.get(current.id);
  let matchedOwner: RecipientRow | null = null;
  for (const c of candidates) {
    const row = codes.get(c.id);
    if (codeUsable(row, current.phone) && codeMatches(row, c.id, code)) {
      matchedOwner = c;
      break;
    }
  }

  if (!matchedOwner) {
    if (!codeUsable(own, current.phone)) throw appError("validation", "Código expirado. Reenvie um novo código.");
    const { data: outcome, error } = await db.rpc("whatsapp_recipient_code_consume", {
      p_code_id: own.id,
      p_matched: false,
      p_max_attempts: MAX_ATTEMPTS,
    });
    if (error) throw fromPostgrest(error);
    if (outcome === -1) throw appError("validation", "Código expirado. Reenvie um novo código.");
    await recordRecipientEvent(db, {
      workspaceId: current.workspace_id,
      recipientId: current.id,
      actorId: session.user.id,
      eventType: "code_failed",
      source,
      phone: current.phone,
      details: { reason: "codigo_incorreto", attempts: outcome },
    });
    throw appError("validation", (outcome ?? 0) >= MAX_ATTEMPTS ? "Muitas tentativas. Peça um novo código." : "Código incorreto.");
  }

  const matchedRow = codes.get(matchedOwner.id)!;
  const { data: outcome, error } = await db.rpc("whatsapp_recipient_code_consume", {
    p_code_id: matchedRow.id,
    p_matched: true,
    p_max_attempts: MAX_ATTEMPTS,
  });
  if (error) throw fromPostgrest(error);
  if (outcome === -1) throw appError("validation", "Código expirado. Reenvie um novo código.");

  const activated = await activateRecipientWithSiblings(db, current, "painel", session.user.id, source);
  return toRecipientView(activated);
}

/**
 * Chamado pelo webhook quando um número pendente responde o código de 6 dígitos no WhatsApp.
 * O mesmo telefone pode ter vários cadastros pendentes (um por espaço). O código é
 * comparado com o último código de cada pendente SEM contar tentativa; só o código
 * correspondente é consumido. O cadastro dono do código é ativado e, na mesma
 * organização, os demais pendentes do telefone também (consentimento por organização).
 * Pendentes de outras organizações só são ativados se o código deles também conferir.
 * Se nenhum conferir, conta uma tentativa em cada código pendente.
 */
export async function verifyRecipientCodeFromWebhook(db: DB, phone: string, code: string): Promise<RecipientRow[]> {
  const { data: pending } = await db
    .from("whatsapp_recipients")
    .select("*")
    .eq("phone", phone)
    .eq("status", "pending")
    .is("opted_out_at", null);
  const rows = pending ?? [];
  if (!rows.length) return [];

  const codes = await latestCodesByRecipient(db, rows.map((r) => r.id));
  const matched = rows.filter((r) => {
    const row = codes.get(r.id);
    return codeUsable(row, phone) && codeMatches(row, r.id, code);
  });

  if (!matched.length) {
    for (const r of rows) {
      const row = codes.get(r.id);
      if (!codeUsable(row, phone)) continue;
      const { data: outcome } = await db.rpc("whatsapp_recipient_code_consume", {
        p_code_id: row.id,
        p_matched: false,
        p_max_attempts: MAX_ATTEMPTS,
      });
      await recordRecipientEvent(db, {
        workspaceId: r.workspace_id,
        recipientId: r.id,
        eventType: "code_failed",
        source: "webhook",
        phone,
        details: { reason: "codigo_incorreto", attempts: outcome ?? null },
      });
    }
    return [];
  }

  const activated: RecipientRow[] = [];
  const doneWorkspaces = new Set<string>();
  for (const r of matched) {
    if (doneWorkspaces.has(r.workspace_id)) continue;
    const row = codes.get(r.id)!;
    const { data: outcome, error } = await db.rpc("whatsapp_recipient_code_consume", {
      p_code_id: row.id,
      p_matched: true,
      p_max_attempts: MAX_ATTEMPTS,
    });
    if (error || outcome === -1) continue;
    doneWorkspaces.add(r.workspace_id);
    activated.push(await activateRecipientWithSiblings(db, r, "whatsapp", null, "webhook"));
  }
  return activated;
}

/** Resolve o nome legível do escopo do destinatário (nome do espaço/cliente, dashboard ou organização). */
async function resolveScopeLabel(ctx: ReportContext, recipient: RecipientRow): Promise<string> {
  if (recipient.scope === "projects" && recipient.project_ids.length) {
    const { data } = await ctx.db.from("projects").select("name").in("id", recipient.project_ids);
    const names = (data ?? []).map((p) => p.name).filter(Boolean);
    if (names.length === 1) return names[0];
    if (names.length > 1) return `${names[0]} +${names.length - 1}`;
  }
  if (recipient.scope === "dashboards" && recipient.dashboard_ids.length) {
    const { data } = await ctx.db.from("dashboards").select("name").in("id", recipient.dashboard_ids);
    const names = (data ?? []).map((d) => d.name).filter(Boolean);
    if (names.length === 1) return names[0];
    if (names.length > 1) return `${names[0]} +${names.length - 1}`;
  }
  return ctx.workspaceName(recipient.workspace_id);
}

async function resolvePortalUrl(recipient: RecipientRow): Promise<string | null> {
  if (!recipient.blocks.includes("portal") || !recipient.portal_token_enc) return null;
  const token = decryptPortalToken(recipient.portal_token_enc);
  if (!token) return null;
  return `${await appOrigin()}/r/${token}`;
}

async function loadRecipientAccounts(db: DB, recipient: RecipientRow): Promise<Record<string, number>> {
  let q = db.from("ad_accounts").select("platform_id").eq("workspace_id", recipient.workspace_id).eq("is_enabled", true);
  if (recipient.scope === "projects" && recipient.project_ids.length) {
    q = q.in("project_id", recipient.project_ids);
  } else if (recipient.scope === "dashboards" && recipient.project_ids.length) {
    q = q.in("project_id", recipient.project_ids);
  }
  const { data } = await q;
  const out: Record<string, number> = {};
  for (const a of data ?? []) out[a.platform_id] = (out[a.platform_id] ?? 0) + 1;
  return out;
}

async function loadRecipientInsights(db: DB, recipient: RecipientRow) {
  const projectIds = recipient.scope === "projects" ? recipient.project_ids : null;
  const dashboardIds = recipient.scope === "dashboards" ? recipient.dashboard_ids : null;
  return loadWorkspaceInsights(db, recipient.workspace_id, "7d", 10, projectIds, dashboardIds).catch(() => null);
}

/** Envia um relatório (boas-vindas, diário, semanal ou teste) para um destinatário. */
export async function sendRecipientReport(
  ctx: ReportContext,
  recipient: RecipientRow,
  kind: "boas-vindas" | "diario" | "semanal" | "teste",
  triggeredBy: MessageTriggeredBy,
  actorId: string | null = null,
  source: RecipientEventSource = triggeredBy.startsWith("cron") ? "cron" : "api",
): Promise<SendResult | null> {
  const [loaded, scopeLabel, portalUrl] = await Promise.all([
    loadRecipientInsights(ctx.db, recipient),
    resolveScopeLabel(ctx, recipient),
    resolvePortalUrl(recipient),
  ]);

  const blocks = recipient.blocks.filter(isWhatsappBlock);
  const input = {
    recipientName: recipient.name,
    scopeLabel,
    blocks: blocks.length ? blocks : DEFAULT_WHATSAPP_BLOCKS,
    insights: loaded?.insights ?? [],
    pulse: loaded?.pulse ?? [],
    portalUrl,
  };

  let template: TemplateId;
  let params: string[] | null;

  if (kind === "diario" || kind === "teste") {
    template = "diario";
    params = recipientDailyParams(input);
    if (!params && kind === "teste") {
      template = "boas-vindas";
      params = recipientWelcomeParams(input, await loadRecipientAccounts(ctx.db, recipient));
    }
  } else if (kind === "semanal") {
    template = "semanal";
    params = recipientWeeklyParams(input);
  } else {
    template = "boas-vindas";
    params = recipientWelcomeParams(input, await loadRecipientAccounts(ctx.db, recipient));
  }

  if (!params) {
    await recordRecipientEvent(ctx.db, {
      workspaceId: recipient.workspace_id,
      recipientId: recipient.id,
      actorId,
      eventType: "report_skipped",
      source,
      phone: recipient.phone,
      details: { kind, reason: "no_data" },
    });
    return null;
  }

  const r = await sendTemplate(recipient.phone, template, params);
  await recordRecipientMessage(ctx.db, {
    workspaceId: recipient.workspace_id,
    recipientId: recipient.id,
    phone: recipient.phone,
    direction: "out",
    kind,
    result: r,
    scope: recipient.scope,
    projectIds: recipient.project_ids,
    dashboardIds: recipient.dashboard_ids,
    blocks: input.blocks,
    templateParams: params,
    triggeredBy,
    actorId,
  });

  const now = new Date().toISOString();
  await ctx.db
    .from("whatsapp_recipients")
    .update({
      last_sent_at: now,
      last_sent_kind: kind,
      last_sent_status: mapDeliveryStatus(r.status),
      last_error: r.error,
      ...(kind === "boas-vindas" && r.status !== "failed" ? { welcome_sent_at: now } : {}),
    })
    .eq("id", recipient.id);

  await recordRecipientEvent(ctx.db, {
    workspaceId: recipient.workspace_id,
    recipientId: recipient.id,
    actorId,
    eventType: r.status === "failed" ? "report_failed" : "report_sent",
    source,
    phone: recipient.phone,
    details: {
      kind,
      template: r.template,
      status: mapDeliveryStatus(r.status),
      provider_message_id: r.providerMessageId,
      error: r.error,
      error_code: r.errorCode != null ? String(r.errorCode) : null,
    },
  });

  return r;
}

/** Envia alertas novos para um destinatário, respeitando o limite de 2 por dia e sem repetir chave em 24h. */
export async function sendRecipientAlerts(ctx: ReportContext, recipient: RecipientRow, now = Date.now()): Promise<number> {
  const loaded = await loadRecipientInsights(ctx.db, recipient);
  const candidates: Insight[] = loaded?.insights ?? [];
  if (!candidates.length) return 0;

  const since = new Date(now - 86_400_000).toISOString();
  const { data: sent } = await ctx.db
    .from("whatsapp_messages")
    .select("ref_key, created_at")
    .eq("recipient_id", recipient.id)
    .eq("kind", "alertas")
    .neq("status", "failed")
    .gte("created_at", since);

  const picked = pickAlerts(
    candidates,
    (sent ?? []).map((s) => ({ refKey: s.ref_key, createdAt: s.created_at })),
    now,
  );
  if (!picked.length) return 0;

  const [scopeLabel, portalUrl] = await Promise.all([resolveScopeLabel(ctx, recipient), resolvePortalUrl(recipient)]);
  const blocks = recipient.blocks.filter(isWhatsappBlock);

  let sentCount = 0;
  for (const i of picked) {
    const params = recipientAlertParams(scopeLabel, i, blocks, portalUrl);
    const r = await sendTemplate(recipient.phone, "alertas", params);
    await recordRecipientMessage(ctx.db, {
      workspaceId: recipient.workspace_id,
      recipientId: recipient.id,
      phone: recipient.phone,
      direction: "out",
      kind: "alertas",
      result: r,
      refKey: alertKey(i),
      scope: recipient.scope,
      projectIds: recipient.project_ids,
      dashboardIds: recipient.dashboard_ids,
      blocks,
      templateParams: params,
      triggeredBy: "cron_alerts",
    });

    const sentAt = new Date().toISOString();
    await ctx.db
      .from("whatsapp_recipients")
      .update({
        last_sent_at: sentAt,
        last_sent_kind: "alertas",
        last_sent_status: mapDeliveryStatus(r.status),
        last_error: r.error,
      })
      .eq("id", recipient.id);

    await recordRecipientEvent(ctx.db, {
      workspaceId: recipient.workspace_id,
      recipientId: recipient.id,
      eventType: r.status === "failed" ? "report_failed" : "report_sent",
      source: "cron",
      phone: recipient.phone,
      details: {
        kind: "alertas",
        ref_key: alertKey(i),
        status: mapDeliveryStatus(r.status),
        provider_message_id: r.providerMessageId,
        error: r.error,
      },
    });

    if (r.status !== "failed") sentCount++;
  }
  return sentCount;
}

/** Envio manual de teste para um destinatário ativo. */
export async function sendWorkspaceRecipientTest(
  db: DB,
  session: WorkspaceSession,
  recipientId: string,
  source: RecipientEventSource,
): Promise<{ status: string }> {
  assertManagePermission(session);
  const current = await getWorkspaceRecipient(db, session, recipientId);
  if (current.status !== "active" || !current.verified_at) {
    throw appError("validation", "O destinatário precisa confirmar o código antes de receber testes.");
  }
  if (current.opted_out_at) {
    throw appError("validation", "Este destinatário respondeu PARAR. Peça para responder VOLTAR no WhatsApp.");
  }
  if (!(await hitRateLimit("whatsapp_test_user", session.user.id))) throw appError("rate_limited");

  const r = await sendRecipientReport(new ReportContext(db), current, "teste", "manual_test", session.user.id, source);
  if (r?.status === "failed") throw appError("whatsapp:send", r.error ?? "Falha no envio do teste.");
  return { status: r?.status ?? "sem dados" };
}

/** Logs detalhados (mensagens + trilha de eventos) de um destinatário. */
export async function getWorkspaceRecipientLogs(db: DB, session: WorkspaceSession, recipientId: string) {
  const current = await getWorkspaceRecipient(db, session, recipientId);
  const [{ data: messages }, { data: events }] = await Promise.all([
    db
      .from("whatsapp_messages")
      .select("id, direction, kind, template, status, delivery_status, body, error, error_code, scope, blocks, triggered_by, delivered_at, read_at, failed_at, created_at")
      .eq("recipient_id", current.id)
      .order("created_at", { ascending: false })
      .limit(40),
    db
      .from("whatsapp_recipient_events")
      .select("id, event_type, source, actor_id, details, created_at")
      .eq("recipient_id", current.id)
      .order("created_at", { ascending: false })
      .limit(60),
  ]);

  return {
    recipient: toRecipientView(current),
    messages: (messages ?? []).map((m) => ({
      id: m.id,
      direction: m.direction,
      kind: m.kind,
      template: m.template,
      status: m.status,
      deliveryStatus: m.delivery_status,
      body: m.body,
      error: m.error,
      errorCode: m.error_code,
      scope: m.scope,
      blocks: m.blocks ?? [],
      triggeredBy: m.triggered_by,
      deliveredAt: m.delivered_at,
      readAt: m.read_at,
      failedAt: m.failed_at,
      createdAt: m.created_at,
    })),
    events: (events ?? []).map((e) => ({
      id: e.id,
      eventType: e.event_type,
      source: e.source,
      actorId: e.actor_id,
      details: e.details,
      createdAt: e.created_at,
    })),
  };
}

/** Expira destinatários pendentes cujo convite passou das 48h (chamado pelo cron). */
export async function expirePendingRecipients(db: DB): Promise<number> {
  const now = new Date().toISOString();
  const { data: expiredRows } = await db
    .from("whatsapp_recipients")
    .update({ status: "expired" })
    .eq("status", "pending")
    .not("invite_expires_at", "is", null)
    .lt("invite_expires_at", now)
    .select("id, workspace_id, phone");

  for (const r of expiredRows ?? []) {
    await recordRecipientEvent(db, {
      workspaceId: r.workspace_id,
      recipientId: r.id,
      eventType: "expired",
      source: "cron",
      phone: r.phone,
      details: { reason: "invite_timeout_48h" },
    });
  }
  return expiredRows?.length ?? 0;
}

export const recipientWants = (r: RecipientRow, kind: ReportKind) =>
  r.status === "active" && !!r.verified_at && !r.opted_out_at && !r.paused && r.reports.includes(kind);
