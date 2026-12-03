import "server-only";

// Preferências de notificação no banco (notification_preferences). Sem linha, valem os
// padrões (tudo ligado). Quem manda push (cron do resumo, aviso de visita) lê com a chave
// de serviço; a própria pessoa lê e grava com o RLS dela.

import type { NotificationPrefs } from "@vyz/shared";
import { prefsFromRow, prefsToRow } from "@/features/notifications/prefs";
import { unwrap } from "@/server/supabase/errors";
import type { DB } from "@/server/supabase/server";

const COLUMNS = "user_id, digest, attention, wins, ideas, tasks, client_activity, weekdays_only, muted_dashboard_ids";

export async function loadPrefs(db: DB, userId: string): Promise<NotificationPrefs> {
  return prefsFromRow(unwrap(await db.from("notification_preferences").select(COLUMNS).eq("user_id", userId).maybeSingle()));
}

/** Preferências de várias pessoas de uma vez (quem não tem linha fica com os padrões). */
export async function loadPrefsOf(db: DB, userIds: readonly string[]): Promise<Map<string, NotificationPrefs>> {
  const out = new Map<string, NotificationPrefs>(userIds.map((id) => [id, prefsFromRow(null)]));
  for (let i = 0; i < userIds.length; i += 200) {
    const rows = unwrap(await db.from("notification_preferences").select(COLUMNS).in("user_id", userIds.slice(i, i + 200))) ?? [];
    for (const r of rows) out.set(r.user_id, prefsFromRow(r));
  }
  return out;
}

export async function savePrefs(db: DB, userId: string, prefs: NotificationPrefs): Promise<NotificationPrefs> {
  const row = unwrap(await db.from("notification_preferences").upsert({ user_id: userId, ...prefsToRow(prefs) }, { onConflict: "user_id" }).select(COLUMNS).single());
  return prefsFromRow(row);
}
