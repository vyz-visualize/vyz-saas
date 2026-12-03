import "server-only";

// Clientes do parceiro para o app (API v1): cada workspace do painel (tabela projects) com
// os dashboards dele, quantas pessoas têm acesso e a situação pela última visita. Tudo com
// o RLS de quem pede (cada membro só vê os clientes e dashboards que acessa). As regras de
// situação são as mesmas da aba Acessos do site (features/projects/client-activity.ts).

import type { ApiClient, DashboardSummary } from "@vyz/shared";
import { clientStatus } from "@/features/projects/client-activity";
import { linkStatus } from "@/features/share/links";
import type { WorkspaceSession } from "@/features/workspace/session";
import { unwrap } from "@/server/supabase/errors";
import type { DB } from "@/server/supabase/server";

const DAY = 86_400_000;
const WINDOW_DAYS = 90;

export type Portfolio = { clients: ApiClient[]; dashboards: DashboardSummary[] };

/** Dashboards e clientes da organização, com pessoas e visitas somadas. */
export async function loadPortfolio(db: DB, ws: WorkspaceSession): Promise<Portfolio> {
  const now = new Date();
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY).toISOString();
  const id = ws.workspace.id;
  const [dashboards, links, visits] = await Promise.all([
    db.from("dashboards").select("id, name, client_name, template_id, period, updated_at, project_id").eq("workspace_id", id).order("updated_at", { ascending: false }).limit(200).then(unwrap),
    db.from("share_links").select("id, dashboard_id, expires_at, revoked_at").eq("workspace_id", id).is("revoked_at", null).limit(2000).then(unwrap),
    db.from("share_visits").select("dashboard_id, started_at").eq("workspace_id", id).gte("started_at", since).order("started_at", { ascending: false }).limit(5000).then(unwrap),
  ]);
  const projects = ws.projects ?? [];
  const projectName = new Map(projects.map((p) => [p.id, p.name]));

  const people = new Map<string, number>();
  for (const l of links ?? []) {
    if (linkStatus({ revokedAt: l.revoked_at, expiresAt: l.expires_at }, now) !== "active") continue;
    people.set(l.dashboard_id, (people.get(l.dashboard_id) ?? 0) + 1);
  }
  const lastVisit = new Map<string, string>();
  const visits30 = new Map<string, number>();
  for (const v of visits ?? []) {
    if (!lastVisit.has(v.dashboard_id)) lastVisit.set(v.dashboard_id, v.started_at);
    if (now.getTime() - new Date(v.started_at).getTime() <= 30 * DAY) visits30.set(v.dashboard_id, (visits30.get(v.dashboard_id) ?? 0) + 1);
  }

  const list: DashboardSummary[] = (dashboards ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    clientName: d.client_name,
    templateId: d.template_id,
    period: d.period,
    updatedAt: d.updated_at,
    projectId: d.project_id,
    projectName: d.project_id ? (projectName.get(d.project_id) ?? null) : null,
    people: people.get(d.id) ?? 0,
    lastVisitAt: lastVisit.get(d.id) ?? null,
  }));

  const clients: ApiClient[] = projects.map((p) => {
    const mine = list.filter((d) => d.projectId === p.id);
    const last = mine.map((d) => d.lastVisitAt).filter((v): v is string => !!v).sort().at(-1) ?? null;
    const persons = mine.reduce((n, d) => n + d.people, 0);
    return {
      id: p.id,
      name: p.name,
      color: p.color ?? null,
      logoUrl: p.logoUrl ?? null,
      dashboards: mine.length,
      people: persons,
      status: clientStatus(last, persons > 0, now),
      lastVisitAt: last,
      visits30: mine.reduce((n, d) => n + (visits30.get(d.id) ?? 0), 0),
    };
  });
  return { clients, dashboards: list };
}
