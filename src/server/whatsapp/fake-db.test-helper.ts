import { randomUUID } from "node:crypto";

// Banco falso em memória (subconjunto do supabase-js) para testar o fluxo de
// destinatários do WhatsApp sem tocar em banco real.

type Row = Record<string, unknown>;
type Filter = (r: Row) => boolean;

export class FakeDb {
  tables: Record<string, Row[]> = {};
  rpcCalls: { name: string; args: Record<string, unknown> }[] = [];

  constructor(seed: Record<string, Row[]> = {}) {
    for (const [k, v] of Object.entries(seed)) this.tables[k] = v.map((r) => ({ ...r }));
  }

  rows(table: string): Row[] {
    return (this.tables[table] ??= []);
  }

  from(table: string) {
    return new Query(this, table);
  }

  async rpc(name: string, args: Record<string, unknown>) {
    this.rpcCalls.push({ name, args });
    if (name === "whatsapp_recipient_code_consume") {
      const row = this.rows("whatsapp_verification_codes").find((r) => r.id === args.p_code_id);
      if (!row || row.consumed_at) return { data: -1, error: null };
      if (args.p_matched) {
        row.consumed_at = new Date().toISOString();
        return { data: 0, error: null };
      }
      row.attempts = ((row.attempts as number) ?? 0) + 1;
      return { data: row.attempts, error: null };
    }
    return { data: null, error: null };
  }
}

class Query implements PromiseLike<{ data: unknown; error: unknown; count?: number | null }> {
  private filters: Filter[] = [];
  private op: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private orderBy: { col: string; asc: boolean } | null = null;
  private limitN: number | null = null;
  private mode: "many" | "single" | "maybe" = "many";
  private head = false;
  private wantCount = false;
  private returning = false;

  constructor(
    private db: FakeDb,
    private table: string,
  ) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op !== "select") this.returning = true;
    if (opts?.head) this.head = true;
    if (opts?.count) this.wantCount = true;
    return this;
  }
  insert(payload: Row | Row[]) {
    this.op = "insert";
    this.payload = payload;
    return this;
  }
  update(payload: Row) {
    this.op = "update";
    this.payload = payload;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, v: unknown) {
    this.filters.push((r) => r[col] === v);
    return this;
  }
  neq(col: string, v: unknown) {
    this.filters.push((r) => r[col] !== v);
    return this;
  }
  in(col: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[col]));
    return this;
  }
  is(col: string, v: unknown) {
    this.filters.push((r) => (v === null ? r[col] === null || r[col] === undefined : r[col] === v));
    return this;
  }
  not(col: string, operator: string, v: unknown) {
    if (operator === "is" && v === null) this.filters.push((r) => r[col] !== null && r[col] !== undefined);
    else this.filters.push((r) => r[col] !== v);
    return this;
  }
  lt(col: string, v: string) {
    this.filters.push((r) => String(r[col]) < v);
    return this;
  }
  gte(col: string, v: string) {
    this.filters.push((r) => String(r[col]) >= v);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, asc: opts?.ascending ?? true };
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  maybeSingle() {
    this.mode = "maybe";
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }

  private matches(r: Row) {
    return this.filters.every((f) => f(r));
  }

  private uniqueViolation(row: Row): boolean {
    if (this.table !== "whatsapp_recipients") return false;
    const all = this.db.rows(this.table).filter((r) => r.id !== row.id);
    if (row.project_id) {
      return all.some((r) => r.workspace_id === row.workspace_id && r.project_id === row.project_id && r.phone === row.phone);
    }
    if (row.scope === "organization") {
      return all.some((r) => r.workspace_id === row.workspace_id && r.scope === "organization" && r.phone === row.phone);
    }
    return false;
  }

  private run(): { data: unknown; error: unknown; count?: number | null } {
    const table = this.db.rows(this.table);
    let result: Row[] = [];
    if (this.op === "select") {
      result = table.filter((r) => this.matches(r));
    } else if (this.op === "insert") {
      const items: Row[] = (Array.isArray(this.payload) ? this.payload : [this.payload!]).map((p) => ({
        id: randomUUID(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        project_ids: [],
        dashboard_ids: [],
        paused: false,
        status: "pending",
        verified_at: null,
        opted_out_at: null,
        welcome_sent_at: null,
        attempts: 0,
        consumed_at: null,
        ...p,
      }));
      // simula o gatilho de coerência do espaço
      if (this.table === "whatsapp_recipients") {
        for (const it of items) {
          if (it.scope === "organization") it.project_id = null;
          else if (it.scope === "projects" && !it.project_id) it.project_id = (it.project_ids as string[])[0] ?? null;
        }
      }
      for (const it of items) {
        if (this.uniqueViolation(it)) return { data: null, error: { code: "23505", message: "duplicate key" } };
      }
      table.push(...items);
      result = items;
    } else if (this.op === "update") {
      const targets = table.filter((r) => this.matches(r));
      for (const t of targets) {
        const next = { ...t, ...(this.payload as Row) };
        if (this.table === "whatsapp_recipients") {
          if (next.scope === "organization") next.project_id = null;
          else if (next.scope === "projects" && Array.isArray(next.project_ids) && next.project_ids.length === 1) next.project_id = next.project_ids[0];
        }
        if (this.uniqueViolation(next)) return { data: null, error: { code: "23505", message: "duplicate key" } };
        Object.assign(t, next);
      }
      result = targets;
    } else if (this.op === "delete") {
      const keep = table.filter((r) => !this.matches(r));
      result = table.filter((r) => this.matches(r));
      this.db.tables[this.table] = keep;
    }

    if (this.orderBy) {
      const { col, asc } = this.orderBy;
      result = [...result].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    if (this.limitN !== null) result = result.slice(0, this.limitN);
    const count = this.wantCount ? result.length : undefined;
    if (this.head) return { data: null, error: null, count };
    const copies = result.map((r) => ({ ...r }));
    if (this.op !== "select" && !this.returning) return { data: null, error: null };
    if (this.mode === "single") {
      if (copies.length !== 1) return { data: null, error: { code: "PGRST116", message: "not single" } };
      return { data: copies[0], error: null };
    }
    if (this.mode === "maybe") return { data: copies[0] ?? null, error: null };
    return { data: copies, error: null, count };
  }

  then<T1 = { data: unknown; error: unknown }, T2 = never>(
    onfulfilled?: ((v: { data: unknown; error: unknown; count?: number | null }) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve()
      .then(() => this.run())
      .then(onfulfilled, onrejected);
  }
}
