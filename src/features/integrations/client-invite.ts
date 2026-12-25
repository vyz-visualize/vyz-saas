// Regras puras do Link de Conexão para o Cliente (/conectar/[token]).

export type ClientInviteStatus = "active" | "expired" | "revoked";

export const CLIENT_INVITE_TTL_DAYS = 7;

/** Token base64url de 32 bytes (43 chars) usado no link /conectar/[token]. */
export function isClientInviteToken(value: string | null | undefined): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(value);
}

/** Calcula o status atual de um convite de conexão do cliente. */
export function clientInviteStatus(
  invite: { revokedAt: string | null; expiresAt: string },
  now: Date = new Date(),
): ClientInviteStatus {
  if (invite.revokedAt) return "revoked";
  if (Date.parse(invite.expiresAt) <= now.getTime()) return "expired";
  return "active";
}

/** Monta mensagem curta e educada pronta para copiar e enviar ao cliente no WhatsApp. */
export function buildClientInviteMessage(input: {
  clientName: string;
  agencyName: string;
  url: string;
  providerNames: readonly string[];
}): string {
  const list = input.providerNames.join(", ");
  return [
    `Olá! Para conectarmos as contas de ${input.clientName} (${list}) ao painel da ${input.agencyName} de forma segura, sem precisar compartilhar senha, acesse este link:`,
    input.url,
    "O acesso é somente leitura e você pode revogar quando quiser. O link vale por 7 dias.",
  ].join("\n\n");
}
