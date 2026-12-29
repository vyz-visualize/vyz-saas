// Regras puras do cadastro de WhatsApp por espaço: um cadastro por telefone em
// cada espaço, divisão de seleções com vários espaços e decisão de consentimento
// (reaproveitar opt-in da mesma organização ou bloquear após PARAR).

import type { WhatsappScope } from "@/features/whatsapp/recipient-reports";

export type SpaceTarget = {
  scope: WhatsappScope;
  /** Espaço do cadastro; null apenas no escopo organização. */
  projectId: string | null;
  projectIds: string[];
  dashboardIds: string[];
};

/**
 * Divide a seleção do formulário em um alvo por cadastro.
 * - projects: um alvo por espaço marcado.
 * - dashboards: um alvo por espaço dono dos dashboards marcados (dashboards do
 *   mesmo espaço ficam juntos). Dashboards sem espaço são agrupados à parte e
 *   rejeitados pela validação.
 * - organization: um único alvo.
 */
export function splitRecipientTargets(input: {
  scope: WhatsappScope;
  projectIds: readonly string[];
  dashboardIds: readonly string[];
  dashToProject: ReadonlyMap<string, string | null>;
}): SpaceTarget[] {
  if (input.scope === "organization") {
    return [{ scope: "organization", projectId: null, projectIds: [], dashboardIds: [] }];
  }
  if (input.scope === "projects") {
    return [...new Set(input.projectIds)].map((pid) => ({
      scope: "projects" as const,
      projectId: pid,
      projectIds: [pid],
      dashboardIds: [],
    }));
  }
  const groups = new Map<string, string[]>();
  for (const did of new Set(input.dashboardIds)) {
    const pid = input.dashToProject.get(did) ?? null;
    const key = pid ?? "__sem_espaco__";
    groups.set(key, [...(groups.get(key) ?? []), did]);
  }
  return [...groups.entries()].map(([key, ids]) => ({
    scope: "dashboards" as const,
    projectId: key === "__sem_espaco__" ? null : key,
    projectIds: key === "__sem_espaco__" ? [] : [key],
    dashboardIds: ids,
  }));
}

/** Chave de unicidade de um cadastro: espaço (ou "organization"). */
export function recipientSpaceKey(r: { scope: string; project_id?: string | null; project_ids?: readonly string[] | null }): string {
  if (r.scope === "organization") return "organization";
  return r.project_id ?? r.project_ids?.[0] ?? "sem-espaco";
}

export type ConsentSibling = {
  id: string;
  status: string;
  verified_at: string | null;
  opted_in_at: string | null;
  opt_in_source: string | null;
  opted_out_at: string | null;
};

export type ConsentDecision =
  | { kind: "blocked"; blockedByRecipientId: string | null }
  | { kind: "reuse"; from: ConsentSibling }
  | { kind: "verify" };

/**
 * Decide o consentimento de um novo cadastro a partir dos outros cadastros do
 * mesmo telefone na mesma organização:
 * - se algum deu PARAR (opted_out_at) → bloqueado/pendente até o cliente responder VOLTAR;
 * - se algum está verificado e ativo (sem opt-out) → reaproveita o opt-in, sem novo código;
 * - caso contrário → envia código de confirmação.
 */
export function decideRecipientConsent(siblings: readonly ConsentSibling[]): ConsentDecision {
  const blocked = siblings.find((s) => s.opted_out_at);
  if (blocked) return { kind: "blocked", blockedByRecipientId: blocked.id };
  const verified = siblings
    .filter((s) => s.verified_at && s.status === "active" && !s.opted_out_at)
    .sort((a, b) => Date.parse(b.verified_at ?? "") - Date.parse(a.verified_at ?? ""))[0];
  if (verified) return { kind: "reuse", from: verified };
  return { kind: "verify" };
}
