import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./fake-db.test-helper";

vi.mock("server-only", () => ({}));

const sent: { phone: string; template: string; params: string[] }[] = [];

vi.mock("@/server/whatsapp/client", () => ({
  sendTemplate: vi.fn(async (phone: string, template: string, params: string[]) => {
    sent.push({ phone, template, params });
    return { status: "simulado", providerMessageId: "wamid." + sent.length, body: params.join(" | "), template, error: null };
  }),
  sendText: vi.fn(async () => ({ status: "simulado", providerMessageId: null, body: "", template: null, error: null })),
}));

vi.mock("@/server/security/rate-limit", () => ({ hitRateLimit: vi.fn(async () => true) }));
vi.mock("@/server/history/log", () => ({ logActivity: vi.fn(async () => {}) }));
vi.mock("@/server/http/request", () => ({ appOrigin: vi.fn(async () => "https://www.vyzualize.com.br") }));
vi.mock("@/server/insights/load", () => ({
  userProjectIds: vi.fn(async () => null),
  loadWorkspaceInsights: vi.fn(async () => ({
    insights: [],
    pulse: [
      {
        spend: 1000,
        prevSpend: 800,
        conversions: 20,
        prevConversions: 10,
        conversionValue: 5000,
        prevConversionValue: 4000,
        currency: "BRL",
        mixedCurrency: false,
      },
    ],
  })),
}));

const WS = "00000000-0000-4000-8000-000000000001";
const USER = "00000000-0000-4000-8000-0000000000aa";
const PA = "00000000-0000-4000-8000-0000000000a1";
const PB = "00000000-0000-4000-8000-0000000000b2";
const PHONE = "(71) 99999-0000";
const PHONE_E164 = "+5571999990000";

function session(tier: string) {
  return {
    user: { id: USER },
    workspace: { id: WS },
    role: "admin",
    access: { hasAccess: true, tier, entitlements: { whatsappReports: true } },
  } as unknown as Parameters<typeof import("./recipients").createWorkspaceRecipient>[1];
}

function seed() {
  return new FakeDb({
    projects: [
      { id: PA, workspace_id: WS, name: "Loja da Ana" },
      { id: PB, workspace_id: WS, name: "Clínica Vida" },
    ],
    dashboards: [],
    whatsapp_recipients: [],
    whatsapp_subscriptions: [],
    whatsapp_verification_codes: [],
    whatsapp_messages: [],
    whatsapp_recipient_events: [],
    workspaces: [{ id: WS, name: "Agência" }],
    ad_accounts: [],
  });
}

const BASE_ENV = {
  NODE_ENV: "test",
  NEXT_PUBLIC_SUPABASE_URL: "https://exemplo.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "chave-publica-de-teste-123456",
  SUPABASE_SERVICE_ROLE_KEY: "chave-servico-de-teste-123456",
};

async function loadRecipients() {
  vi.resetModules();
  for (const [k, v] of Object.entries(BASE_ENV)) vi.stubEnv(k, v);
  return import("./recipients");
}

beforeEach(() => {
  sent.length = 0;
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const input = (projectIds: string[], extra: Record<string, unknown> = {}) => ({
  kind: "client" as const,
  name: "Ana",
  phone: PHONE,
  scope: "projects" as const,
  projectIds,
  dashboardIds: [],
  consentDeclared: true,
  ...extra,
});

describe("cadastro de destinatários por espaço", () => {
  it("mesmo telefone em 2 espaços marcados gera 2 cadastros e envia um único código", async () => {
    const mod = await loadRecipients();
    const db = seed();
    const res = await mod.createWorkspaceRecipient(db as never, session("avancado"), input([PA, PB]), "web");
    expect(res.created).toBe(2);
    expect(res.recipients.map((r) => r.projectId).sort()).toEqual([PA, PB].sort());
    expect(db.rows("whatsapp_recipients")).toHaveLength(2);
    expect(sent.filter((s) => s.template === "codigo" || s.template.includes("codigo"))).toHaveLength(1);
    expect(res.codeSent).toBe(true);
  });

  it("recusa o mesmo telefone duas vezes no mesmo espaço", async () => {
    const mod = await loadRecipients();
    const db = seed();
    await mod.createWorkspaceRecipient(db as never, session("avancado"), input([PA]), "web");
    await expect(mod.createWorkspaceRecipient(db as never, session("avancado"), input([PA]), "web")).rejects.toThrow(
      "já está cadastrado neste espaço",
    );
    const ok = await mod.createWorkspaceRecipient(db as never, session("avancado"), input([PB]), "web");
    expect(ok.created).toBe(1);
  });

  it("telefone já confirmado em outro espaço da organização entra ativo sem novo código e registra o reaproveitamento", async () => {
    const mod = await loadRecipients();
    const db = seed();
    db.rows("whatsapp_recipients").push({
      id: "00000000-0000-4000-8000-00000000aaa1",
      workspace_id: WS,
      kind: "client",
      name: "Ana",
      phone: PHONE_E164,
      scope: "projects",
      project_id: PA,
      project_ids: [PA],
      dashboard_ids: [],
      reports: ["semanal"],
      blocks: ["investimento"],
      status: "active",
      verified_at: "2026-12-28T10:00:00Z",
      opted_in_at: "2026-12-28T10:00:00Z",
      opt_in_source: "whatsapp",
      opted_out_at: null,
      paused: false,
      welcome_sent_at: "2026-12-28T10:00:00Z",
    });
    const res = await mod.createWorkspaceRecipient(db as never, session("avancado"), input([PB], { reports: ["semanal"] }), "web");
    expect(res.recipient.status).toBe("active");
    expect(res.codeSent).toBe(false);
    expect(sent.filter((s) => s.params.length === 1 && /^\d{6}$/.test(s.params[0]))).toHaveLength(0);
    const ev = db.rows("whatsapp_recipient_events").find((e) => e.event_type === "opt_in" && e.recipient_id === res.recipient.id);
    expect(ev?.details).toMatchObject({ reused_from_recipient_id: "00000000-0000-4000-8000-00000000aaa1" });
  });

  it("telefone que respondeu PARAR na organização fica bloqueado até responder VOLTAR", async () => {
    const mod = await loadRecipients();
    const db = seed();
    db.rows("whatsapp_recipients").push({
      id: "00000000-0000-4000-8000-00000000aaa2",
      workspace_id: WS,
      kind: "client",
      name: "Ana",
      phone: PHONE_E164,
      scope: "projects",
      project_id: PA,
      project_ids: [PA],
      dashboard_ids: [],
      reports: ["semanal"],
      blocks: ["investimento"],
      status: "active",
      verified_at: "2026-12-28T10:00:00Z",
      opted_out_at: "2026-12-28T12:00:00Z",
      opt_out_reason: "PARAR",
      paused: false,
    });
    const res = await mod.createWorkspaceRecipient(db as never, session("avancado"), input([PB]), "web");
    expect(res.recipient.status).toBe("declined");
    expect(res.recipient.optedOutAt).toBeTruthy();
    expect(res.codeSent).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("Básico: 1 cadastro no total; o mesmo telefone em outro espaço é bloqueado", async () => {
    const mod = await loadRecipients();
    const db = seed();
    await mod.createWorkspaceRecipient(db as never, session("base"), input([PA]), "web");
    await expect(mod.createWorkspaceRecipient(db as never, session("base"), input([PB]), "web")).rejects.toThrow(/Básico/);
    const db2 = seed();
    await expect(mod.createWorkspaceRecipient(db2 as never, session("base"), input([PA, PB]), "web")).rejects.toThrow(/Básico/);
    expect(db2.rows("whatsapp_recipients")).toHaveLength(0);
  });

  it("Padrão: 1 por espaço, mesmo telefone pode estar em espaços diferentes", async () => {
    const mod = await loadRecipients();
    const db = seed();
    const res = await mod.createWorkspaceRecipient(db as never, session("pro"), input([PA, PB]), "web");
    expect(res.created).toBe(2);
    await expect(
      mod.createWorkspaceRecipient(db as never, session("pro"), input([PA], { phone: "(71) 98888-0000" }), "web"),
    ).rejects.toThrow(/por espaço/);
  });
});

describe("código respondido com vários cadastros pendentes", () => {
  it("ativa o cadastro dono do código e os outros pendentes do mesmo telefone na mesma organização", async () => {
    const mod = await loadRecipients();
    const db = seed();
    const res = await mod.createWorkspaceRecipient(db as never, session("avancado"), input([PA, PB], { reports: ["semanal"] }), "web");
    expect(res.created).toBe(2);
    const codeRow = db.rows("whatsapp_verification_codes")[0];
    const owner = codeRow.recipient_id as string;
    // recupera o código pelo log simulado não é possível (mascarado); recalcula via hash comparando
    let code = "";
    for (let i = 0; i < 1_000_000; i++) {
      const c = String(i).padStart(6, "0");
      if (mod.hashRecipientCode(owner, c) === codeRow.code_hash) {
        code = c;
        break;
      }
    }
    expect(code).toHaveLength(6);
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await mod.verifyRecipientCodeFromWebhook(db as never, PHONE_E164, wrong)).toHaveLength(0);
    // tentativa errada contada uma vez em cada código pendente existente
    expect(db.rows("whatsapp_verification_codes")[0].attempts).toBe(1);

    const activated = await mod.verifyRecipientCodeFromWebhook(db as never, PHONE_E164, code);
    expect(activated).toHaveLength(1);
    const rows = db.rows("whatsapp_recipients");
    expect(rows.every((r) => r.status === "active" && r.verified_at)).toBe(true);
    const sibling = rows.find((r) => r.id !== owner)!;
    const ev = db.rows("whatsapp_recipient_events").find((e) => e.event_type === "opt_in" && e.recipient_id === sibling.id);
    expect(ev?.details).toMatchObject({ reused_from_recipient_id: owner });
  });
});

describe("envio separado por espaço", () => {
  it("o mesmo telefone em 2 espaços recebe 2 mensagens, cada uma com o nome do seu espaço e log por cadastro", async () => {
    const mod = await loadRecipients();
    const db = seed();
    const mk = (id: string, pid: string) => ({
      id,
      workspace_id: WS,
      kind: "client",
      name: "Ana",
      phone: PHONE_E164,
      scope: "projects",
      project_id: pid,
      project_ids: [pid],
      dashboard_ids: [],
      reports: ["semanal"],
      blocks: ["investimento", "conversoes"],
      status: "active",
      verified_at: "2026-12-28T10:00:00Z",
      opted_out_at: null,
      paused: false,
    });
    const a = mk("00000000-0000-4000-8000-00000000ccc1", PA);
    const b = mk("00000000-0000-4000-8000-00000000ccc2", PB);
    db.rows("whatsapp_recipients").push(a, b);
    const { ReportContext } = await import("./service");
    const ctx = new ReportContext(db as never);
    await mod.sendRecipientReport(ctx, a as never, "semanal", "cron_weekly", null, "cron");
    await mod.sendRecipientReport(ctx, b as never, "semanal", "cron_weekly", null, "cron");
    expect(sent).toHaveLength(2);
    expect(sent[0].phone).toBe(PHONE_E164);
    expect(sent[1].phone).toBe(PHONE_E164);
    expect(sent[0].params.join(" ")).toContain("Loja da Ana");
    expect(sent[0].params.join(" ")).not.toContain("Clínica Vida");
    expect(sent[1].params.join(" ")).toContain("Clínica Vida");
    const logs = db.rows("whatsapp_messages").filter((m) => m.kind === "semanal");
    expect(logs.map((m) => m.recipient_id).sort()).toEqual([a.id, b.id].sort());
    expect(logs.map((m) => (m.project_ids as string[])[0]).sort()).toEqual([PA, PB].sort());
    expect(logs.every((m) => m.workspace_id === WS)).toBe(true);
  });
});
