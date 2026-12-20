import "server-only";

// Dashboard aberto no app (/app/d/<código>): a mesma tela do visual escolhido no site,
// dentro do app. O código vem da API (POST /api/v1/dashboards/:id/view), com a sessão
// da pessoa. A cada abertura: assinatura e validade do código, e de novo o acesso
// (da equipe da organização, ou cliente com o dashboard compartilhado com o login dele,
// respeitando o "ocultar investimento" de quem compartilhou). Depois disso, só leitura
// com a chave de serviço, como no link público.

import { createHmac } from "node:crypto";
import { signAppView, verifyAppView } from "@/features/share/app-view-token";
import { serverEnv } from "@/server/env";
import { createAdminSupabase } from "@/server/supabase/admin";
import { clientGrantFor } from "./client-access";
import type { DashboardDetail } from "@/features/dashboards/model";
import type { Tier } from "@/features/pricing/entitlements";
import type { DB } from "@/server/supabase/server";
import { readDashboardWithBrand, type PublicBrand } from "./public";

const key = () => createHmac("sha256", serverEnv().SUPABASE_SERVICE_ROLE_KEY).update("vyz:app-view:v1").digest();

export const appViewToken = (userId: string, dashboardId: string) => signAppView(key(), userId, dashboardId);

export type AppView = { kind: "ok"; db: DB; workspaceId: string; hideSpend: boolean; dashboard: DashboardDetail; brand: PublicBrand; tier: Tier | null };

export async function openAppView(token: string): Promise<AppView | { kind: "invalid" | "expired" | "unavailable" }> {
  const check = verifyAppView(key(), token);
  if (check.kind !== "ok") return { kind: check.kind };
  const { userId, dashboardId } = check.claims;

  const admin = createAdminSupabase();
  const { data: dash, error } = await admin.from("dashboards").select("workspace_id").eq("id", dashboardId).maybeSingle();
  if (error) {
    console.error("[vyz] dashboard no app", error.message);
    return { kind: "unavailable" };
  }
  if (!dash) return { kind: "invalid" };

  const { data: member, error: mErr } = await admin.from("workspace_members").select("role").eq("workspace_id", dash.workspace_id).eq("user_id", userId).maybeSingle();
  if (mErr) {
    console.error("[vyz] dashboard no app: equipe", mErr.message);
    return { kind: "unavailable" };
  }
  let hideSpend = false;
  if (!member) {
    const grant = await clientGrantFor(userId, dashboardId);
    if (!grant) return { kind: "invalid" };
    hideSpend = grant.hideSpend;
  }

  const read = await readDashboardWithBrand(admin, dash.workspace_id, dashboardId);
  if (read.kind !== "ok") return read;
  return { kind: "ok", db: admin, workspaceId: dash.workspace_id, hideSpend, dashboard: read.dashboard, brand: read.brand, tier: read.tier };
}
