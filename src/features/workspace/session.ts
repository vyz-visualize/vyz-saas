// Formato da sessão do workspace que o servidor entrega aos componentes
// (src/server/auth/workspace.ts monta; WorkspaceProvider distribui). Só tipos
// e funções puras: pode ser importado no navegador.

import type { Product } from "@/features/pricing/pricing";
import type { Entitlements, Tier } from "@/features/pricing/entitlements";

export type MemberRole = "viewer" | "member" | "admin" | "owner";

export const ROLE_RANK: Record<MemberRole, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };
export const ROLE_LABEL: Record<MemberRole, string> = { viewer: "Leitura", member: "Editor", admin: "Admin", owner: "Dono" };

export const hasRole = (role: MemberRole, min: MemberRole) => ROLE_RANK[role] >= ROLE_RANK[min];

export type OnboardingStep = "business" | "platforms" | "connect" | "dashboard" | "done";

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "unpaid" | "paused" | "incomplete" | "incomplete_expired" | "canceled";

export type WorkspaceAccess = {
  /** Assinatura ativa, em teste ou em atraso (carência). */
  hasAccess: boolean;
  tier: Tier | null;
  status: SubscriptionStatus | null;
  interval: "month" | "year" | null;
  /** Contas contratadas (limite de contas ativas). */
  accountsQuantity: number;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  entitlements: Entitlements | null;
  /** Teste grátis valendo (conta criada sem comprar): Básico, só Meta Ads e 1 conta, até currentPeriodEnd. */
  trial?: boolean;
  /** O último plano da organização foi o teste grátis, já encerrado (sem assinatura depois). */
  trialEnded?: boolean;
};

export type WorkspaceUsage = {
  dashboards: number;
  landingPages: number;
  publishedLandingPages: number;
  enabledAdAccounts: number;
  /** Contas que contam no limite (cada BM do Meta conta uma vez). */
  billableAccounts: number;
  activeConnections: number;
  /** Projetos ativos (clientes ou marcas): é o que o plano limita. */
  projects: number;
};

export type SessionProject = { id: string; name: string; color?: string | null; logoUrl?: string | null };

export type WorkspaceSession = {
  user: { id: string; email: string; fullName: string; avatarUrl: string | null };
  workspace: {
    id: string;
    name: string;
    slug: string;
    businessTypeId: string | null;
    brandColor: string;
    brandLogoUrl: string | null;
    hideVyzBrand: boolean;
    onboardingStep: OnboardingStep;
    onboardingCompletedAt: string | null;
    timezone: string;
    currency: string;
    /** Lado da plataforma: dashboards ou landing pages. */
    product: Product;
  };
  role: MemberRole;
  access: WorkspaceAccess;
  usage: WorkspaceUsage;
  /**
   * Organizações de que a pessoa participa (a sua e as compartilhadas com ela, com o papel dela em
   * cada uma) e os workspaces de cada uma que ela acessa: o seletor do topo mostra tudo junto.
   */
  memberships: { id: string; name: string; role: MemberRole; /** Rótulo do plano da organização ("Padrão", "Teste grátis", "Sem plano"). */ plan?: string; projects?: SessionProject[] }[];
  /** Workspaces (clientes; na tabela, projetos) que a pessoa acessa, do mais antigo para o mais novo. */
  projects?: SessionProject[];
  /** Workspace aberto por último (cookie vyz-project), se a pessoa ainda acessa; null sem nenhum. */
  currentProjectId?: string | null;
};

type Membership = WorkspaceSession["memberships"][number];

/**
 * As organizações em dois grupos: as da pessoa (ela é dona) e as compartilhadas com ela (outra
 * pessoa a convidou). Quem só tem organizações de outros (cliente convidado) fica sem "suas".
 * Em cada grupo, a aberta primeiro e depois por nome.
 */
export function organizationGroups(memberships: readonly Membership[], openId: string): { own: Membership[]; shared: Membership[] } {
  const order = (a: Membership, b: Membership) => (a.id === openId ? -1 : b.id === openId ? 1 : a.name.localeCompare(b.name, "pt-BR"));
  return {
    own: memberships.filter((m) => m.role === "owner").sort(order),
    shared: memberships.filter((m) => m.role !== "owner").sort(order),
  };
}

/** A organização aberta é de outra pessoa e a pessoa tem uma própria para onde voltar? */
export function inSharedOrganization(memberships: readonly Membership[], openId: string): { shared: boolean; home: Membership | null } {
  const open = memberships.find((m) => m.id === openId);
  const home = memberships.find((m) => m.role === "owner" && m.id !== openId) ?? null;
  return { shared: !!open && open.role !== "owner" && memberships.length > 1, home };
}
