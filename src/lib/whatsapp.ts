import { WHATSAPP_NUMBER } from "@/features/pricing/pricing";

/** Link do WhatsApp com a mensagem pronta (abre em nova aba). */
export function waLink(text: string): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

/** Botão flutuante do site: conversa aberta, sem assunto marcado. */
export const MSG_SITE = "Olá, VYZ! Vim pelo site e quero saber mais.";
export const MSG_SPECIALIST = "Olá, VYZ! Quero montar um plano com um especialista.";
export const MSG_LP_TEAM = "Olá, VYZ! Quero uma landing page feita pelo time.";

/** Quem chegou ao limite de contas do Avançado e quer um plano sob medida. */
export function msgCustomPlan(limit: number, platform?: string): string {
  return `Olá, VYZ! Cheguei ao limite de ${limit} contas${platform ? ` de ${platform}` : ""} do plano Avançado e quero um plano personalizado.`;
}

/** Upgrade de plano, com o plano atual e o desejado. */
export function msgUpgrade(current: string, target: string, context?: string): string {
  return `Olá, VYZ! Quero fazer upgrade do plano ${current} para o ${target}.${context ? ` ${context}` : ""}`;
}
