// Preferências de notificação (push), puras: o que cada pessoa escolheu receber e como
// isso decide o que sai. O servidor lê a linha em notification_preferences (sem linha =
// tudo ligado) e pergunta aqui antes de mandar.

import { DEFAULT_NOTIFICATION_PREFS, type NotificationPrefs } from "@vyz/shared";

export type PrefsRow = {
  digest: boolean;
  attention: boolean;
  wins: boolean;
  ideas: boolean;
  tasks: boolean;
  client_activity: boolean;
  weekdays_only: boolean;
  muted_dashboard_ids: string[];
};

export function prefsFromRow(row: PrefsRow | null | undefined): NotificationPrefs {
  if (!row) return { ...DEFAULT_NOTIFICATION_PREFS };
  return {
    digest: row.digest,
    attention: row.attention,
    wins: row.wins,
    ideas: row.ideas,
    tasks: row.tasks,
    clientActivity: row.client_activity,
    weekdaysOnly: row.weekdays_only,
    mutedDashboardIds: row.muted_dashboard_ids ?? [],
  };
}

export function prefsToRow(p: NotificationPrefs): PrefsRow {
  return { digest: p.digest, attention: p.attention, wins: p.wins, ideas: p.ideas, tasks: p.tasks, client_activity: p.clientActivity, weekdays_only: p.weekdaysOnly, muted_dashboard_ids: p.mutedDashboardIds };
}

/** Sábado ou domingo no fuso dado. */
export function isWeekend(now: Date, timeZone: string): boolean {
  let day: string;
  try {
    day = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);
  } catch {
    day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short" }).format(now);
  }
  return day === "Sat" || day === "Sun";
}

/** Hoje a pessoa não recebe nada (fim de semana com "só dias úteis"). */
export const quietToday = (p: NotificationPrefs, now: Date, timeZone: string) => p.weekdaysOnly && isWeekend(now, timeZone);

const TONE_PREF = { bad: "attention", good: "wins", info: "ideas" } as const;

/** Este destaque pode virar notificação para a pessoa? (tipo ligado e dashboard não silenciado) */
export function wantsInsight(p: NotificationPrefs, i: { tone: "good" | "bad" | "info"; dashboardId: string }): boolean {
  return p[TONE_PREF[i.tone]] && !p.mutedDashboardIds.includes(i.dashboardId);
}

/** O destaque do resumo da manhã: o mais importante entre os que a pessoa quer (a lista já vem por importância). */
export function pickDigestInsight<T extends { tone: "good" | "bad" | "info"; dashboardId: string }>(p: NotificationPrefs, insights: readonly T[]): T | undefined {
  if (!p.digest) return undefined;
  return insights.find((i) => wantsInsight(p, i));
}
