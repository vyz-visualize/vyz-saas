// Contas de cada plataforma por workspace num Postgres em memória com as migrações reais:
//   - 20261205100000_accounts_per_platform_40.sql levou o Avançado e o Personalizado a 40;
//   - 20261207090000_accounts_per_platform_20.sql baixa o Avançado para 20 (o Personalizado fica em 40).
// O Básico (1) e o Padrão (3) não mudam. O gatilho de ad_accounts aceita a 20ª conta e recusa a
// 21ª; contas já ligadas acima do limite continuam ligadas.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ENTITLEMENTS } from "@/features/pricing/entitlements";
import { count, createUser, freshDb, fullWorkspace, seedCatalog, seeder } from "@/server/admin/testing/pglite";

const MIGRATION_40 = readFileSync(join(process.cwd(), "supabase/migrations/20261205100000_accounts_per_platform_40.sql"), "utf8");
const MIGRATION_20 = readFileSync(join(process.cwd(), "supabase/migrations/20261207090000_accounts_per_platform_20.sql"), "utf8");

let db: PGlite;
let ws: string;

const limits = async () =>
  Object.fromEntries((await db.query<{ plan_id: string; n: number }>(`select plan_id, max_accounts_per_platform n from public.plan_entitlements`)).rows.map((r) => [r.plan_id, r.n]));

// conta de planilha: fica ativa sem conexão e cada uma conta como uma (ver import-accounts.db.test.ts)
const connect = (externalId: string) =>
  db.query(
    `insert into public.ad_accounts (workspace_id, platform_id, external_id, name, status, is_enabled, enabled_at, metadata)
     values ($1, 'shopee', $2, 'Loja', 'active', true, now(), '{"source":"import"}'::jsonb)`,
    [ws, externalId],
  );

beforeAll(async () => {
  db = await freshDb();
  const ins = seeder(db);
  await seedCatalog(db, ins);
  await ins("platforms", { id: "shopee", name: "Shopee Ads", kind: "ads", min_plan_id: "pro" });
  // o catálogo como estava antes desta mudança: Básico 1, Padrão 3, Avançado 3, Personalizado 10
  await db.exec(`update public.plan_entitlements set max_accounts_per_platform = 3 where plan_id = 'pro'`);
  for (const [id, name, rank, n] of [["base", "Básico", 1, 1], ["avancado", "Avançado", 3, 3], ["personalizado", "Personalizado", 4, 10]] as const) {
    await ins("plans", { id, name, rank });
    await db.exec(`insert into public.plan_entitlements select (jsonb_populate_record(null::public.plan_entitlements, to_jsonb(e) || '{"plan_id": "${id}", "max_accounts_per_platform": ${n}}')).* from public.plan_entitlements e where e.plan_id = 'pro'`);
  }
  const user = await createUser(db, "dono@exemplo.com");
  ws = (await fullWorkspace(db, ins, { userId: user, name: "Agência", slug: "agencia" })).id as string;
  await db.query(`update public.subscriptions set plan_id = 'avancado' where workspace_id = $1`, [ws]);
}, 120_000);

describe("contas de cada plataforma por workspace: Avançado com 20, Personalizado com 40", () => {
  it("antes das migrations, o Avançado para na 3ª conta", async () => {
    for (let n = 1; n <= 3; n++) await connect(`loja-${n}`);
    await expect(connect("loja-4")).rejects.toMatchObject({ message: "limit:accounts", hint: "Seu plano permite 3 contas de cada plataforma por projeto." });
  });

  it("a primeira leva o Avançado e o Personalizado a 40 e não mexe no Básico nem no Padrão", async () => {
    await db.exec(MIGRATION_40);
    expect(await limits()).toEqual({ base: 1, pro: 3, avancado: 40, personalizado: 40 });
  });

  it("com 40, o Avançado passa das 20 contas", async () => {
    for (let n = 4; n <= 22; n++) await connect(`loja-${n}`);
    expect(await count(db, `public.ad_accounts where workspace_id = $1 and platform_id = 'shopee' and is_enabled`, [ws])).toBe(22);
  });

  it("a segunda baixa o Avançado para 20 e deixa o Personalizado em 40", async () => {
    await db.exec(MIGRATION_20);
    expect(await limits()).toEqual({ base: 1, pro: 3, avancado: 20, personalizado: 40 });
    // rodar de novo não muda nada
    await db.exec(MIGRATION_20);
    expect(await limits()).toEqual({ base: 1, pro: 3, avancado: 20, personalizado: 40 });
  });

  it("o banco fica com os mesmos números do código (ENTITLEMENTS)", async () => {
    const now = await limits();
    for (const tier of ["base", "pro", "avancado", "personalizado"] as const) expect(now[tier]).toBe(ENTITLEMENTS[tier].maxAccountsPerPlatform);
  });

  it("quem já tinha mais de 20 continua com elas ligadas, mas não liga mais uma", async () => {
    expect(await count(db, `public.ad_accounts where workspace_id = $1 and platform_id = 'shopee' and is_enabled`, [ws])).toBe(22);
    await expect(connect("loja-23")).rejects.toMatchObject({ message: "limit:accounts", hint: "Seu plano permite 20 contas de cada plataforma por projeto." });
  });

  it("num workspace novo, o Avançado liga até 20 e recusa a 21ª", async () => {
    await db.query(`delete from public.ad_accounts where workspace_id = $1 and platform_id = 'shopee'`, [ws]);
    for (let n = 1; n <= 20; n++) await connect(`nova-${n}`);
    await expect(connect("nova-21")).rejects.toMatchObject({ message: "limit:accounts", hint: "Seu plano permite 20 contas de cada plataforma por projeto." });
  });
});
