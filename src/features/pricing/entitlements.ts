// Limites por plano. A LP (cartões de planos) e o painel (bloqueios) usam as
// mesmas funções daqui.

import { PLAN_TIPS, type PlanTipId } from "@/features/pricing/plan-tips";
import { PLAN_PROJECTS, projectsLabel, type PlanId } from "@/features/pricing/pricing";
import { CUSTOM_PAGES_MAX, CUSTOM_PAGES_TIER } from "@/features/templates/custom-pages";
import { LANDING_TEMPLATES } from "@/features/templates/landing-pages";
import { VISUALS } from "@/features/templates/dashboards/composed";
import { SHOW_LANDING_PAGES } from "@/lib/flags";

export type Tier = "base" | "pro" | "avancado" | "personalizado";

export const TIERS: Tier[] = ["base", "pro", "avancado", "personalizado"];

export const TIER_LABEL: Record<Tier, string> = {
  base: "Básico",
  pro: "Padrão",
  avancado: "Avançado",
  personalizado: "Personalizado",
};

const RANK: Record<Tier, number> = { base: 0, pro: 1, avancado: 2, personalizado: 3 };

export type Entitlements = {
  dashboardTemplates: number;
  landingTemplates: number;
  /** "all" em todos os planos de dashboards (sem restrição de plataforma); "core" só nas LPs, que não conectam contas. */
  platforms: "core" | "all";
  /** Páginas do dashboard liberadas até este nível. */
  pages: Tier;
  whiteLabel: boolean;
  audio: "none" | "soon";
  customDashboards: boolean;
  /** Página de Criativos: lista, galeria com preview, ou galeria + comparativo. */
  creatives: "list" | "gallery" | "compare";
  /** Assistente VYZ no painel: chat por texto. */
  agentChat: boolean;
  /** Assistente VYZ com IA (análise de campanhas com ferramentas de leitura). */
  agentAi: boolean;
  /** Assistente VYZ por voz: microfone e leitura em voz alta. */
  agentVoice: boolean;
  /** A Fazer: "basic" = tarefas automáticas, status e prioridade; "full" = + responsáveis, cronograma, grupos e playbooks. */
  todo: "basic" | "full";
  /** Relatórios pelo WhatsApp da VYZ (semanal desde o Básico; diário e alertas no Avançado/Personalizado). */
  whatsappReports: boolean;
  /** Nível do WhatsApp: "none" (sem acesso), "weekly" (Básico/Padrão: semanal + boas-vindas), "full" (Avançado/Personalizado: semanal, diário e alertas). */
  whatsappLevel: "none" | "weekly" | "full";
  /** Limite de números no WhatsApp: Básico = 1 na conta toda; Padrão = 1/espaço; Avançado = 3/espaço; Personalizado = 10/espaço. */
  whatsappNumberLimit: { mode: "account" | "per_space"; limit: number };
  /** Otimizações automáticas nas plataformas. Desligado em todos os planos: o VYZ só sugere (ver OPTIMIZE_WRITES). */
  autoOptimize: boolean;
  // Quantidades (ver docs/PENDENCIAS.md)
  maxDashboards: number;
  maxLandingPages: number;
  /** Pessoas com acesso ao workspace (membros; convites pendentes também contam). UNLIMITED_MEMBERS = ilimitado. */
  maxMembers: number;
  /**
   * Contas da mesma plataforma em cada projeto (ex.: 3 contas de Meta Ads no mesmo cliente).
   * Básico 1, Padrão 3, Avançado e Personalizado 40. O banco confere
   * (plan_entitlements.max_accounts_per_platform, que aceita de 1 a 50).
   */
  maxAccountsPerPlatform: number;
};

// Quantos visuais de dashboard cada plano libera (os modelos oferecidos: visual + objetivo
// + contas, em templates/dashboards/composed). Os modelos antigos não são mais oferecidos.
const RANK_OF = (t: Tier) => ({ base: 0, pro: 1, avancado: 2, personalizado: 3 })[t];
const dashCount = (t: Tier) => VISUALS.filter((x) => RANK_OF(x.tier) <= RANK_OF(t)).length;
const lpCount = (t: Tier) => LANDING_TEMPLATES.filter((x) => RANK_OF(x.tier) <= RANK_OF(t)).length;

/**
 * Usuários dos planos sem limite (Padrão, Avançado e Personalizado). O banco grava este
 * número em plan_entitlements.max_members (o trigger guard_member_limit confere um número);
 * na tela ele nunca aparece: vale "usuários ilimitados" (membersLabel, unlimitedMembers).
 */
export const UNLIMITED_MEMBERS = 1000;

export const ENTITLEMENTS: Record<Tier, Entitlements> = {
  base: { dashboardTemplates: dashCount("base"), landingTemplates: lpCount("base"), platforms: "all", pages: "base", creatives: "list", whiteLabel: true, audio: "none", customDashboards: false, agentChat: true, agentAi: false, agentVoice: false, todo: "basic", whatsappReports: true, whatsappLevel: "weekly", whatsappNumberLimit: { mode: "account", limit: 1 }, autoOptimize: false, maxDashboards: 3, maxLandingPages: 1, maxMembers: 1, maxAccountsPerPlatform: 1 },
  pro: { dashboardTemplates: dashCount("pro"), landingTemplates: lpCount("pro"), platforms: "all", pages: "pro", creatives: "gallery", whiteLabel: true, audio: "none", customDashboards: false, agentChat: true, agentAi: true, agentVoice: false, todo: "basic", whatsappReports: true, whatsappLevel: "weekly", whatsappNumberLimit: { mode: "per_space", limit: 1 }, autoOptimize: false, maxDashboards: 10, maxLandingPages: 3, maxMembers: UNLIMITED_MEMBERS, maxAccountsPerPlatform: 3 },
  avancado: { dashboardTemplates: dashCount("avancado"), landingTemplates: lpCount("avancado"), platforms: "all", pages: "avancado", creatives: "compare", whiteLabel: true, audio: "soon", customDashboards: false, agentChat: true, agentAi: true, agentVoice: true, todo: "full", whatsappReports: true, whatsappLevel: "full", whatsappNumberLimit: { mode: "per_space", limit: 3 }, autoOptimize: false, maxDashboards: 40, maxLandingPages: 10, maxMembers: UNLIMITED_MEMBERS, maxAccountsPerPlatform: 20 },
  personalizado: { dashboardTemplates: dashCount("personalizado"), landingTemplates: lpCount("personalizado"), platforms: "all", pages: "avancado", creatives: "compare", whiteLabel: true, audio: "soon", customDashboards: true, agentChat: true, agentAi: true, agentVoice: true, todo: "full", whatsappReports: true, whatsappLevel: "full", whatsappNumberLimit: { mode: "per_space", limit: 10 }, autoOptimize: false, maxDashboards: 100, maxLandingPages: 10, maxMembers: UNLIMITED_MEMBERS, maxAccountsPerPlatform: 40 },
};

/** O que a página de Criativos mostra neste plano (sem plano: só a lista). */
export const creativesLevel = (tier: Tier | null | undefined): Entitlements["creatives"] => (tier ? ENTITLEMENTS[tier].creatives : "list");

/** Workspaces ilimitados (Avançado e Personalizado): o painel mostra só o uso, sem total. */
export const unlimitedProjects = (tier: Tier | null | undefined): boolean => tier === "avancado" || tier === "personalizado";

/** Usuários ilimitados (Padrão, Avançado e Personalizado): o painel mostra só o uso, sem total. */
export const unlimitedMembers = (tier: Tier | null | undefined): boolean => !!tier && ENTITLEMENTS[tier].maxMembers >= UNLIMITED_MEMBERS;

/** O limite de usuários lido do banco (max_members) é o "ilimitado"? */
export const isUnlimitedMemberLimit = (limit: number | null | undefined): boolean => limit == null || limit >= UNLIMITED_MEMBERS;

/** Como o limite de usuários aparece na tela: "1 usuário"; nos outros planos, "usuários ilimitados". */
export function membersLabel(tier: Tier, opts: { capital?: boolean } = {}): string {
  const n = ENTITLEMENTS[tier].maxMembers;
  const text = unlimitedMembers(tier) ? "usuários ilimitados" : `${n} ${n === 1 ? "usuário" : "usuários"}`;
  return opts.capital ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Limite de workspaces sem número (planos ilimitados: só acima de 200, o máximo que a assinatura grava). */
export const PROJECT_LIMIT_HIDDEN_MESSAGE = "Você chegou ao limite do seu plano. Fale com a gente para ampliar.";

/** O plano `tier` cobre o que exige `required`? */
export function canUse(tier: Tier, required: Tier): boolean {
  return RANK[tier] >= RANK[required];
}

/**
 * Páginas personalizadas do dashboard (o editor cria uma página em branco, com o nome que a
 * pessoa der): só no Avançado e no Personalizado, até CUSTOM_PAGES_MAX por dashboard. Vale o
 * plano das páginas (Entitlements.pages), o mesmo que o banco confere ao gravar a página
 * (dashboard_page_types.min_plan_id das vagas personalizada-N). Ocultar página vale em todos.
 */
export const canAddCustomPages = (pagesTier: Tier | null | undefined): boolean => !!pagesTier && canUse(pagesTier, CUSTOM_PAGES_TIER);

/** Rótulo do bloqueio: "Disponível no Pro". */
export function availableIn(required: Tier): string {
  return `Disponível no ${TIER_LABEL[required]}`;
}

/** "5 templates de dashboard · 3 de landing page" (cartões da LP). */
export function templateCountsLabel(tier: Tier): string {
  const e = ENTITLEMENTS[tier];
  return `${e.dashboardTemplates} visuais de dashboard · ${e.landingTemplates} de landing page`;
}

/** Como o limite de contas aparece na tela: "1 conta de cada plataforma por cliente"; "Até 20 contas de cada plataforma por cliente". */
export function accountsLabel(tier: Tier): string {
  const n = ENTITLEMENTS[tier].maxAccountsPerPlatform;
  return n === 1 ? "1 conta de cada plataforma por cliente" : `Até ${n} contas de cada plataforma por cliente`;
}

/** Uma linha de plano com a sua dica (PLAN_TIPS). */
export type PlanLine = { text: string; tip: PlanTipId };

/**
 * As quatro quantidades de cada plano, sempre nesta ordem e com as mesmas palavras, para
 * comparar de relance: clientes (workspaces), contas conectadas por cliente, dashboards e
 * usuários. Abrem os cartões do site; o paywall do app repete os mesmos textos
 * (STORE_PLAN_HIGHLIGHTS, conferido em entitlements.test.ts).
 */
export function planQuantities(tier: PlanId): PlanLine[] {
  return [
    { tip: "workspaces", text: `${projectsLabel(tier, { capital: true })} (clientes)` },
    { tip: "accounts", text: accountsLabel(tier) },
    { tip: "dashboards", text: `Até ${ENTITLEMENTS[tier].maxDashboards} dashboards` },
    { tip: "members", text: membersLabel(tier, { capital: true }) },
  ];
}

/** Colunas da tabela de limites: o Personalizado é sob consulta e fica fora dela. */
export const LIMIT_TIERS: Tier[] = ["base", "pro", "avancado"];

/** Linha da tabela de limites: o rótulo, a dica em linguagem simples (PLAN_TIPS) e o valor em cada plano. */
type LimitRow = { label: string; tip: string; value: (t: Tier) => string };

/** Linhas da tabela de limites (página Plano e documentação). As quantidades vêm primeiro, na ordem dos cartões do site. */
export const LIMIT_ROWS: LimitRow[] = [
  { label: "Workspaces (clientes)", tip: PLAN_TIPS.workspaces, value: (t) => (unlimitedProjects(t) ? "ilimitados" : `até ${PLAN_PROJECTS[t as PlanId]}`) },
  { label: "Contas de cada plataforma por cliente", tip: PLAN_TIPS.accounts, value: (t) => (ENTITLEMENTS[t].maxAccountsPerPlatform === 1 ? "1" : `até ${ENTITLEMENTS[t].maxAccountsPerPlatform}`) },
  { label: "Dashboards", tip: PLAN_TIPS.dashboards, value: (t) => `até ${ENTITLEMENTS[t].maxDashboards}` },
  { label: "Usuários", tip: PLAN_TIPS.members, value: (t) => (unlimitedMembers(t) ? "ilimitados" : String(ENTITLEMENTS[t].maxMembers)) },
  ...(SHOW_LANDING_PAGES ? [{ label: "Landing pages publicadas", tip: PLAN_TIPS.landingPages, value: (t: Tier) => String(ENTITLEMENTS[t].maxLandingPages) }] : []),
  { label: "Templates de dashboard", tip: PLAN_TIPS.visuals, value: (t) => String(ENTITLEMENTS[t].dashboardTemplates) },
  ...(SHOW_LANDING_PAGES ? [{ label: "Templates de landing page", tip: PLAN_TIPS.landingTemplates, value: (t: Tier) => String(ENTITLEMENTS[t].landingTemplates) }] : []),
  // sem restrição: todas em todos os planos (as que ainda não estão prontas entram quando ficarem)
  { label: "Plataformas", tip: PLAN_TIPS.platforms, value: () => "todas" },
  {
    label: "Páginas do dashboard",
    tip: PLAN_TIPS.pages,
    value: (t) => ({ base: "essenciais", pro: "+ Padrão", avancado: "todas", personalizado: "todas" })[t],
  },
  { label: "Páginas personalizadas", tip: PLAN_TIPS.customPages, value: (t) => (canAddCustomPages(ENTITLEMENTS[t].pages) ? `até ${CUSTOM_PAGES_MAX} por dashboard` : "não") },
  {
    label: "Criativos",
    tip: PLAN_TIPS.creatives,
    value: (t) => ({ list: "lista", gallery: "galeria com preview", compare: "galeria + comparativo" })[ENTITLEMENTS[t].creatives],
  },
  { label: "Marca própria (white-label)", tip: PLAN_TIPS.whiteLabel, value: (t) => (ENTITLEMENTS[t].whiteLabel ? "incluso" : "não") },
  { label: "Assistente VYZ", tip: PLAN_TIPS.assistant, value: (t) => (ENTITLEMENTS[t].agentVoice ? "IA + voz" : ENTITLEMENTS[t].agentAi ? "chat com IA" : "chat") },
  { label: "Integre com sua IA (MCP)", tip: PLAN_TIPS.mcp, value: (t) => (t === "base" ? "—" : "em breve") },
];
