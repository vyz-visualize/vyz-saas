// Páginas ocultas e páginas personalizadas do dashboard
// (supabase/migrations/20261207100000_dashboard_pages_hidden_custom.sql) num Postgres em memória
// com as migrações reais: ocultar vale em qualquer plano e sempre sobra uma página visível;
// página personalizada é do Avançado (o gatilho do plano recusa nos outros), tem nome e cabe em
// cinco vagas; trocar a ordem, ocultar e renomear não passam de novo pela regra do plano.

import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, freshDb, seedCatalog, seeder } from "@/server/admin/testing/pglite";
import { CUSTOM_PAGE_IDS, CUSTOM_PAGE_NAME_MAX } from "@/features/templates/custom-pages";

let db: PGlite;
let editor: string;
let viewer: string;
/** Dashboard de um workspace no Padrão. */
let dashPro: string;
/** Dashboard de um workspace no Avançado. */
let dashAdv: string;
let wsAdv: string;

type Row = { page_type_id: string; position: number; hidden: boolean; title: string | null };
type Q = <T = Row>(sql: string, params?: unknown[]) => Promise<T[]>;

async function as(userId: string, fn: (q: Q) => Promise<void>) {
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`, [userId]);
    await tx.exec("set local role authenticated");
    await fn(async <T>(sql: string, params: unknown[] = []) => (await tx.query<T>(sql, params)).rows);
    await tx.rollback();
  });
}

const pagesOf = (q: Q, dash: string) => q(`select page_type_id, position, hidden, title from public.dashboard_pages where dashboard_id = $1 order by position`, [dash]);
const setPages = (q: Q, dash: string, pages: string[], hidden: string[] = [], titles: Record<string, string> = {}) =>
  q(`select public.set_dashboard_pages($1, $2::text[], $3::text[], $4::jsonb)`, [dash, pages, hidden, JSON.stringify(titles)]);
const BASE = ["visao-geral", "campanhas", "funil"];

beforeAll(async () => {
  db = await freshDb();
  const ins = seeder(db);
  await seedCatalog(db, ins);
  await ins("plans", { id: "avancado", name: "Avançado", rank: 3 });
  await ins("plan_entitlements", { plan_id: "avancado", pages_plan_id: "avancado", platforms: "all", audio: "none" });
  // limites folgados também no Avançado (como o seedCatalog faz no Padrão); colunas com regra própria ficam como estão
  const cols = await db.query<{ c: string }>(`select column_name c from information_schema.columns where table_schema = 'public' and table_name = 'plan_entitlements' and data_type in ('integer', 'smallint', 'bigint')`);
  for (const { c } of cols.rows) await db.exec(`update public.plan_entitlements set "${c}" = 1000 where plan_id = 'avancado'`).catch(() => {});
  for (const id of BASE) await ins("dashboard_page_types", { id, name: id, min_plan_id: "pro" });
  await ins("dashboard_page_types", { id: "mmm", name: "MMM", min_plan_id: "avancado" });
  // as cinco vagas, como o `npm run db:catalog` grava a partir de PAGES (a migration só insere num banco que já tem os planos)
  for (const id of CUSTOM_PAGE_IDS) await ins("dashboard_page_types", { id, name: "Página personalizada", min_plan_id: "avancado" });

  editor = await createUser(db, "edita@exemplo.com");
  viewer = await createUser(db, "ve@exemplo.com");
  const sub = { provider: "mock", status: "active", interval: "month", accounts_quantity: 1, current_period_start: "2026-11-01T00:00:00Z", current_period_end: "2026-12-01T00:00:00Z" };
  const make = async (slug: string, plan: string) => {
    const w = await ins("workspaces", { name: slug, slug, created_by: editor });
    // a assinatura antes dos membros: o limite de pessoas vem do plano
    await ins("subscriptions", { workspace_id: w.id, plan_id: plan, ...sub });
    await ins("workspace_members", { workspace_id: w.id, user_id: editor, role: "owner" });
    await ins("workspace_members", { workspace_id: w.id, user_id: viewer, role: "viewer" });
    const d = await ins("dashboards", { workspace_id: w.id, template_id: "t1", name: "Dash", client_name: "Cliente", created_by: editor });
    for (const [i, id] of BASE.entries()) await ins("dashboard_pages", { workspace_id: w.id, dashboard_id: d.id, page_type_id: id, position: i });
    return { ws: w.id as string, dash: d.id as string };
  };
  dashPro = (await make("w-paginas-pro", "pro")).dash;
  ({ ws: wsAdv, dash: dashAdv } = await make("w-paginas-adv", "avancado"));
}, 120_000);

describe("ocultar página", () => {
  it("vale no Padrão: a página fica no dashboard, marcada, e volta quando mostram de novo", async () => {
    await as(editor, async (q) => {
      await setPages(q, dashPro, BASE, ["funil"]);
      expect(await pagesOf(q, dashPro)).toEqual([
        { page_type_id: "visao-geral", position: 0, hidden: false, title: null },
        { page_type_id: "campanhas", position: 1, hidden: false, title: null },
        { page_type_id: "funil", position: 2, hidden: true, title: null },
      ]);
      await setPages(q, dashPro, BASE, []);
      expect((await pagesOf(q, dashPro)).map((p) => p.hidden)).toEqual([false, false, false]);
    });
  });

  it("troca a ordem junto, sem repetir posição", async () => {
    await as(editor, async (q) => {
      await setPages(q, dashPro, ["funil", "visao-geral", "campanhas"], ["campanhas"]);
      await q(`set constraints all immediate`);
      expect((await pagesOf(q, dashPro)).map((p) => `${p.page_type_id}${p.hidden ? "*" : ""}`)).toEqual(["funil", "visao-geral", "campanhas*"]);
    });
  });

  it("sempre sobra uma página visível", async () => {
    await as(editor, async (q) => {
      await expect(setPages(q, dashPro, BASE, BASE)).rejects.toThrow(/dashboard:no_visible_page/);
    });
  });

  it("lista vazia ou com página repetida é recusada", async () => {
    await as(editor, async (q) => {
      await expect(setPages(q, dashPro, [])).rejects.toThrow(/dashboard:no_pages/);
    });
    await as(editor, async (q) => {
      await expect(setPages(q, dashPro, ["funil", "funil"])).rejects.toThrow(/dashboard:duplicate_page/);
    });
  });

  it("quem só visualiza não oculta nem tira página", async () => {
    // para quem só visualiza, a função nem acha o dashboard (as políticas escondem dele)
    await as(viewer, async (q) => {
      await expect(setPages(q, dashPro, ["visao-geral", "campanhas"], ["campanhas"])).rejects.toThrow(/dashboard:not_found/);
    });
    // direto na tabela, as políticas não deixam gravar: nada muda
    await db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`, [viewer]);
      await tx.exec("set local role authenticated");
      await tx.query(`update public.dashboard_pages set hidden = true where dashboard_id = $1`, [dashPro]);
      await tx.query(`delete from public.dashboard_pages where dashboard_id = $1`, [dashPro]);
      await tx.exec("reset role");
      const rows = (await tx.query<Row>(`select page_type_id, hidden from public.dashboard_pages where dashboard_id = $1 order by position`, [dashPro])).rows;
      expect(rows.map((p) => `${p.page_type_id}${p.hidden ? "*" : ""}`)).toEqual(BASE);
      await tx.rollback();
    });
  });

  it("quem chama só com as páginas (como antes) continua trocando a lista", async () => {
    await as(editor, async (q) => {
      await q(`select public.set_dashboard_pages($1, $2::text[])`, [dashPro, ["campanhas", "visao-geral"]]);
      expect(await pagesOf(q, dashPro)).toEqual([
        { page_type_id: "campanhas", position: 0, hidden: false, title: null },
        { page_type_id: "visao-geral", position: 1, hidden: false, title: null },
      ]);
    });
  });
});

describe("página personalizada", () => {
  it("no Avançado entra com o nome dado (sem espaços nas pontas)", async () => {
    await as(editor, async (q) => {
      await setPages(q, dashAdv, [...BASE, "personalizada-1"], [], { "personalizada-1": "  Resumo do mês " });
      expect((await pagesOf(q, dashAdv)).at(-1)).toEqual({ page_type_id: "personalizada-1", position: 3, hidden: false, title: "Resumo do mês" });
    });
  });

  it("no Padrão o banco recusa (regra do plano), e o resto da lista não muda", async () => {
    await as(editor, async (q) => {
      await expect(setPages(q, dashPro, [...BASE, "personalizada-1"], [], { "personalizada-1": "Resumo" })).rejects.toThrow(/plan:page/);
    });
    const rows = (await db.query<Row>(`select page_type_id from public.dashboard_pages where dashboard_id = $1 order by position`, [dashPro])).rows;
    expect(rows.map((r) => r.page_type_id)).toEqual(BASE);
  });

  it("precisa de nome, de até 40 caracteres", async () => {
    await as(editor, async (q) => {
      await expect(setPages(q, dashAdv, [...BASE, "personalizada-1"])).rejects.toThrow(/dashboard:page_title/);
    });
    await as(editor, async (q) => {
      await expect(setPages(q, dashAdv, [...BASE, "personalizada-1"], [], { "personalizada-1": "   " })).rejects.toThrow(/dashboard:page_title/);
    });
    await as(editor, async (q) => {
      await expect(setPages(q, dashAdv, [...BASE, "personalizada-1"], [], { "personalizada-1": "x".repeat(CUSTOM_PAGE_NAME_MAX + 1) })).rejects.toThrow(/dashboard_pages_title_check/);
    });
    await as(editor, async (q) => {
      await setPages(q, dashAdv, [...BASE, "personalizada-1"], [], { "personalizada-1": "x".repeat(CUSTOM_PAGE_NAME_MAX) });
      expect((await pagesOf(q, dashAdv)).at(-1)?.title).toHaveLength(CUSTOM_PAGE_NAME_MAX);
    });
  });

  it("renomeia com o nome novo e guarda o nome quando ele não vem", async () => {
    await as(editor, async (q) => {
      await setPages(q, dashAdv, [...BASE, "personalizada-1"], [], { "personalizada-1": "Resumo" });
      await setPages(q, dashAdv, ["personalizada-1", ...BASE], ["personalizada-1"]);
      expect((await pagesOf(q, dashAdv))[0]).toEqual({ page_type_id: "personalizada-1", position: 0, hidden: true, title: "Resumo" });
      await setPages(q, dashAdv, ["personalizada-1", ...BASE], [], { "personalizada-1": "Fechamento" });
      expect((await pagesOf(q, dashAdv))[0]).toEqual({ page_type_id: "personalizada-1", position: 0, hidden: false, title: "Fechamento" });
    });
  });

  it("só a página personalizada tem nome próprio", async () => {
    await as(editor, async (q) => {
      await expect(q(`update public.dashboard_pages set title = 'Outro nome' where dashboard_id = $1 and page_type_id = 'funil'`, [dashAdv])).rejects.toThrow(/dashboard_pages_title_custom_only/);
    });
    // o nome de uma página comum mandado por engano é ignorado
    await as(editor, async (q) => {
      await setPages(q, dashAdv, BASE, [], { funil: "Outro nome" });
      expect((await pagesOf(q, dashAdv)).map((p) => p.title)).toEqual([null, null, null]);
    });
  });

  it("cabem cinco por dashboard (as cinco vagas); a sexta não existe", async () => {
    await as(editor, async (q) => {
      const titles = Object.fromEntries(CUSTOM_PAGE_IDS.map((id, i) => [id, `Página ${i + 1}`]));
      await setPages(q, dashAdv, [...BASE, ...CUSTOM_PAGE_IDS], [], titles);
      expect((await pagesOf(q, dashAdv)).filter((p) => p.title).map((p) => p.title)).toEqual(["Página 1", "Página 2", "Página 3", "Página 4", "Página 5"]);
      await expect(setPages(q, dashAdv, [...BASE, ...CUSTOM_PAGE_IDS, "personalizada-6"], [], { ...titles, "personalizada-6": "Sexta" })).rejects.toThrow(/foreign key|dashboard_pages_page_type_id_fkey/);
    });
  });

  it("tirada da lista, a página some do banco", async () => {
    await as(editor, async (q) => {
      await setPages(q, dashAdv, [...BASE, "personalizada-1"], [], { "personalizada-1": "Resumo" });
      await setPages(q, dashAdv, BASE);
      expect((await pagesOf(q, dashAdv)).map((p) => p.page_type_id)).toEqual(BASE);
    });
  });
});

describe("depois de baixar de plano", () => {
  it("as páginas que já estavam ficam (ordem, ocultar e nome), e página personalizada nova é recusada", async () => {
    await db.transaction(async (tx) => {
      // no Avançado: uma página do plano e uma personalizada
      await tx.query(`insert into public.dashboard_pages (workspace_id, dashboard_id, page_type_id, position) values ($1, $2, 'mmm', 3)`, [wsAdv, dashAdv]);
      await tx.query(`insert into public.dashboard_pages (workspace_id, dashboard_id, page_type_id, position, title) values ($1, $2, 'personalizada-1', 4, 'Resumo')`, [wsAdv, dashAdv]);
      // o workspace baixa para o Padrão
      await tx.query(`update public.subscriptions set plan_id = 'pro' where workspace_id = $1`, [wsAdv]);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`, [editor]);
      await tx.exec("set local role authenticated");
      const q: Q = async <T>(sql: string, params: unknown[] = []) => (await tx.query<T>(sql, params)).rows;

      const all = ["personalizada-1", "mmm", ...BASE];
      await setPages(q, dashAdv, all, ["mmm"], { "personalizada-1": "Resumo do trimestre" });
      expect((await pagesOf(q, dashAdv)).slice(0, 2)).toEqual([
        { page_type_id: "personalizada-1", position: 0, hidden: false, title: "Resumo do trimestre" },
        { page_type_id: "mmm", position: 1, hidden: true, title: null },
      ]);
      await tx.exec("savepoint antes");
      await expect(setPages(q, dashAdv, [...all, "personalizada-2"], [], { "personalizada-2": "Outra" })).rejects.toThrow(/plan:page/);
      await tx.exec("rollback to savepoint antes");
      // tirada, a página do plano de cima não volta
      await setPages(q, dashAdv, ["personalizada-1", ...BASE]);
      await tx.exec("savepoint depois");
      await expect(setPages(q, dashAdv, all)).rejects.toThrow(/plan:page/);
      await tx.rollback();
    });
  });
});
