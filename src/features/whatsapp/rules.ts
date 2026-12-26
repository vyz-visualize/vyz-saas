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

/** Quais tipos de relatório no WhatsApp o plano libera. Padrão: semanal + boas-vindas; Avançado/Personalizado: todos. */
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
 * WhatsApp? A partir do Padrão (semanal); Avançado e Personalizado têm diário e alertas.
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
