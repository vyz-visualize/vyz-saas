// Gerenciador de usuários do painel Interno: tipos e regras puras (testáveis).

import { PLAN_PROJECTS, UNLIMITED_PROJECTS } from "@/features/pricing/pricing";

export type GrantTier = "base" | "pro" | "avancado" | "personalizado";
export const GRANT_TIERS: GrantTier[] = ["base", "pro", "avancado", "personalizado"];
export const GRANT_LABEL: Record<GrantTier, string> = { base: "Básico", pro: "Padrão", avancado: "Avançado", personalizado: "Personalizado" };
/** Prazos da cortesia, em meses (0 = sem prazo). */
export const GRANT_MONTHS = [1, 3, 6, 12, 0] as const;

/** Projetos (contas) de cada plano; o banco aceita de 1 a 30. */
export const projectsOf = (tier: GrantTier) => (tier === "personalizado" ? UNLIMITED_PROJECTS : PLAN_PROJECTS[tier]);

/**
 * Assinatura cobrada de verdade num provedor (Stripe ou loja). A simulada (provider "mock") também
 * guarda um id, mas não cobra ninguém: o painel Interno pode trocar e tirar.
 */
export const isPaidSubscription = (s: { provider: string; provider_subscription_id: string | null }): boolean => !!s.provider_subscription_id && s.provider !== "mock";

/**
 * A organização que a linha do painel mostra: de que a pessoa é dona (a padrão do perfil primeiro,
 * depois a mais antiga); sem nenhuma, a de maior papel. `others` = as outras de que ela é dona.
 */
export function pickOrgs<M extends { workspaceId: string; role: string; createdAt: string }>(memberships: M[], defaultWorkspaceId: string | null | undefined): { primary: M | null; others: M[] } {
  const rank = (role: string) => (role === "owner" ? 0 : role === "admin" ? 1 : 2);
  const sorted = [...memberships].sort((a, b) => rank(a.role) - rank(b.role) || a.createdAt.localeCompare(b.createdAt));
  const owned = sorted.filter((m) => m.role === "owner");
  const primary = owned.find((m) => m.workspaceId === defaultWorkspaceId) ?? sorted[0] ?? null;
  return { primary, others: owned.filter((m) => m !== primary) };
}

/** "gratis" = conta criada sem comprar, no teste de 7 dias (provider "trial"). */
export type UserStatus = "ativo" | "gratis" | "teste" | "inativado" | "sem_plano" | "parou_no_pagamento";

export type AdminUserRow = {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  /** Logins registrados (auth_events: sign_in e oauth_sign_in). */
  signIns: number;
  banned: boolean;
  workspace: { id: string; name: string; role: string } | null;
  /** Outras organizações de que a pessoa também é dona, cada uma com o plano dela (o plano é da organização, não da pessoa). */
  otherOrgs?: { id: string; name: string; planId: string | null }[];
  plan: { id: string; tier: string; status: string; provider: string; periodEnd: string | null; courtesy: boolean; /** Organização de teste (checkout simulado): fora de receita e métricas. */ test?: boolean } | null;
  /** Pedido aberto (escolheu o plano e parou no pagamento). */
  openCheckout: { id: string; planId: string | null; createdAt: string } | null;
};

export function statusOf(u: Pick<AdminUserRow, "banned" | "plan" | "openCheckout">): UserStatus {
  if (u.banned) return "inativado";
  if (u.plan?.test && ["active", "trialing", "past_due"].includes(u.plan.status)) return "teste";
  if (u.plan?.provider === "trial" && u.plan.status === "trialing") return "gratis";
  if (u.plan && ["active", "trialing", "past_due"].includes(u.plan.status)) return "ativo";
  if (u.openCheckout) return "parou_no_pagamento";
  return "sem_plano";
}

export const STATUS_LABEL: Record<UserStatus, string> = { ativo: "Com plano", gratis: "Teste grátis", teste: "Teste", inativado: "Inativado", sem_plano: "Sem plano", parou_no_pagamento: "Parou no pagamento" };

/** Fim do período da cortesia (meses = 0: 100 anos, na prática sem prazo). */
export function grantPeriodEnd(months: number, now = new Date()): Date {
  const end = new Date(now);
  end.setMonth(end.getMonth() + (months > 0 ? months : 1200));
  return end;
}

/** Conta logins por usuário a partir das linhas de auth_events. */
export function countSignIns(rows: { user_id: string | null }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) if (r.user_id) m.set(r.user_id, (m.get(r.user_id) ?? 0) + 1);
  return m;
}

/** Busca por e-mail, nome ou workspace, sem acento e sem caixa. */
export function matchesUser(u: AdminUserRow, query: string): boolean {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = norm(query.trim());
  if (!q) return true;
  return [u.email, u.name ?? "", u.workspace?.name ?? ""].some((s) => norm(s).includes(q));
}

/** Slug único e válido (^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$): nome + 6 caracteres do id. */
export function workspaceSlug(name: string, id: string): string {
  const base = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  const suffix = id.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 6) || "ws";
  return base ? `${base}-${suffix}` : `ws-${suffix}`;
}

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };
