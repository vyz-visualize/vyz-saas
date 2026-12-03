// Acesso do cliente pelo app e preferências de notificação
// (supabase/migrations/20261204090000_client_app_access.sql) num Postgres em memória com as
// migrações reais: o cliente não lê nada pelo RLS, só o servidor liga um login a um
// compartilhamento, cada pessoa só mexe nas próprias preferências e o aviso de visita sai
// uma vez por dia.

import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, freshDb, fullWorkspace, seedCatalog, seeder } from "@/server/admin/testing/pglite";

let db: PGlite;
let ws: string;
let owner: string;
let client: string;
let other: string;
let dash: string;
let link: string;
let ins: ReturnType<typeof seeder>;

type Q = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;

async function as(userId: string, fn: (q: Q) => Promise<void>) {
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`, [userId]);
    await tx.exec("set local role authenticated");
    await fn(async (sql, params = []) => (await tx.query(sql, params)).rows as never);
    await tx.rollback();
  });
}

const hex = (s: string) => Buffer.from(s.padEnd(32, "0").slice(0, 32)).toString("hex");

beforeAll(async () => {
  db = await freshDb();
  ins = seeder(db);
  await seedCatalog(db, ins);
  owner = await createUser(db, "parceiro@exemplo.com");
  client = await createUser(db, "cliente@exemplo.com");
  other = await createUser(db, "outro@exemplo.com");
  const w = await fullWorkspace(db, ins, { userId: owner, name: "Agência", slug: "agencia" });
  ws = w.id;
  const project = (await db.query<{ id: string }>(`select id from public.projects where workspace_id = $1`, [ws])).rows[0].id;
  dash = (await ins("dashboards", { workspace_id: ws, template_id: "t1", name: "Loja", created_by: owner, project_id: project })).id;
  // o servidor (service_role) liga o login do cliente ao compartilhamento
  link = (await ins("share_links", { workspace_id: ws, dashboard_id: dash, token_hash: hex("cliente"), token_hint: "cccc", recipient_name: "Maria", client_user_id: client, client_email: "cliente@exemplo.com", created_by: owner })).id;
}, 120_000);

describe("acesso do cliente pelo app", () => {
  it("o cliente não é membro: não lê dashboards, links, visitas nem a equipe pelo RLS", async () => {
    await as(client, async (q) => {
      expect(await q(`select id from public.dashboards`)).toHaveLength(0);
      expect(await q(`select id from public.share_links`)).toHaveLength(0);
      expect(await q(`select id from public.share_visits`)).toHaveLength(0);
      expect(await q(`select user_id from public.workspace_members`)).toHaveLength(0);
      expect(await q(`select id from public.workspaces`)).toHaveLength(0);
    });
  });

  it("o cliente não ocupa usuário do plano", async () => {
    const members = await db.query<{ n: number }>(`select count(*)::int as n from public.workspace_members where workspace_id = $1`, [ws]);
    expect(members.rows[0].n).toBe(1);
  });

  it("quem é da equipe vê para quem é o acesso, mas não liga um login pelo próprio token", async () => {
    await as(owner, async (q) => {
      const rows = await q<{ client_email: string }>(`select client_email from public.share_links where id = $1`, [link]);
      expect(rows[0].client_email).toBe("cliente@exemplo.com");
      await expect(q(`update public.share_links set client_user_id = $1 where id = $2`, [other, link])).rejects.toThrow(/permission denied/);
    });
    await as(owner, async (q) => {
      await expect(
        q(`insert into public.share_links (workspace_id, dashboard_id, token_hash, token_hint, created_by, client_user_id) values ($1, $2, $3, 'dddd', $4, $5)`, [ws, dash, hex("direto"), owner, other]),
      ).rejects.toThrow(/permission denied/);
    });
  });

  it("uma pessoa tem um acesso vivo por dashboard; depois de revogado, pode ganhar outro", async () => {
    await expect(ins("share_links", { workspace_id: ws, dashboard_id: dash, token_hash: hex("repetido"), token_hint: "rrrr", client_user_id: client })).rejects.toThrow(/share_links_client_unique/);
    const extra = (await ins("share_links", { workspace_id: ws, dashboard_id: dash, token_hash: hex("outro"), token_hint: "oooo", client_user_id: other })).id;
    await db.query(`update public.share_links set revoked_at = now() where id = $1`, [extra]);
    await expect(ins("share_links", { workspace_id: ws, dashboard_id: dash, token_hash: hex("de-novo"), token_hint: "nnnn", client_user_id: other })).resolves.toBeTruthy();
  });

  it("apagar a conta do cliente solta o login, e o link do navegador continua", async () => {
    const temp = await createUser(db, "temporario@exemplo.com");
    const l = (await ins("share_links", { workspace_id: ws, dashboard_id: dash, token_hash: hex("temporario"), token_hint: "tttt", client_user_id: temp })).id;
    await db.query(`delete from auth.users where id = $1`, [temp]);
    const row = (await db.query<{ client_user_id: string | null; revoked_at: string | null }>(`select client_user_id, revoked_at from public.share_links where id = $1`, [l])).rows[0];
    expect(row).toMatchObject({ client_user_id: null, revoked_at: null });
  });
});

describe("aviso de visita", () => {
  const claim = async (id: string, day: string) => (await db.query<{ ok: boolean }>(`select public.claim_share_visit_notice($1, $2) as ok`, [id, day])).rows[0].ok;

  it("uma vez por dia por compartilhamento", async () => {
    expect(await claim(link, "2026-12-03")).toBe(true);
    expect(await claim(link, "2026-12-03")).toBe(false);
    expect(await claim(link, "2026-12-04")).toBe(true);
    // dia anterior ao último aviso não reabre
    expect(await claim(link, "2026-12-03")).toBe(false);
  });

  it("só o servidor marca o aviso", async () => {
    await as(owner, async (q) => {
      await expect(q(`select public.claim_share_visit_notice($1, '2026-12-10')`, [link])).rejects.toThrow(/permission denied/);
    });
  });
});

describe("preferências de notificação", () => {
  it("cada pessoa grava e lê só as próprias; os padrões valem para o que não mandou", async () => {
    await as(client, async (q) => {
      await q(`insert into public.notification_preferences (user_id, wins, weekdays_only) values ($1, false, true)`, [client]);
      const rows = await q<{ digest: boolean; wins: boolean; weekdays_only: boolean; muted_dashboard_ids: string[] }>(`select digest, wins, weekdays_only, muted_dashboard_ids from public.notification_preferences`);
      expect(rows).toEqual([{ digest: true, wins: false, weekdays_only: true, muted_dashboard_ids: [] }]);
      await q(`update public.notification_preferences set tasks = false, muted_dashboard_ids = array[$1::uuid] where user_id = $2`, [dash, client]);
      expect((await q<{ tasks: boolean }>(`select tasks from public.notification_preferences`))[0].tasks).toBe(false);
    });
  });

  it("ninguém grava nem lê as preferências de outra pessoa", async () => {
    await db.query(`insert into public.notification_preferences (user_id, digest) values ($1, false)`, [owner]);
    await as(other, async (q) => {
      expect(await q(`select user_id from public.notification_preferences`)).toHaveLength(0);
      expect(await q(`update public.notification_preferences set digest = true where user_id = $1 returning user_id`, [owner])).toHaveLength(0);
      await expect(q(`insert into public.notification_preferences (user_id) values ($1)`, [owner])).rejects.toThrow(/row-level security/);
    });
  });
});
