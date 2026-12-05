// Logo por dashboard (supabase/migrations/20261205090000_dashboard_logo_all_plans.sql) num Postgres
// em memória com as migrações reais: quem edita põe a logo em qualquer plano; a cor só do dashboard
// e esconder a marca VYZ continuam no Personalizado; o caminho precisa ser da pasta da organização.

import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, freshDb, seedCatalog, seeder } from "@/server/admin/testing/pglite";

let db: PGlite;
let editor: string;
let viewer: string;
let ws: string;
let dash: string;

async function as<T>(userId: string, fn: (q: (sql: string, params?: unknown[]) => Promise<T[]>) => Promise<void>) {
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`, [userId]);
    await tx.exec("set local role authenticated");
    await fn(async (sql, params = []) => (await tx.query<T>(sql, params)).rows);
    await tx.rollback();
  });
}

beforeAll(async () => {
  db = await freshDb();
  const ins = seeder(db);
  await seedCatalog(db, ins);
  editor = await createUser(db, "edita-logo@exemplo.com");
  viewer = await createUser(db, "ve-logo@exemplo.com");
  const w = await ins("workspaces", { name: "W", slug: "w-logo", created_by: editor });
  ws = w.id;
  // plano sem marca própria: o catálogo de teste liga tudo, então aqui a marca própria é desligada
  await db.exec(`update public.plan_entitlements set white_label = false where plan_id = 'pro'`);
  await ins("subscriptions", { workspace_id: ws, plan_id: "pro", provider: "mock", status: "active", interval: "month", accounts_quantity: 1, current_period_start: "2026-11-01T00:00:00Z", current_period_end: "2026-12-01T00:00:00Z" });
  await ins("workspace_members", { workspace_id: ws, user_id: editor, role: "owner" });
  await ins("workspace_members", { workspace_id: ws, user_id: viewer, role: "viewer" });
  dash = (await ins("dashboards", { workspace_id: ws, template_id: "t1", name: "Dash", client_name: "Cliente", created_by: editor })).id;
}, 120_000);

describe("logo por dashboard", () => {
  it("quem edita põe e tira a logo num plano sem marca própria", async () => {
    await as<{ brand_logo_path: string | null }>(editor, async (q) => {
      const path = `${ws}/dashboards/${dash}/logo-0123456789abcdef.png`;
      await q(`update public.dashboards set brand_logo_path = $2 where id = $1`, [dash, path]);
      expect((await q(`select brand_logo_path from public.dashboards where id = $1`, [dash]))[0].brand_logo_path).toBe(path);
      await q(`update public.dashboards set brand_logo_path = null where id = $1`, [dash]);
      expect((await q(`select brand_logo_path from public.dashboards where id = $1`, [dash]))[0].brand_logo_path).toBeNull();
    });
  });
  it("cor só do dashboard e esconder a marca VYZ continuam no Personalizado", async () => {
    await as(editor, async (q) => {
      await expect(q(`update public.dashboards set brand_color = '#112233' where id = $1`, [dash])).rejects.toThrow(/plan:white_label/);
    });
    await as(editor, async (q) => {
      await expect(q(`update public.dashboards set hide_vyz_brand = true where id = $1`, [dash])).rejects.toThrow(/plan:white_label/);
    });
  });
  it("caminho fora da pasta da organização é recusado", async () => {
    await as(editor, async (q) => {
      await expect(q(`update public.dashboards set brand_logo_path = 'outra-pasta/logo.png' where id = $1`, [dash])).rejects.toThrow(/own_folder/);
    });
  });
  it("quem só visualiza não troca a logo", async () => {
    await as(viewer, async (q) => {
      await q(`update public.dashboards set brand_logo_path = $2 where id = $1`, [dash, `${ws}/dashboards/${dash}/logo-0123456789abcdef.png`]);
    });
    const [d] = (await db.query<{ brand_logo_path: string | null }>(`select brand_logo_path from public.dashboards where id = $1`, [dash])).rows;
    expect(d.brand_logo_path).toBeNull();
  });
});
