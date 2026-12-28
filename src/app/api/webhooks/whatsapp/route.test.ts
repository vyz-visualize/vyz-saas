import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Estado controlável do banco falso para testar statuses, código 6 dígitos e PARAR/VOLTAR em recipients
const dbCalls: { table: string; op: string; payload?: unknown }[] = [];
const mockState = {
  messageRow: null as null | { id: string; status: string; recipient_id: string | null; workspace_id: string | null; phone: string | null },
  subscriptions: [] as { id: string; workspace_id: string; opted_out_at: string | null }[],
  recipients: [] as { id: string; workspace_id: string; status: string; verified_at: string | null; opted_out_at: string | null }[],
};

const verifyWebhookCodeMock = vi.fn(async () => [{ id: "rec-1" }]);

vi.mock("@/server/whatsapp/recipients", async (orig) => {
  const actual = await orig<typeof import("@/server/whatsapp/recipients")>();
  return {
    ...actual,
    verifyRecipientCodeFromWebhook: verifyWebhookCodeMock,
  };
});

vi.mock("@/server/supabase/admin", () => ({
  createAdminSupabase: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: table === "whatsapp_messages" ? mockState.messageRow : null }),
          not: async () => ({ data: table === "whatsapp_subscriptions" ? mockState.subscriptions : [] }),
          then: (resolve: (v: { data: unknown }) => void) =>
            resolve({ data: table === "whatsapp_recipients" ? mockState.recipients : [] }),
        }),
      }),
      insert: async (payload: unknown) => {
        dbCalls.push({ table, op: "insert", payload });
        return { error: null };
      },
      update: (payload: unknown) => ({
        eq: async () => {
          dbCalls.push({ table, op: "update_eq", payload });
          return { error: null };
        },
        in: async () => {
          dbCalls.push({ table, op: "update_in", payload });
          return { error: null };
        },
      }),
    }),
  }),
}));

const BASE_ENV = {
  NODE_ENV: "test",
  NEXT_PUBLIC_SUPABASE_URL: "https://exemplo.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "chave-publica-de-teste-123456",
  SUPABASE_SERVICE_ROLE_KEY: "chave-servico-de-teste-123456",
  WHATSAPP_APP_SECRET: "",
  META_APP_SECRET: "",
  WHATSAPP_PHONE_NUMBER_ID: "",
  WHATSAPP_ACCESS_TOKEN: "",
};

function signedReq(bodyObj: unknown, secret: string | null) {
  const raw = JSON.stringify(bodyObj);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (secret) headers["x-hub-signature-256"] = `sha256=${createHmac("sha256", secret).update(raw, "utf8").digest("hex")}`;
  return new Request("http://localhost/api/webhooks/whatsapp", { method: "POST", headers, body: raw });
}

async function load(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries({ ...BASE_ENV, ...env })) vi.stubEnv(k, v);
  return (await import("./route")).POST;
}

beforeEach(() => {
  dbCalls.length = 0;
  mockState.messageRow = null;
  mockState.subscriptions = [];
  mockState.recipients = [];
  verifyWebhookCodeMock.mockClear();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("webhook WhatsApp: assinatura", () => {
  it("aceita assinatura feita com WHATSAPP_APP_SECRET", async () => {
    const POST = await load({ WHATSAPP_APP_SECRET: "segredo-wa", META_APP_SECRET: "segredo-meta" });
    expect((await POST(signedReq({ entry: [] }, "segredo-wa"))).status).toBe(200);
    expect((await POST(signedReq({ entry: [] }, "segredo-meta"))).status).toBe(401);
  });

  it("sem WHATSAPP_APP_SECRET, usa META_APP_SECRET", async () => {
    const POST = await load({ META_APP_SECRET: "segredo-meta" });
    expect((await POST(signedReq({ entry: [] }, "segredo-meta"))).status).toBe(200);
    expect((await POST(signedReq({ entry: [] }, "outro"))).status).toBe(401);
    expect((await POST(signedReq({ entry: [] }, null))).status).toBe(401);
  });

  it("sem nenhum segredo, recusa", async () => {
    const POST = await load({});
    expect((await POST(signedReq({ entry: [] }, "qualquer"))).status).toBe(401);
  });
});

describe("webhook WhatsApp: destinatários, entrega e PARAR/VOLTAR", () => {
  it("atualiza status de entrega (delivered/read/failed) em whatsapp_messages, whatsapp_recipients e grava delivery_updated", async () => {
    mockState.messageRow = { id: "msg-1", status: "sent", recipient_id: "rec-1", workspace_id: "ws-1", phone: "+5571999999999" };
    const POST = await load({ WHATSAPP_APP_SECRET: "segredo" });
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  { id: "wamid.1", status: "failed", errors: [{ code: 131026, title: "Undeliverable" }] },
                ],
              },
            },
          ],
        },
      ],
    };
    const res = await POST(signedReq(payload, "segredo"));
    expect(res.status).toBe(200);

    const msgUpdate = dbCalls.find((c) => c.table === "whatsapp_messages" && c.op === "update_eq");
    expect(msgUpdate?.payload).toMatchObject({
      status: "failed",
      delivery_status: "failed",
      error: "131026 Undeliverable",
      error_code: "131026",
    });

    const recUpdate = dbCalls.find((c) => c.table === "whatsapp_recipients" && c.op === "update_eq");
    expect(recUpdate?.payload).toMatchObject({
      last_sent_status: "failed",
      last_error: "131026 Undeliverable",
    });

    const eventInsert = dbCalls.find((c) => c.table === "whatsapp_recipient_events" && c.op === "insert");
    expect(eventInsert?.payload).toMatchObject({
      workspace_id: "ws-1",
      recipient_id: "rec-1",
      event_type: "delivery_updated",
      source: "webhook",
    });
  });

  it("confirma código de 6 dígitos respondido no WhatsApp para destinatário pendente", async () => {
    mockState.recipients = [{ id: "rec-1", workspace_id: "ws-1", status: "pending", verified_at: null, opted_out_at: null }];
    const POST = await load({ WHATSAPP_APP_SECRET: "segredo" });
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [{ id: "wamid.in1", from: "5571988887777", type: "text", text: { body: "482913" } }],
              },
            },
          ],
        },
      ],
    };
    const res = await POST(signedReq(payload, "segredo"));
    expect(res.status).toBe(200);
    expect(verifyWebhookCodeMock).toHaveBeenCalledWith(expect.anything(), "+5571988887777", "482913");
  });

  it("PARAR atua em whatsapp_recipients e grava opt_out na trilha de auditoria", async () => {
    mockState.recipients = [{ id: "rec-1", workspace_id: "ws-1", status: "active", verified_at: "2026-12-28T10:00:00Z", opted_out_at: null }];
    const POST = await load({ WHATSAPP_APP_SECRET: "segredo" });
    const payload = {
      entry: [{ changes: [{ value: { messages: [{ id: "wamid.in2", from: "5571988887777", type: "text", text: { body: "PARAR" } }] } }] }],
    };
    const res = await POST(signedReq(payload, "segredo"));
    expect(res.status).toBe(200);

    const recStop = dbCalls.find((c) => c.table === "whatsapp_recipients" && c.op === "update_in");
    expect(recStop?.payload).toMatchObject({ opt_out_reason: "PARAR" });

    const optOutEvent = dbCalls.find(
      (c) => c.table === "whatsapp_recipient_events" && (c.payload as { event_type?: string })?.event_type === "opt_out",
    );
    expect(optOutEvent).toBeDefined();
  });

  it("VOLTAR reativa whatsapp_recipients verificados e grava resumed na trilha de auditoria", async () => {
    mockState.recipients = [
      { id: "rec-1", workspace_id: "ws-1", status: "active", verified_at: "2026-12-28T10:00:00Z", opted_out_at: "2026-12-28T12:00:00Z" },
    ];
    const POST = await load({ WHATSAPP_APP_SECRET: "segredo" });
    const payload = {
      entry: [{ changes: [{ value: { messages: [{ id: "wamid.in3", from: "5571988887777", type: "text", text: { body: "VOLTAR" } }] } }] }],
    };
    const res = await POST(signedReq(payload, "segredo"));
    expect(res.status).toBe(200);

    const recResume = dbCalls.find((c) => c.table === "whatsapp_recipients" && c.op === "update_in");
    expect(recResume?.payload).toMatchObject({ status: "active", opted_out_at: null, opt_in_source: "whatsapp" });

    const resumedEvent = dbCalls.find(
      (c) => c.table === "whatsapp_recipient_events" && (c.payload as { event_type?: string })?.event_type === "resumed",
    );
    expect(resumedEvent).toBeDefined();
  });
});
