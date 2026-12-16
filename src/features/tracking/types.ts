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

export type TrackingLevel = "ok" | "attention" | "problem";

/** Verde sem alerta, amarelo com atenção, vermelho com algum de severidade alta. */
export function trackingLevel(alerts: Pick<TrackingAlertDTO, "severity">[]): TrackingLevel {
  if (alerts.some((a) => a.severity === "high")) return "problem";
  return alerts.length ? "attention" : "ok";
}

const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
/** Os mais graves primeiro; empate: o mais antigo primeiro. */
export const byUrgency = (a: TrackingAlertDTO, b: TrackingAlertDTO) => ORDER[a.severity] - ORDER[b.severity] || a.since.localeCompare(b.since);
