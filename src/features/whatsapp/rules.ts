// Regras puras do WhatsApp: comandos de resposta (PARAR/VOLTAR), limite de
// alertas, wizard em 2 passos e quem pode receber cada relatório (plano).

import { ENTITLEMENTS, TIERS, type Tier } from "@/features/pricing/entitlements";
import type { Insight } from "@/features/insights/insights";
import type { ReportKind } from "@/features/whatsapp/templates";

export type ReplyCommand = "stop" | "resume" | null;

const strip = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z ]/g, " ")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");

const STOP = new Set(["PARAR", "PARE", "SAIR", "STOP", "CANCELAR", "DESCADASTRAR"]);
const RESUME = new Set(["VOLTAR", "VOLTA", "ATIVAR", "START"]);

/** "parar", "Sair!", " PARAR " → stop; "voltar" → resume; o resto → null. */
export function parseReplyCommand(text: string | null | undefined): ReplyCommand {
  const t = strip(text ?? "");
  if (!t || t.split(" ").length > 3) return null;
  const first = t.split(" ")[0];
  if (STOP.has(t) || STOP.has(first)) return "stop";
  if (RESUME.has(t) || RESUME.has(first)) return "resume";
  return null;
}

const WEEKLY_KINDS: readonly ReportKind[] = ["boas-vindas", "semanal"];
const FULL_KINDS: readonly ReportKind[] = ["boas-vindas", "diario", "semanal", "alertas"];

/** Quais tipos de relatório no WhatsApp o plano libera. Básico/Padrão: semanal + boas-vindas; Avançado/Personalizado: todos. */
export function allowedWhatsappReportKinds(tier: Tier | null | undefined): ReportKind[] {
  if (!tier) return [];
  const level = ENTITLEMENTS[tier].whatsappLevel;
  if (level === "full") return [...FULL_KINDS];
  if (level === "weekly") return [...WEEKLY_KINDS];
  return [];
}

/** Qual tier resolve o pages_plan_id do workspace_access (ou null se sem acesso). */
export function whatsappTierOf(access: { pages_plan_id: string | null; has_access: boolean | null } | null | undefined): Tier | null {
  if (!access?.has_access) return null;
  return (TIERS as string[]).includes(access.pages_plan_id ?? "") ? (access.pages_plan_id as Tier) : null;
}

/**
 * O plano do workspace (linha do workspace_access) inclui relatórios no
 * WhatsApp? Desde o Básico (semanal); Avançado e Personalizado têm diário e alertas.
 */
export function planAllowsWhatsapp(access: { pages_plan_id: string | null; has_access: boolean | null } | null | undefined): boolean {
  const tier = whatsappTierOf(access);
  return !!tier && ENTITLEMENTS[tier].whatsappReports;
}

/** O plano do workspace libera um tipo específico de relatório no WhatsApp? */
export function planAllowsWhatsappKind(access: { pages_plan_id: string | null; has_access: boolean | null } | null | undefined, kind: ReportKind): boolean {
  const tier = whatsappTierOf(access);
  return allowedWhatsappReportKinds(tier).includes(kind);
}

/** Filtra uma lista de relatórios mantendo apenas os permitidos pelo plano. */
export function filterReportsForTier(reports: readonly ReportKind[], tier: Tier | null | undefined): ReportKind[] {
  const allowed = new Set(allowedWhatsappReportKinds(tier));
  return [...new Set(reports.filter((r) => allowed.has(r)))];
}

/** Passo atual do wizard em 2 passos do WhatsApp: 1 = conectar/verificar número; 2 = frequência e áudio do VYZ. */
export function whatsappWizardStep(sub: { verified?: boolean; verified_at?: string | null } | null | undefined): 1 | 2 {
  if (!sub) return 1;
  return sub.verified || Boolean(sub.verified_at) ? 2 : 1;
}

export const ALERT_MAX_PER_DAY = 2;
const DAY = 86_400_000;

/** Análise que vira alerta: queda forte, gasto sem retorno, verba desperdiçada. */
export const isAlertWorthy = (i: Insight) => i.tone === "bad" && i.weight >= 78;

export const alertKey = (i: Pick<Insight, "dashboardId" | "id">) => `${i.dashboardId}:${i.id}`;

/**
 * Quais alertas mandar agora: no máximo ALERT_MAX_PER_DAY em 24 h (contando os
 * já enviados) e nunca a mesma chave duas vezes em 24 h.
 */
export function pickAlerts(candidates: Insight[], sent: { refKey: string | null; createdAt: string }[], now = Date.now()): Insight[] {
  const recent = sent.filter((s) => now - Date.parse(s.createdAt) < DAY);
  const seen = new Set(recent.map((s) => s.refKey).filter(Boolean));
  let room = ALERT_MAX_PER_DAY - recent.length;
  const out: Insight[] = [];
  for (const i of [...candidates].filter(isAlertWorthy).sort((a, b) => b.weight - a.weight)) {
    if (room <= 0) break;
    const key = alertKey(i);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(i);
    room--;
  }
  return out;
}

/** Variação em texto: "+12%", "-8%", "sem base". */
export function deltaText(current: number | null, previous: number | null): string {
  if (current === null || previous === null || previous === 0) return "sem base de comparação";
  const d = (current - previous) / previous;
  const pct = Math.round(d * 100);
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

/** Validade padrão do convite/código de confirmação para destinatários clientes (48 h). */
export const WHATSAPP_INVITE_TTL_MS = 48 * 60 * 60 * 1000;

/**
 * Extrai código de verificação de 6 dígitos de uma resposta no WhatsApp
 * (ex.: "482913", "482 913", "482-913", "código: 482913").
 * Ignora mensagens longas demais para evitar falsos positivos.
 */
export function parseSixDigitCode(text: string | null | undefined): string | null {
  const raw = (text ?? "").trim();
  if (!raw || raw.length > 60) return null;
  const compact = raw.replace(/[\s-]/g, "");
  const exact = /^(\d{6})$/.exec(compact);
  if (exact) return exact[1];
  const embedded = /(?:^|\D)(\d{6})(?:\D|$)/.exec(raw);
  return embedded ? embedded[1] : null;
}

export type WhatsappNumberLimitRule = {
  mode: "account" | "per_space";
  limit: number;
  label: string;
};

/** Regra de limite de números do WhatsApp para o plano. */
export function whatsappLimitsForTier(tier: Tier | null | undefined): WhatsappNumberLimitRule | null {
  if (!tier) return null;
  const e = ENTITLEMENTS[tier];
  if (!e.whatsappReports) return null;
  const { mode, limit } = e.whatsappNumberLimit;
  const label =
    mode === "account"
      ? `${limit} número no total na conta`
      : limit === 1
        ? "até 1 número por espaço"
        : `até ${limit} números por espaço`;
  return { mode, limit, label };
}

export type LimitRecipientLike = {
  id?: string;
  status: string;
  scope: "projects" | "organization" | "dashboards" | string;
  projectIds: string[];
};

export type WhatsappLimitEvaluation = {
  allowed: boolean;
  reason?: string;
  mode: "account" | "per_space";
  limit: number;
  used: number;
  max: number;
  summary: string;
  perSpace: Record<string, { used: number; max: number }>;
  organizationUsed: number;
};

const countsTowardLimit = (status: string) => status === "active" || status === "pending";

/**
 * Avalia se a organização pode adicionar/manter um número no WhatsApp conforme o plano:
 * - Básico: 1 número no total na conta toda (somando inscrição própria + destinatários ativos/pendentes).
 * - Padrão: até 1 número por espaço (e até 1 com escopo organização).
 * - Avançado: até 3 números por espaço (e até 3 com escopo organização).
 * - Personalizado: até 10 números por espaço (e até 10 com escopo organização).
 */
export function evaluateWhatsappLimit(input: {
  tier: Tier | null | undefined;
  totalSpaces: number;
  existingRecipients: LimitRecipientLike[];
  /** Quantidade de assinaturas próprias ativas/verificadas em whatsapp_subscriptions (conta no modo "account"). */
  existingSubscriptionsCount?: number;
  /** Destinatário candidato a criar/atualizar (opcional: se omitido, apenas calcula o uso atual). */
  candidate?: {
    excludeId?: string;
    scope: "projects" | "organization" | "dashboards";
    /** Espaços efetivos (no escopo dashboards, já resolvidos a partir dos dashboard_ids). */
    projectIds: string[];
  };
  /** Para checar se o próprio gestor pode cadastrar seu número no plano Básico. */
  addingOwnSubscription?: boolean;
}): WhatsappLimitEvaluation {
  const rule = whatsappLimitsForTier(input.tier);
  if (!rule) {
    return {
      allowed: false,
      reason: "Seu plano atual não inclui relatórios no WhatsApp.",
      mode: "account",
      limit: 0,
      used: 0,
      max: 0,
      summary: "0 de 0 números",
      perSpace: {},
      organizationUsed: 0,
    };
  }

  const spaces = Math.max(1, input.totalSpaces);
  const subsCount = Math.max(0, input.existingSubscriptionsCount ?? 0);
  const activeRecipients = input.existingRecipients.filter(
    (r) => countsTowardLimit(r.status) && (!input.candidate?.excludeId || r.id !== input.candidate.excludeId),
  );

  const perSpace: Record<string, { used: number; max: number }> = {};
  let organizationUsed = 0;

  for (const r of activeRecipients) {
    if (r.scope === "organization") {
      organizationUsed++;
    } else {
      const uniqueSpaces = [...new Set(r.projectIds)];
      for (const pid of uniqueSpaces) {
        const cur = perSpace[pid]?.used ?? 0;
        perSpace[pid] = { used: cur + 1, max: rule.limit };
      }
    }
  }

  if (rule.mode === "account") {
    const used = subsCount + activeRecipients.length;
    const max = rule.limit;
    const nextUsed = used + (input.candidate || input.addingOwnSubscription ? 1 : 0);
    const allowed = nextUsed <= max;
    const summary = `${used} de ${max} número usado no plano Básico`;
    return {
      allowed,
      reason: allowed
        ? undefined
        : `O plano Básico permite apenas ${max} número no total na conta toda. Remova o número atual ou faça upgrade para o plano Padrão (1 por espaço) ou Avançado (3 por espaço).`,
      mode: rule.mode,
      limit: rule.limit,
      used,
      max,
      summary,
      perSpace,
      organizationUsed,
    };
  }

  // Modo per_space (Padrão: 1/espaço, Avançado: 3/espaço, Personalizado: 10/espaço)
  const used = activeRecipients.length;
  const max = spaces * rule.limit;
  let allowed = true;
  let reason: string | undefined;

  if (input.candidate) {
    if (input.candidate.scope === "organization") {
      if (organizationUsed + 1 > rule.limit) {
        allowed = false;
        reason = `Este plano permite até ${rule.limit} ${rule.limit === 1 ? "número" : "números"} com escopo da organização inteira.`;
      }
    } else {
      const targetSpaces = [...new Set(input.candidate.projectIds)];
      for (const pid of targetSpaces) {
        const spaceUsed = perSpace[pid]?.used ?? 0;
        if (spaceUsed + 1 > rule.limit) {
          allowed = false;
          reason = `Limite de ${rule.limit} ${rule.limit === 1 ? "número" : "números"} por espaço atingido. Remova um destinatário deste espaço ou faça upgrade de plano.`;
          break;
        }
      }
    }
  }

  const summary = `${used} ${used === 1 ? "destinatário ativo" : "destinatários ativos"} · ${rule.label}`;
  return {
    allowed,
    reason,
    mode: rule.mode,
    limit: rule.limit,
    used,
    max,
    summary,
    perSpace,
    organizationUsed,
  };
}
