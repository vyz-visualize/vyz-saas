import "server-only";

// Variáveis do servidor, validadas na primeira leitura. Pagamento e OAuth
// simulados (mock) não sobem para produção sem ALLOW_MOCKS_IN_PRODUCTION=true:
// um checkout simulado em produção criaria contas sem cobrança.

import { z } from "zod";

const optional = z
  .string()
  .trim()
  .transform((v) => v || undefined)
  .optional();

const Schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    NEXT_PUBLIC_SUPABASE_URL: z.url(),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
    NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
    BILLING_PROVIDER: z.enum(["mock", "stripe"]).default("mock"),
    INTEGRATIONS_MODE: z.enum(["mock", "live"]).default("mock"),
    ALLOW_MOCKS_IN_PRODUCTION: z.enum(["true", "false"]).default("false"),
    /**
     * Pagamento simulado em produção: só estes e-mails (separados por vírgula)
     * assinam sem pagar. Vazio = ninguém. Fora de produção, todos.
     */
    BILLING_FREE_EMAILS: z.string().default(""),
    /**
     * Checkout simulado com a cobrança real ligada: estes e-mails (vírgula) assinam numa
     * organização de teste que nunca chama a Stripe e fica fora de receita e métricas.
     * Só vale para quem entrou com Google ou Apple (server/billing/simulated.ts).
     */
    CHECKOUT_SIMULATED_EMAILS: z.string().default(""),
    ONBOARDING_REPLAY_EMAILS: z.string().default(""),
    /** Bearer da sincronização agendada (/api/cron/sync). */
    CRON_SECRET: z
      .string()
      .trim()
      .transform((v) => v || undefined)
      .pipe(z.string().min(16).optional())
      .optional(),
    STRIPE_SECRET_KEY: optional,
    /** Segredo do webhook do RevenueCat (compras no app). */
    REVENUECAT_WEBHOOK_SECRET: optional,
    /** Chave secreta da API do RevenueCat (sk_...): lê o estado da assinatura da loja. */
    REVENUECAT_SECRET_API_KEY: optional,
    STRIPE_WEBHOOK_SECRET: optional,
    META_APP_ID: optional,
    META_APP_SECRET: optional,
    META_LOGIN_CONFIG_ID: optional,
    GOOGLE_OAUTH_CLIENT_ID: optional,
    GOOGLE_OAUTH_CLIENT_SECRET: optional,
    GOOGLE_ADS_DEVELOPER_TOKEN: optional,
    /** Chave JSON (ou JSON em base64) da conta de serviço do VYZ: conexão do Google Ads e do GA4 sem login. */
    VYZ_GOOGLE_SA_KEY: optional,
    /** Logins das demais plataformas (OAuth). Sem o par, o botão Conectar não aparece. */
    TIKTOK_APP_ID: optional,
    TIKTOK_APP_SECRET: optional,
    LINKEDIN_CLIENT_ID: optional,
    LINKEDIN_CLIENT_SECRET: optional,
    MERCADO_CLIENT_ID: optional,
    MERCADO_CLIENT_SECRET: optional,
    RDSTATION_CLIENT_ID: optional,
    RDSTATION_CLIENT_SECRET: optional,
    HUBSPOT_CLIENT_ID: optional,
    HUBSPOT_CLIENT_SECRET: optional,
    PIPEDRIVE_CLIENT_ID: optional,
    PIPEDRIVE_CLIENT_SECRET: optional,
    KOMMO_CLIENT_ID: optional,
    KOMMO_CLIENT_SECRET: optional,
    // login do Salesforce (ainda não usado: por enquanto só conexão por token)
    SALESFORCE_CLIENT_ID: optional,
    SALESFORCE_CLIENT_SECRET: optional,
    /** Push no iPhone (APNs): chave .p8 do Apple Developer (Keys), o Key ID e o Team ID. */
    APNS_KEY_ID: optional,
    APNS_TEAM_ID: optional,
    /** Conteúdo do .p8 (com as quebras de linha ou com "\\n"). */
    APNS_PRIVATE_KEY: optional,
    APNS_BUNDLE_ID: z.string().trim().default("app.vyz.painel"),
    /** Push no Android (FCM v1): JSON da conta de serviço do Firebase (cru ou em base64). */
    FCM_SERVICE_ACCOUNT_JSON: optional,
    /** WhatsApp Cloud API (Meta): id do número da VYZ no WhatsApp Manager. Sem ele (ou sem o token), o envio é simulado. */
    WHATSAPP_PHONE_NUMBER_ID: optional,
    /** Token permanente de um usuário do sistema do Meta Business com whatsapp_business_messaging. */
    WHATSAPP_ACCESS_TOKEN: optional,
    /** Chave secreta do app do Meta: confere o X-Hub-Signature-256 do webhook. */
    WHATSAPP_APP_SECRET: optional,
    /** Token que você inventa e repete no cadastro do webhook (hub.verify_token). */
    WHATSAPP_VERIFY_TOKEN: optional,
    /** Idioma dos templates aprovados. */
    WHATSAPP_TEMPLATE_LANG: z.string().trim().default("pt_BR"),
    /** Chave da API do Claude (Anthropic): "Pedir ao Vyz" no editor. Sem ela, a leitura do pedido é local. */
    CLAUDE_API_KEY: optional,
  })
  .superRefine((env, ctx) => {
    const mocks = env.BILLING_PROVIDER === "mock" || env.INTEGRATIONS_MODE === "mock";
    if (env.NODE_ENV === "production" && mocks && env.ALLOW_MOCKS_IN_PRODUCTION !== "true") {
      ctx.addIssue({ code: "custom", message: "Pagamento ou integrações simulados em produção. Configure as credenciais reais ou defina ALLOW_MOCKS_IN_PRODUCTION=true." });
    }
    if (env.BILLING_PROVIDER === "stripe" && (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET)) {
      ctx.addIssue({ code: "custom", message: "BILLING_PROVIDER=stripe exige STRIPE_SECRET_KEY e STRIPE_WEBHOOK_SECRET." });
    }
    // Em live, cada login sem credencial só fica fora da tela (isProviderConfigured);
    // os do Meta e do Google podem ser ligados um de cada vez.
  });

export type ServerEnv = z.infer<typeof Schema>;

let cached: ServerEnv | null = null;

// Nomes alternativos aceitos (usados no handoff e na Vercel): o nome oficial
// vence quando os dois existem.
const ALIASES: Record<string, string> = {
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  REVENUECAT_WEBHOOK_SECRET: "REVENUECAT_WEBHOOK_AUTH",
  CLAUDE_API_KEY: "ANTHROPIC_API_KEY",
};

function withAliases(env: NodeJS.ProcessEnv) {
  const out: Record<string, string | undefined> = { ...env };
  for (const [name, alias] of Object.entries(ALIASES)) {
    if (!out[name]?.trim() && out[alias]?.trim()) out[name] = out[alias];
  }
  return out;
}

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = Schema.safeParse(withAliases(process.env));
  if (!parsed.success) {
    throw new Error(`Variáveis de ambiente inválidas:\n${parsed.error.issues.map((i) => `- ${i.path.join(".") || "env"}: ${i.message}`).join("\n")}`);
  }
  cached = parsed.data;
  return cached;
}

export const isMockBilling = () => serverEnv().BILLING_PROVIDER === "mock";

/**
 * Este e-mail pode concluir um pedido? Com cobrança real, sempre. Com o
 * pagamento simulado em produção, só quem está em BILLING_FREE_EMAILS (o
 * acesso de teste; o resto do público vê "pagamento em breve").
 */
export function canCheckout(email: string | null | undefined): boolean {
  const env = serverEnv();
  if (env.BILLING_PROVIDER !== "mock" || env.NODE_ENV !== "production") return true;
  const list = env.BILLING_FREE_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return !!email && list.includes(email.trim().toLowerCase());
}

/**
 * Conta de teste: pagamento simulado e e-mail em BILLING_FREE_EMAILS (fora de
 * produção, qualquer e-mail da lista ou, com a lista vazia, qualquer um). Só
 * ela vê o "Recomeçar teste", que apaga a assinatura e volta ao checkout.
 */
export function isTestAccount(email: string | null | undefined): boolean {
  const env = serverEnv();
  if (!email) return false;
  // com a cobrança real ligada: só os e-mails do checkout simulado (o reset apaga só as organizações de teste)
  if (env.BILLING_PROVIDER !== "mock") return isSimulatedCheckoutEmail(email);
  const list = env.BILLING_FREE_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (list.length === 0) return env.NODE_ENV !== "production";
  return list.includes(email.trim().toLowerCase());
}

/** O e-mail está em CHECKOUT_SIMULATED_EMAILS? (A conta ainda precisa ter entrado com Google ou Apple.) */
export function isSimulatedCheckoutEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const list = serverEnv().CHECKOUT_SIMULATED_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

/**
 * "Refazer primeiro acesso": só os e-mails de ONBOARDING_REPLAY_EMAILS (vírgula;
 * vazia = ninguém). Volta o onboarding do workspace aberto ao começo, sem apagar
 * nada; vale com cobrança real ou simulada.
 */
export function canReplayOnboarding(email: string | null | undefined): boolean {
  if (!email) return false;
  const list = serverEnv().ONBOARDING_REPLAY_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

/**
 * Selo "Modo de teste" (login e dados simulados) no primeiro acesso e em Contas:
 * só em desenvolvimento ou para os e-mails de ONBOARDING_REPLAY_EMAILS. O cliente nunca vê.
 */
export function canSeeTestBadges(email: string | null | undefined): boolean {
  return process.env.NODE_ENV !== "production" || canReplayOnboarding(email);
}

export const CHECKOUT_CLOSED_MESSAGE = "O pagamento online abre em breve. Fale com um especialista no WhatsApp para assinar agora.";
/** WhatsApp sem número ou token: as mensagens são registradas como "simulado" e nada sai. */
export const isMockWhatsapp = () => !serverEnv().WHATSAPP_PHONE_NUMBER_ID || !serverEnv().WHATSAPP_ACCESS_TOKEN;
export const isMockIntegrations = () => serverEnv().INTEGRATIONS_MODE === "mock";
