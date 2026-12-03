// /api/v1/notifications: o que a pessoa logada recebe por push.
//   GET  as preferências (sem nada gravado, tudo ligado).
//   PUT  grava as preferências inteiras.

import { z } from "zod";
import type { NotificationPrefsResponse } from "@vyz/shared";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { loadPrefs, savePrefs } from "@/server/push/preferences";

const Input = z.object({
  digest: z.boolean(),
  attention: z.boolean(),
  wins: z.boolean(),
  ideas: z.boolean(),
  tasks: z.boolean(),
  clientActivity: z.boolean(),
  weekdaysOnly: z.boolean(),
  mutedDashboardIds: z.array(z.uuid()).max(200),
});

export async function GET(request: Request) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  try {
    const body: NotificationPrefsResponse = { prefs: await loadPrefs(session.db, session.userId) };
    return apiJson(body);
  } catch (err) {
    console.error("[vyz] api v1 notificações", err);
    return apiError("unknown", "Não foi possível carregar as notificações.", 500);
  }
}

export async function PUT(request: Request) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  const parsed = Input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("validation", "Preferências inválidas.", 400);
  try {
    const body: NotificationPrefsResponse = { prefs: await savePrefs(session.db, session.userId, { ...parsed.data, mutedDashboardIds: [...new Set(parsed.data.mutedDashboardIds)] }) };
    return apiJson(body);
  } catch (err) {
    console.error("[vyz] api v1 notificações", err);
    return apiError("unknown", "Não foi possível salvar as notificações.", 500);
  }
}
