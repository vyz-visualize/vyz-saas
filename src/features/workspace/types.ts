// Entidades salvas no Store. Datas em ISO.

import type { PlatformId } from "@/features/accounts/platforms";
import type { LandingContent } from "@/features/templates/landing-pages";
import type { PageId } from "@/features/templates/types";
import type { Brand } from "./workspace";
import { localDate } from "@/features/sync/dates";
import { dashboardRanges, type IsoRange } from "@/features/analytics/ranges";

/** Os relativos (terminam ontem e andam com o dia) e o personalizado (datas do calendário). 14d e 60d só vêm da URL: o banco guarda os quatro de sempre. */
export type PeriodId = "7d" | "14d" | "30d" | "60d" | "mes" | "custom";

/** O período padrão que dá para gravar no dashboard (o banco aceita estes quatro). */
export const PERIODS: { value: PeriodId; label: string }[] = [
  { value: "7d", label: "Últimos 7 dias" },
  { value: "30d", label: "Últimos 30 dias" },
  { value: "mes", label: "Este mês" },
  { value: "custom", label: "Personalizado" },
];

/** O nome de cada período, inclusive os atalhos que só vivem na URL (14 e 60 dias). */
export const PERIOD_LABEL: Record<PeriodId, string> = {
  "7d": "Últimos 7 dias",
  "14d": "Últimos 14 dias",
  "30d": "Últimos 30 dias",
  "60d": "Últimos 60 dias",
  mes: "Este mês",
  custom: "Personalizado",
};

export const ATTRIBUTIONS = [
  { value: "7c1v", label: "7 dias após o clique e 1 dia após a visualização" },
  { value: "1c", label: "1 dia após o clique" },
  { value: "7c", label: "7 dias após o clique" },
  { value: "28c", label: "28 dias após o clique" },
];

export type DashboardSettings = {
  /** Meta de CPA ou CPL, em centavos. */
  goal: number;
  /** Margem (0–1). ROAS de equilíbrio = 1 ÷ margem. */
  margin: number;
  /** Verba mensal, em centavos (pacing). */
  budget: number;
  period: PeriodId;
  /** Dias do período personalizado. */
  customDays: number;
  /** Personalizado escolhido no calendário (da URL, ?inicio=&fim=; não é gravado). Sem isso, os dias até ontem. */
  range?: IsoRange | null;
  attribution: string;
  currency: "BRL";
};

export type Dashboard = {
  id: string;
  templateId: string;
  name: string;
  client: string;
  accounts: Partial<Record<PlatformId, string>>;
  pages: PageId[];
  settings: DashboardSettings;
  brand?: Brand;
  createdAt: string;
  updatedAt: string;
};

export type Tracking = { gtm: string; pixel: string; adsConversion: string; ga4: string };

export type LandingPage = {
  id: string;
  templateId: string;
  content: LandingContent;
  tracking: Tracking;
  slug: string;
  published: boolean;
  createdAt: string;
  updatedAt: string;
};

export type LandingDraft = Partial<LandingPage> & { step: number };

/**
 * Dias que o período cobre, pela mesma conta da consulta e do calendário (dashboardRanges):
 * "Este mês" vai do dia 1 até ontem; o personalizado com datas, os dias entre elas. "Hoje" é o
 * de São Paulo, nunca o relógio da máquina: o servidor (UTC) e o navegador (Brasil) dariam dias
 * diferentes das 21h à meia-noite e o texto do período não bateria na hidratação.
 */
export function periodDays(s: Pick<DashboardSettings, "period" | "customDays" | "range">, today?: Date): number {
  const iso = today ? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}` : localDate(new Date());
  return dashboardRanges(s.period, s.customDays, iso, s.range).current.days;
}
