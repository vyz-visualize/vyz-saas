import "server-only";

// Ponto de extensão: avisar os alertas de rastreamento graves pelo WhatsApp (template
// vyz_alerta, "Alerta da VYZ em {{1}}, dashboard {{2}}: {{3}} {{4}}"). O envio NÃO está
// ligado: para ligar, mude TRACKING_WHATSAPP_ENABLED e complete sendTrackingAlert com a
// escolha das assinaturas (wants(sub, "alertas") em server/whatsapp/service.ts), o limite
// diário de alertas e a marca notified_at em tracking_alerts.

import { cleanParam } from "@/features/whatsapp/templates";
import type { AlertText } from "@/features/tracking/describe";
import type { DB } from "@/server/supabase/server";

/** Desligado: os alertas aparecem no VYZ, mas não vão para o WhatsApp. */
export const TRACKING_WHATSAPP_ENABLED = false;

/** As 4 variáveis do vyz_alerta para um alerta de rastreamento. */
export function trackingAlertParams(orgName: string, text: AlertText): [string, string, string, string] {
  return [cleanParam(orgName), "Rastreamento", cleanParam(text.title.endsWith(".") ? text.title : `${text.title}.`), cleanParam(text.what)];
}

type NewAlert = { id: string; rule: string; severity: string };

/** Chamado com os alertas recém-abertos de uma verificação. Hoje não envia nada. */
export async function notifyTrackingAlerts(workspaceId: string, alerts: NewAlert[], opts: { db: DB }): Promise<{ sent: number }> {
  void opts;
  if (!TRACKING_WHATSAPP_ENABLED) return { sent: 0 };
  // só os de severidade alta merecem mensagem; o envio entra aqui quando for ligado
  const urgent = alerts.filter((a) => a.severity === "high");
  if (urgent.length) console.warn("[vyz] rastreamento: envio pelo WhatsApp ligado, mas ainda não implementado", workspaceId, urgent.length);
  return { sent: 0 };
}
