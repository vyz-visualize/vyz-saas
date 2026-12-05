"use server";

// Logo de um dashboard (Server Actions): quem edita (member+) põe a logo do cliente dele, em
// qualquer plano. A imagem é conferida pelos bytes (só PNG, JPEG e WebP, até 2 MB) e vai para
// o bucket brand-assets com a chave de serviço depois de autorizar; o caminho vai para o banco
// com o RLS de quem pediu (a regra do banco só aceita caminhos da pasta da organização) e a
// logo anterior é apagada.

import { randomBytes } from "node:crypto";
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { dashboardLogoPath, isOwnDashboardLogo } from "@/features/dashboards/logo";
import { LOGO_MAX_BYTES, LOGO_MESSAGES, sniffLogo } from "@/features/workspace/logo";
import { BRAND_BUCKET, publicAssetUrl } from "@/lib/supabase/storage";
import { authorize } from "@/server/auth/workspace";
import { logActivity } from "@/server/history/log";
import { createAdminSupabase } from "@/server/supabase/admin";
import { appError, toActionError, unwrap, type ActionResult } from "@/server/supabase/errors";
import { createServerSupabase } from "@/server/supabase/server";

const Id = z.uuid();

async function removeStored(path: string, actorId: string) {
  const { error } = await createAdminSupabase({ actorId }).storage.from(BRAND_BUCKET).remove([path]);
  if (error) console.error("[vyz] apagar logo antiga do dashboard", error);
}

/** Envia a logo do dashboard (PNG, JPEG ou WebP, até 2 MB) e já a grava nele. */
export async function uploadDashboardLogo(formData: FormData): Promise<ActionResult<{ url: string }>> {
  try {
    const dashboardId = String(formData.get("dashboardId") ?? "");
    const file = formData.get("logo");
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    if (!(file instanceof File)) throw appError("validation", LOGO_MESSAGES.missing);
    if (file.size === 0) throw appError("validation", LOGO_MESSAGES.empty);
    if (file.size > LOGO_MAX_BYTES) throw appError("validation", LOGO_MESSAGES.tooBig);

    const session = await authorize("member");
    const ws = session.workspace.id;
    const db = await createServerSupabase();
    // o dashboard existe e a pessoa acessa (RLS) antes de gravar qualquer arquivo
    const current = unwrap(await db.from("dashboards").select("id, brand_logo_path").eq("id", dashboardId).eq("workspace_id", ws).maybeSingle());
    if (!current) throw appError("dashboard:not_found");

    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffLogo(bytes);
    if (!type) throw appError("validation", LOGO_MESSAGES.type);

    const path = dashboardLogoPath(ws, dashboardId, randomBytes(8).toString("hex"), type.ext);
    const uploaded = await createAdminSupabase({ actorId: session.user.id }).storage.from(BRAND_BUCKET).upload(path, bytes, { contentType: type.mime, cacheControl: "31536000", upsert: false });
    if (uploaded.error) {
      console.error("[vyz] enviar logo do dashboard", uploaded.error);
      throw appError("unknown", "Não foi possível enviar a logo. Tente de novo.");
    }

    const saved = await db.from("dashboards").update({ brand_logo_path: path }).eq("id", dashboardId).eq("workspace_id", ws).select("id").maybeSingle();
    if (saved.error || !saved.data) {
      // não ficou no dashboard: o arquivo não serve para nada
      await removeStored(path, session.user.id);
      if (saved.error) unwrap(saved);
      throw appError("forbidden");
    }
    if (current.brand_logo_path !== path && isOwnDashboardLogo(ws, dashboardId, current.brand_logo_path)) await removeStored(current.brand_logo_path, session.user.id);

    await logActivity({ workspaceId: ws, actorId: session.user.id, event: "dashboard.logo_updated", entityType: "dashboard", entityId: dashboardId, metadata: { type: type.mime, bytes: bytes.length } });
    refresh();
    return { ok: true, data: { url: publicAssetUrl(path) ?? "" } };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}

/** Tira a logo do dashboard (volta a valer a do workspace ou a da organização). */
export async function removeDashboardLogo(dashboardId: string): Promise<ActionResult> {
  try {
    if (!Id.safeParse(dashboardId).success) throw appError("dashboard:not_found");
    const session = await authorize("member", { access: false });
    const ws = session.workspace.id;
    const db = await createServerSupabase();
    const current = unwrap(await db.from("dashboards").select("brand_logo_path").eq("id", dashboardId).eq("workspace_id", ws).maybeSingle());
    if (!current) throw appError("dashboard:not_found");
    if (!current.brand_logo_path) return { ok: true, data: undefined };
    const rows = unwrap(await db.from("dashboards").update({ brand_logo_path: null }).eq("id", dashboardId).eq("workspace_id", ws).select("id"));
    if (!rows?.length) throw appError("forbidden");
    if (isOwnDashboardLogo(ws, dashboardId, current.brand_logo_path)) await removeStored(current.brand_logo_path, session.user.id);
    await logActivity({ workspaceId: ws, actorId: session.user.id, event: "dashboard.logo_removed", entityType: "dashboard", entityId: dashboardId });
    refresh();
    return { ok: true, data: undefined };
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}
