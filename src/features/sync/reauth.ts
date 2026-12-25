// Classificação de falhas de permissão (HTTP 403 / acesso revogado), proteção contra
// retentativas repetidas no cron e textos didáticos para reconexão em 1 clique.

import type { ConnectionStatus } from "@/features/integrations/types";

/** Número de falhas HTTP 403 consecutivas antes de pausar a sincronização automática. */
export const CONSECUTIVE_403_PAUSE_THRESHOLD = 3;

export const PAUSED_PERMISSION_ERROR =
  "Sincronização pausada após 3 erros seguidos de permissão (HTTP 403). Reconecte a conta em 1 clique para restabelecer o acesso.";

export const PAUSED_ACCOUNT_PERMISSION_ERROR =
  "Conta/propriedade pausada após 3 erros seguidos de permissão (HTTP 403). As demais contas deste login continuam sincronizando; peça acesso na plataforma ou reconecte.";

const RATE_LIMIT_PATTERN = /RESOURCE_EXHAUSTED|RATE_LIMIT|TOO_MANY_REQUESTS|HTTP 429/i;

const PERMISSION_DENIED_PATTERN =
  /HTTP 403|PERMISSION_DENIED|Sem permissão \(HTTP 403\)|access_denied|invalid_grant|insufficient.*permission|OAuthException.*(?:190|200|10)|token.*expired|revoked/i;

/**
 * Identifica erros de permissão ou acesso revogado (como HTTP 403 / PERMISSION_DENIED),
 * sem confundir com limite temporário de taxa (RESOURCE_EXHAUSTED / 429).
 */
export function isPermissionDeniedError(text: string | null | undefined): boolean {
  if (!text) return false;
  if (RATE_LIMIT_PATTERN.test(text)) return false;
  return PERMISSION_DENIED_PATTERN.test(text);
}

export type RecentRunSample = {
  status: string;
  error: string | null;
};

/**
 * Decide se devemos pausar retentativas automáticas: exige N execuções mais recentes
 * (ordenadas da mais nova para a mais antiga) falhando consecutivamente por permissão (403).
 */
export function shouldPauseAfterConsecutive403(
  recentRuns: readonly RecentRunSample[],
  threshold: number = CONSECUTIVE_403_PAUSE_THRESHOLD,
): boolean {
  if (recentRuns.length < threshold) return false;
  for (let i = 0; i < threshold; i++) {
    const run = recentRuns[i];
    if (run.status !== "failed" || !isPermissionDeniedError(run.error)) return false;
  }
  return true;
}

export type SiblingAccountHealth = {
  id: string;
  isEnabled: boolean;
  status: string;
  hasPermissionError?: boolean;
};

/**
 * Decide o escopo da pausa após 3 falhas HTTP 403 consecutivas:
 * - "account": quando o mesmo login (connection_id) possui outras contas/propriedades
 *   habilitadas, ativas e saudáveis (ex.: 1 propriedade GA4 perdeu permissão, mas outras 2
 *   da mesma conta Google seguem sincronizando). Pausa só a conta afetada sem derrubar o login.
 * - "connection": quando não há outras contas saudáveis sob este login; marca a conexão como revoked.
 */
export function decide403PauseScope(
  siblingAccounts: readonly SiblingAccountHealth[],
  failingAccountId: string,
): "account" | "connection" {
  const hasHealthySibling = siblingAccounts.some(
    (acc) => acc.id !== failingAccountId && acc.isEnabled && acc.status === "active" && !acc.hasPermissionError,
  );
  return hasHealthySibling ? "account" : "connection";
}

export type ReconnectGuidance = {
  title: string;
  reason: string;
  probableCause: string;
  actionLabel: string;
};

const COMMON_CAUSE =
  "Isso costuma acontecer quando a permissão foi revogada, a senha do login foi alterada ou o acesso à conta de anúncios/propriedade foi removido na plataforma.";

/**
 * Texto didático em português simples para orientar a reconexão em 1 clique quando a conexão
 * expirou, foi revogada ou está retornando erro HTTP 403.
 */
export function describeReconnectReason(input: {
  status: ConnectionStatus;
  lastError: string | null;
  hasPermissionError?: boolean;
}): ReconnectGuidance | null {
  const { status, lastError, hasPermissionError = false } = input;
  const is403 = hasPermissionError || isPermissionDeniedError(lastError);

  if (status === "expired") {
    return {
      title: "Acesso expirado",
      reason: lastError || "A autorização deste login venceu e as atualizações automáticas pararam.",
      probableCause: COMMON_CAUSE,
      actionLabel: "Reconectar em 1 clique",
    };
  }

  if (status === "revoked" || is403) {
    return {
      title: "Sem permissão na plataforma (HTTP 403)",
      reason:
        lastError ||
        "A plataforma bloqueou a leitura dos dados porque o login conectado perdeu permissão nesta conta.",
      probableCause: COMMON_CAUSE,
      actionLabel: "Reconectar em 1 clique",
    };
  }

  if (status === "error") {
    return {
      title: "Conexão precisa ser renovada",
      reason: lastError || "A última tentativa de sincronização falhou ao autenticar este login.",
      probableCause: COMMON_CAUSE,
      actionLabel: "Reconectar em 1 clique",
    };
  }

  return null;
}
