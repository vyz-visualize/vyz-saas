// O que a tela recebe sobre rastreamento (selo, painel e página de contas).

import type { Details, RuleId, Severity } from "./rules";

export type TrackingAlertDTO = {
  id: string;
  rule: RuleId;
  severity: Severity;
  accountId: string;
  accountName: string;
  currency: string;
  campaignName: string | null;
  pixelId: string | null;
  event: string | null;
  /** Desde quando, pelos dados (AAAA-MM-DD). */
  since: string;
  firstSeen: string;
  lastSeen: string;
  details: Details;
};

export type TrackingStatus = {
  /** Os alertas (mudam a cor do selo). */
  alerts: TrackingAlertDTO[];
  /** Informações, não alertas (ex.: "sem acesso ao pixel"): aparecem no painel, sem mudar o selo. */
  notices: TrackingAlertDTO[];
  /** Contas Meta olhadas (as do dashboard ou do workspace). */
  accounts: number;
  lastRunAt: string | null;
  lastManualAt: string | null;
  /** O último dia completo (ontem, em São Paulo), calculado no servidor: "desde ontem". */
  lastDay: string;
};

export type TrackingLevel = "unchecked" | "ok" | "attention" | "problem";

/**
 * Vermelho com algum alerta de severidade alta, amarelo com outros alertas, verde só depois de
 * uma verificação sem alertas, e neutro (cinza) antes da primeira verificação.
 */
export function trackingLevel(status: Pick<TrackingStatus, "lastRunAt"> & { alerts: Pick<TrackingAlertDTO, "severity">[] }): TrackingLevel {
  if (status.alerts.some((a) => a.severity === "high")) return "problem";
  if (status.alerts.length) return "attention";
  return status.lastRunAt ? "ok" : "unchecked";
}

const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
/** Os mais graves primeiro; empate: o mais antigo primeiro. */
export const byUrgency = (a: TrackingAlertDTO, b: TrackingAlertDTO) => ORDER[a.severity] - ORDER[b.severity] || a.since.localeCompare(b.since);
