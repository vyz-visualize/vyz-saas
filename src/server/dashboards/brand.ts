import "server-only";

// A marca que um dashboard mostra fora do painel (app): a logo dele, senão a do workspace
// (cliente), senão a da organização; e se a marca VYZ some (Personalizado). Mesma regra do link
// público (server/share/public.ts). Lê com a chave de serviço: quem chama já conferiu que a
// pessoa pode ver o dashboard.

import { publicAssetUrl } from "@/lib/supabase/storage";
import { createAdminSupabase } from "@/server/supabase/admin";

export type DashboardBrand = { logoUrl: string | null; hideVyz: boolean };

export async function dashboardBrand(dashboardId: string): Promise<DashboardBrand> {
  const admin = createAdminSupabase();
  const d = await admin.from("dashboards").select("workspace_id, project_id, brand_logo_path, hide_vyz_brand").eq("id", dashboardId).maybeSingle();
  if (d.error || !d.data) {
    if (d.error) console.error("[vyz] marca do dashboard", d.error.message);
    return { logoUrl: null, hideVyz: false };
  }
  const [ws, access, project] = await Promise.all([
    admin.from("workspaces").select("brand_logo_path").eq("id", d.data.workspace_id).maybeSingle(),
    admin.from("workspace_access").select("white_label, hide_vyz_brand_effective").eq("workspace_id", d.data.workspace_id).maybeSingle(),
    d.data.project_id ? admin.from("projects").select("logo_path").eq("id", d.data.project_id).eq("workspace_id", d.data.workspace_id).maybeSingle() : null,
  ]);
  const whiteLabel = !!access.data?.white_label;
  return {
    logoUrl: publicAssetUrl(d.data.brand_logo_path || project?.data?.logo_path || ws.data?.brand_logo_path),
    hideVyz: !!access.data?.hide_vyz_brand_effective || (whiteLabel && !!d.data.hide_vyz_brand),
  };
}
