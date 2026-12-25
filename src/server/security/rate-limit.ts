import "server-only";

// Limite de tentativas por janela (tabela rate_limits, contagem atômica no
// banco: vale para todas as instâncias). A chave é um hash do IP ou do e-mail.
// Se o banco não responder, deixa passar (não tranca ninguém por falha de
// infraestrutura) e registra o erro.

import { fingerprint } from "@/server/http/request";
import { createAdminSupabase } from "@/server/supabase/admin";

export const RATE_RULES = {
  sign_in_ip: { windowSeconds: 15 * 60, max: 30 },
  sign_in_email: { windowSeconds: 15 * 60, max: 8 },
  signup_ip: { windowSeconds: 60 * 60, max: 10 },
  password_reset_ip: { windowSeconds: 60 * 60, max: 15 },
  password_reset_email: { windowSeconds: 60 * 60, max: 4 },
  checkout_ip: { windowSeconds: 60 * 60, max: 20 },
  oauth_start_user: { windowSeconds: 10 * 60, max: 20 },
  /** Link público de conexão para o cliente (/conectar/[token]). */
  client_invite_ip: { windowSeconds: 60, max: 30 },
  client_invite_create_user: { windowSeconds: 60 * 60, max: 30 },
  share_view_ip: { windowSeconds: 60, max: 120 },
  /** Sinais da página aberta do link (a cada 30 s por aba, mais troca de tela). */
  share_ping_ip: { windowSeconds: 60, max: 60 },
  lp_submit_ip: { windowSeconds: 10 * 60, max: 20 },
  whatsapp_code_user: { windowSeconds: 60 * 60, max: 5 },
  whatsapp_code_phone: { windowSeconds: 60 * 60, max: 3 },
  whatsapp_verify_user: { windowSeconds: 15 * 60, max: 10 },
  whatsapp_test_user: { windowSeconds: 60 * 60, max: 3 },
  /** Notificação push de teste enviada pela tela Conta do app. */
  push_test_user: { windowSeconds: 60 * 60, max: 5 },
  /** Troca da senha provisória no primeiro acesso do cliente pelo app. */
  temp_password_user: { windowSeconds: 60 * 60, max: 10 },
  /** "Pedir ao Vyz" com o Claude: cada pedido custa uma chamada à API. */
  ask_layout_user: { windowSeconds: 60 * 60, max: 40 },
  /** Assistente VYZ com IA: cotas por hora e por dia por plano (Pro e teste grátis, Avançado, Personalizado). */
  agent_ai_pro_hour: { windowSeconds: 60 * 60, max: 20 },
  agent_ai_pro_day: { windowSeconds: 24 * 60 * 60, max: 100 },
  agent_ai_avancado_hour: { windowSeconds: 60 * 60, max: 40 },
  agent_ai_avancado_day: { windowSeconds: 24 * 60 * 60, max: 300 },
  agent_ai_personalizado_hour: { windowSeconds: 60 * 60, max: 60 },
  agent_ai_personalizado_day: { windowSeconds: 24 * 60 * 60, max: 600 },
  /** Acessos de cliente gerados pelo app (cada um pode criar um login). */
  client_access_user: { windowSeconds: 60 * 60, max: 40 },
  /** Sinais de visita do cliente no app (ao abrir e a cada 30 s com a tela aberta). */
  client_visit_user: { windowSeconds: 60, max: 30 },
} as const;

export type RateRule = keyof typeof RATE_RULES;

/** true = pode seguir; false = passou do limite. */
export async function hitRateLimit(rule: RateRule, subject: string | null | undefined): Promise<boolean> {
  if (!subject) return true;
  const { windowSeconds, max } = RATE_RULES[rule];
  try {
    const { data, error } = await createAdminSupabase().rpc("rate_limit_hit", {
      p_bucket: `${rule}:${fingerprint(subject)}`,
      p_window_seconds: windowSeconds,
      p_max: max,
    });
    if (error) throw error;
    return data === true;
  } catch (err) {
    console.error("[vyz] limite de tentativas indisponível", err);
    return true;
  }
}
