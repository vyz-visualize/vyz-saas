// "Ver no app" (src/server/share/claim.ts) num Postgres em memória com as migrações reais:
// as regras do banco em que a ligação da conta do cliente se apoia. O servidor (service_role)
// liga a conta ao link só se ninguém entrou antes; o link repassado vira um acesso próprio da
// outra conta; uma pessoa tem um acesso vivo por dashboard; e o cliente continua sem ler nada
// pelo RLS e sem ocupar usuário do plano.

import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, freshDb, fullWorkspace, seedCatalog, seeder } from "@/server/admin/testing/pglite";

let db: PGlite;
let ws: string;
let owner: string;
let first: string;
let second: string;
let dash: string;
let link: string;
let ins: ReturnType<typeof seeder>;

const hex = (s: string) => Buffer.from(s.padEnd(32, "0").slice(0, 32)).toString("hex");

/** O mesmo update do claim: só liga se o link ainda não é de ninguém e não foi revogado. */
const bind = (userId: string, email: string) =>
  db.query<{ id: string }>(`update public.share_links set client_user_id = $1, client_email = $2 where id = $3 and client_user_id is null and revoked_at is null returning id`, [userId, email, link]);

beforeAll(async () => {
  db = await freshDb();
  ins = seeder(db);
  await seedCatalog(db, ins);
  owner = await createUser(db, "parceiro-claim@exemplo.com");
  first = await createUser(db, "primeira@exemplo.com");
  second = await createUser(db, "segunda@exemplo.com");
  const w = await fullWorkspace(db, ins, { userId: owner, name: "Agência", slug: "agencia-claim" });
  ws = w.id;
  const project = (await db.query<{ id: string }>(`select id from public.projects where workspace_id = $1`, [ws])).rows[0].id;
  dash = (await ins("dashboards", { workspace_id: ws, template_id: "t1", name: "Loja", created_by: owner, project_id: project })).id;
  // link comum do site: sem conta ligada, com validade
  link = (await ins("share_links", { workspace_id: ws, dashboard_id: dash, token_hash: hex("site"), token_hint: "ssss", recipient_name: "Maria", expires_at: "2099-01-01T00:00:00Z", created_by: owner })).id;
}, 120_000);

describe("ver no app: ligar a conta de quem recebeu o link", () => {
  it("a primeira conta que entra fica no próprio link", async () => {
    expect((await bind(first, "primeira@exemplo.com")).rows).toHaveLength(1);
    const row = (await db.query<{ client_user_id: string; client_email: string; expires_at: string }>(`select client_user_id, client_email, expires_at from public.share_links where id = $1`, [link])).rows[0];
    expect(row.client_user_id).toBe(first);
    expect(row.client_email).toBe("primeira@exemplo.com");
    // a validade do link continua valendo para o app
    expect(new Date(row.expires_at).getUTCFullYear()).toBe(2099);
  });

  it("o link já ligado não troca de dono: a segunda conta não entra nele", async () => {
    expect((await bind(second, "segunda@exemplo.com")).rows).toHaveLength(0);
    const row = (await db.query<{ client_user_id: string }>(`select client_user_id from public.share_links where id = $1`, [link])).rows[0];
    expect(row.client_user_id).toBe(first);
  });

  it("link repassado: a outra conta ganha um acesso só dela, com as mesmas regras", async () => {
    const made = await ins("share_links", { workspace_id: ws, dashboard_id: dash, token_hash: hex("derivado"), token_hint: "dddd", hide_spend: false, expires_at: "2099-01-01T00:00:00Z", created_by: owner, recipient_name: "Segunda", client_user_id: second, client_email: "segunda@exemplo.com" });
    expect(made.id).toBeTruthy();
    const live = await db.query<{ n: number }>(`select count(*)::int as n from public.share_links where dashboard_id = $1 and client_user_id is not null and revoked_at is null`, [dash]);
    expect(live.rows[0].n).toBe(2);
  });

  it("uma pessoa, um acesso vivo por dashboard", async () => {
    await expect(
      ins("share_links", { workspace_id: ws, dashboard_id: dash, token_hash: hex("repetido"), token_hint: "rrrr", created_by: owner, recipient_name: "Segunda", client_user_id: second, client_email: "segunda@exemplo.com" }),
    ).rejects.toThrow(/share_links_client_unique/);
  });

  it("revogar o acesso antigo libera um novo para a mesma pessoa", async () => {
    await db.query(`update public.share_links set revoked_at = now() where dashboard_id = $1 and client_user_id = $2`, [dash, second]);
    const again = await ins("share_links", { workspace_id: ws, dashboard_id: dash, token_hash: hex("de-novo"), token_hint: "nnnn", created_by: owner, recipient_name: "Segunda", client_user_id: second, client_email: "segunda@exemplo.com" });
    expect(again.id).toBeTruthy();
  });

  it("quem entrou pelo link não vira usuário do plano", async () => {
    const members = await db.query<{ n: number }>(`select count(*)::int as n from public.workspace_members where workspace_id = $1`, [ws]);
    expect(members.rows[0].n).toBe(1);
  });
});
