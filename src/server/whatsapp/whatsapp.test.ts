import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptPortalToken, encryptPortalToken } from "./crypto";
import { isValidSignature, signBody } from "./signature";
import { advances, parseWebhook } from "./webhook";

vi.mock("server-only", () => ({}));

const base = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_xxxxxxxxxxxxxxxxxxxx", SUPABASE_SERVICE_ROLE_KEY: "service_role_xxxxxxxxxxxxxxxx", NODE_ENV: "test" };

async function client(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries({ ...base, ...env })) vi.stubEnv(k, v);
  return import("./client");
}

describe("assinatura do webhook", () => {
  const body = '{"entry":[]}';
  it("aceita a assinatura certa", () => expect(isValidSignature(body, signBody(body, "segredo"), "segredo")).toBe(true));
  it("recusa assinatura errada, ausente ou sem segredo", () => {
    expect(isValidSignature(body, signBody(body, "outro"), "segredo")).toBe(false);
    expect(isValidSignature(body + " ", signBody(body, "segredo"), "segredo")).toBe(false);
    expect(isValidSignature(body, null, "segredo")).toBe(false);
    expect(isValidSignature(body, signBody(body, "segredo"), undefined)).toBe(false);
    expect(isValidSignature(body, "sha256=abc", "segredo")).toBe(false);
  });
});

describe("cifragem AES-256-GCM do token do portal", () => {
  it("cifra e decifra o token corretamente e rejeita adulteração", () => {
    const secret = "segredo-de-teste-portal-123456";
    const token = "share_token_super_secreto_xyz";
    const enc = encryptPortalToken(token, secret);
    expect(enc.startsWith("v1:")).toBe(true);
    expect(enc).not.toContain(token);
    expect(decryptPortalToken(enc, secret)).toBe(token);
    expect(decryptPortalToken(enc, "outro-segredo")).toBeNull();
    expect(decryptPortalToken(enc + "x", secret)).toBeNull();
    expect(decryptPortalToken(null, secret)).toBeNull();
  });
});

describe("corpo do webhook", () => {
  it("lê status (com errorCode e payload bruto) e mensagens", () => {
    const r = parseWebhook({
      entry: [{ changes: [{ value: { statuses: [{ id: "w1", status: "read" }, { id: "w2", status: "failed", errors: [{ code: 131026, title: "Undeliverable" }] }], messages: [{ id: "m1", from: "5571999999999", type: "text", text: { body: "PARAR" } }] } }] }],
    });
    expect(r.statuses).toEqual([
      { id: "w1", status: "read", error: null, errorCode: null, raw: { id: "w1", status: "read" } },
      {
        id: "w2",
        status: "failed",
        error: "131026 Undeliverable",
        errorCode: "131026",
        raw: { id: "w2", status: "failed", errors: [{ code: 131026, title: "Undeliverable" }] },
      },
    ]);
    expect(r.messages).toEqual([{ id: "m1", from: "+5571999999999", text: "PARAR" }]);
  });
  it("status não volta atrás", () => {
    expect(advances("delivered", "read")).toBe(true);
    expect(advances("read", "delivered")).toBe(false);
  });
});

describe("envio", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("sem configuração: simulado, sem chamar a API", async () => {
    const { sendTemplate, sendText } = await client({ WHATSAPP_PHONE_NUMBER_ID: "", WHATSAPP_ACCESS_TOKEN: "" });
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fetcher = vi.fn();
    const r = await sendTemplate("+5571999999999", "diario", ["Ana", "Loja", "Alta.", "Detalhe"], fetcher as unknown as typeof fetch);
    expect(r.status).toBe("simulado");
    expect(r.body).toContain("Bom dia, Ana!");
    expect((await sendText("+5571999999999", "oi", fetcher as unknown as typeof fetch)).status).toBe("simulado");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("configurado: chama o Graph com o template e traduz erros", async () => {
    const { sendTemplate } = await client({ WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_ACCESS_TOKEN: "tok" });
    const ok = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }));
    const r = await sendTemplate("+5571999999999", "codigo", ["123456"], ok as unknown as typeof fetch);
    expect(r).toMatchObject({ status: "sent", providerMessageId: "wamid.1" });
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/123\/messages$/);
    const sent = JSON.parse(String(init.body));
    expect(sent).toMatchObject({ to: "5571999999999", type: "template", template: { name: "vyz_codigo_verificacao", language: { code: "pt_BR" } } });
    expect(sent.template.components).toHaveLength(2);

    const bad = vi.fn(async () => new Response(JSON.stringify({ error: { code: 132001, message: "x" } }), { status: 400 }));
    const f = await sendTemplate("+5571999999999", "alertas", ["a", "b", "c", "d"], bad as unknown as typeof fetch);
    expect(f.status).toBe("failed");
    expect(f.error).toMatch(/Template não existe/);
  });
});

describe("envio com appsecret_proof", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const proof = async (secret: string, token: string) => {
    const { createHmac } = await import("node:crypto");
    return createHmac("sha256", secret).update(token).digest("hex");
  };

  async function sentUrl(env: Record<string, string>) {
    const { sendText } = await client({ WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_ACCESS_TOKEN: "tok", WHATSAPP_APP_SECRET: "", META_APP_SECRET: "", ...env });
    const ok = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.2" }] }), { status: 200 }));
    const r = await sendText("+5571999999999", "oi", ok as unknown as typeof fetch);
    expect(r.status).toBe("sent");
    return (ok.mock.calls[0] as unknown as [string])[0];
  }

  it("usa WHATSAPP_APP_SECRET quando definido", async () => {
    const url = await sentUrl({ WHATSAPP_APP_SECRET: "segredo-wa", META_APP_SECRET: "segredo-meta" });
    expect(url).toBe(`https://graph.facebook.com/v23.0/123/messages?appsecret_proof=${await proof("segredo-wa", "tok")}`);
  });

  it("sem WHATSAPP_APP_SECRET, usa META_APP_SECRET", async () => {
    const url = await sentUrl({ META_APP_SECRET: "segredo-meta" });
    expect(url).toBe(`https://graph.facebook.com/v23.0/123/messages?appsecret_proof=${await proof("segredo-meta", "tok")}`);
  });

  it("sem segredo, mantém a URL sem appsecret_proof", async () => {
    expect(await sentUrl({})).toBe("https://graph.facebook.com/v23.0/123/messages");
  });
});
