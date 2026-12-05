// Logo de um dashboard (a do cliente): vale em todos os planos e entra no lugar da logo do
// workspace (cliente) e da logo da organização, nessa ordem. O arquivo fica no bucket
// brand-assets, numa pasta do dashboard dentro da pasta da organização; o nome é do servidor.

/** Caminho da logo de um dashboard no bucket brand-assets. */
export const dashboardLogoPath = (workspaceId: string, dashboardId: string, random: string, ext: "png" | "jpg" | "webp") => `${workspaceId}/dashboards/${dashboardId}/logo-${random}.${ext}`;

/** O caminho é uma logo gravada pelo servidor para este dashboard (só essas são apagadas daqui). */
export function isOwnDashboardLogo(workspaceId: string, dashboardId: string, path: string | null | undefined): path is string {
  return !!path && new RegExp(`^${workspaceId}/dashboards/${dashboardId}/logo-[0-9a-f]{16}\\.(png|jpg|webp)$`).test(path);
}

/** A logo que o dashboard mostra: a dele, senão a do workspace (cliente), senão a da organização. */
export function pickDashboardLogo(...urls: (string | null | undefined)[]): string | null {
  return urls.find((u): u is string => !!u) ?? null;
}

/** A frase do rodapé de todo dashboard (painel, link e PDF). Some só com a marca VYZ oculta (Personalizado). */
export const DASHBOARD_CREDIT = "Dashboard desenvolvido pela Vyzualize";
