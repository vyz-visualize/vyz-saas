import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Supabase falso: nenhuma inscrição encontrada, só registra leituras.
vi.mock("@/server/supabase/admin", () => ({
  createAdminSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null }),
          not: async () => ({ data: [] }),
        }),
      }),
      insert: async () => ({ error: null }),
      update: () => ({ eq: async () => ({ error: null }), in: async () => ({ error: null }) }),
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
};

const BODY = JSON.stringify({ entry: [] });

function req(secret: string | null) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (secret) headers["x-hub-signature-256"] = `sha256=${createHmac("sha256", secret).update(BODY, "utf8").digest("hex")}`;
  return new Request("http://localhost/api/webhooks/whatsapp", { method: "POST", headers, body: BODY });
}

async function load(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries({ ...BASE_ENV, ...env })) vi.stubEnv(k, v);
  return (await import("./route")).POST;
}

afterEach(() => vi.unstubAllEnvs());

describe("webhook WhatsApp: assinatura", () => {
  it("aceita assinatura feita com WHATSAPP_APP_SECRET", async () => {
    const POST = await load({ WHATSAPP_APP_SECRET: "segredo-wa", META_APP_SECRET: "segredo-meta" });
    expect((await POST(req("segredo-wa"))).status).toBe(200);
    expect((await POST(req("segredo-meta"))).status).toBe(401);
  });

  it("sem WHATSAPP_APP_SECRET, usa META_APP_SECRET", async () => {
    const POST = await load({ META_APP_SECRET: "segredo-meta" });
    expect((await POST(req("segredo-meta"))).status).toBe(200);
    expect((await POST(req("outro"))).status).toBe(401);
    expect((await POST(req(null))).status).toBe(401);
  });

  it("sem nenhum segredo, recusa", async () => {
    const POST = await load({});
    expect((await POST(req("qualquer"))).status).toBe(401);
  });
});
