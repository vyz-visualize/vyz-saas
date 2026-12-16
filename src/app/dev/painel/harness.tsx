"use client";

// Sessão e dados de exemplo para ver o painel sem banco. ?tela= escolhe a página,
// ?papel=viewer troca o papel e ?plano=base|pro|avancado troca o plano; ?tour=1 mostra o tour do painel.
// ?org=compartilhada abre a organização de outra pessoa (convidado como Editor), com a faixa de aviso.
// No editor (?tela=editor): &personalizadas=Nome A,Nome B (páginas personalizadas que já existem),
// &ocultas=funil (páginas ocultas) e &aba=paginas|metas (aba aberta; com &campo=verba|margem|meta, o campo com o cursor). Criar página e o Personalizar gravam só na memória.

import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { CUSTOM_PAGE_IDS, nextCustomPageId } from "@/features/templates/custom-pages";
import type { PageId } from "@/features/templates/types";
import { AdminDashboard } from "@/features/admin/AdminDashboard";
import type { AdminReport, RevenueBlock } from "@/features/admin/types";
import type { AdminUserRow } from "@/features/admin/users";
import { UsersManager } from "@/features/admin/UsersManager";
import { DEFAULT_SETTINGS } from "@/features/dashboards/data";
import { DashboardsList } from "@/features/dashboards/DashboardsList";
import { DashboardEditor } from "@/features/dashboards/editor/DashboardEditor";
import type { DashboardDetail, DashboardListItem } from "@/features/dashboards/model";
import { ENTITLEMENTS, TIER_LABEL, type Tier } from "@/features/pricing/entitlements";
import { PLAN_PROJECTS } from "@/features/pricing/pricing";
import { ProjectsPage } from "@/features/projects/ProjectsPage";
import type { ProjectsState } from "@/features/projects/types";
import { AppShell } from "@/features/workspace/AppShell";
import type { HomeData, SettingsData } from "@/features/workspace/dto";
import { activityLabel } from "@/features/workspace/history";
import { HomePage } from "@/features/workspace/HomePage";
import type { MemberRole, WorkspaceSession } from "@/features/workspace/session";
import { SettingsPage } from "@/features/workspace/SettingsPage";
import { Upsell } from "@/features/workspace/Upsell";
import { PlanPage } from "@/features/workspace/PlanPage";
import { WorkspaceProvider } from "@/features/workspace/WorkspaceProvider";
import type { BillingOverview } from "@/server/billing/queries";
import { NO_COVER } from "@/features/dashboards/cover";
import { DashboardLoading } from "@/features/dashboards/DashboardLoading";
import { DataHarness } from "../dados/harness";
import { benchPreviews } from "./preview-bench";
import { SCREENS_DADOS } from "./screens-dados";
import { SCREENS_TAREFAS } from "./screens-tarefas";
import { AURORA_LOGO, BENCH_PROJECTS, P1, P2, P3, SCREENS_WORKSPACE } from "./screens-workspace";
import type { Screen } from "./types";

const NOW = "2026-11-13T15:00:00.000Z";
const at = (min: number) => new Date(Date.parse(NOW) - min * 60_000).toISOString();
const day = (ago: number) => new Date(Date.parse(NOW) - ago * 86_400_000).toISOString();

const SHARED_PROJECTS = [
  { id: "00000000-0000-4000-8000-0000000000a1", name: "Costa Imóveis", color: "#7c3aed" },
  { id: "00000000-0000-4000-8000-0000000000a2", name: "Costa Consórcios", color: "#0ea5a0" },
];

const SECOND_OWN = [
  { id: "00000000-0000-4000-8000-0000000000b1", name: "Workspace 1", color: "#dc2626" },
  { id: "00000000-0000-4000-8000-0000000000b2", name: "Workspace 2", color: "#c2410c" },
];

function session(tier: Exclude<Tier, "personalizado">, role: MemberRole, sharedOpen = false): WorkspaceSession {
  if (sharedOpen) {
    const base = session(tier, "owner");
    return {
      ...base,
      workspace: { ...base.workspace, id: "ws2", name: "Marina Costa", slug: "marina-costa" },
      role: "member",
      memberships: [
        { id: "ws1", name: "Agência Exemplo", role: "owner", plan: "Padrão", projects: BENCH_PROJECTS },
        { id: "ws4", name: "AGÊNCIA EXEMPLO", role: "owner", plan: "Sem plano", projects: SECOND_OWN },
        { id: "ws2", name: "Marina Costa", role: "member", plan: "Avançado", projects: SHARED_PROJECTS },
        { id: "ws3", name: "Clínica Bem Estar", role: "viewer", plan: "Básico", projects: [] },
      ],
      projects: SHARED_PROJECTS,
      currentProjectId: SHARED_PROJECTS[0].id,
    };
  }
  return {
    user: { id: "u1", email: "pedro@exemplo.com", fullName: "Pedro Freitas", avatarUrl: null },
    workspace: { id: "ws1", name: "Agência Exemplo", slug: "agencia-exemplo", businessTypeId: "ecommerce", brandColor: "#4B5320", brandLogoUrl: null, hideVyzBrand: false, onboardingStep: "done", onboardingCompletedAt: NOW, timezone: "America/Sao_Paulo", currency: "BRL", product: "dash" },
    role,
    access: { hasAccess: true, tier, status: "active", interval: "year", accountsQuantity: PLAN_PROJECTS[tier], currentPeriodEnd: day(-200), cancelAtPeriodEnd: false, entitlements: ENTITLEMENTS[tier] },
    usage: { dashboards: 4, landingPages: 0, publishedLandingPages: 0, enabledAdAccounts: 5, billableAccounts: 5, activeConnections: 2, projects: 3 },
    memberships: [
      { id: "ws1", name: "Agência Exemplo", role, plan: TIER_LABEL[tier], projects: BENCH_PROJECTS },
      // a segunda organização própria, de nome parecido (o caso que confundia no seletor)
      { id: "ws4", name: "AGÊNCIA EXEMPLO", role: "owner", plan: "Sem plano", projects: SECOND_OWN },
      { id: "ws2", name: "Marina Costa", role: "member", plan: "Avançado", projects: SHARED_PROJECTS },
      { id: "ws3", name: "Clínica Bem Estar", role: "viewer", plan: "Básico", projects: [] },
    ],
    projects: BENCH_PROJECTS,
    currentProjectId: P1,
  };
}

const HOME: HomeData = {
  now: NOW,
  recent: [
    { kind: "dashboard", id: "d1", title: "Loja Aurora · Vendas", sub: "Loja Aurora · VYZ · E-commerce", href: "/painel/dashboards/d1", updatedAt: at(12) },
    { kind: "dashboard", id: "d2", title: "Clínica Sol · Leads", sub: "Clínica Sol · Lavanda · Leads", href: "/painel/dashboards/d2", updatedAt: at(190) },
    { kind: "dashboard", id: "d3", title: "Imobiliária Vista · Captação", sub: "Imobiliária Vista · Pulso · Imobiliário", href: "/painel/dashboards/d3", updatedAt: at(60 * 26) },
    { kind: "dashboard", id: "d4", title: "Aurora · Black Friday", sub: "Loja Aurora · VYZ · E-commerce", href: "/painel/dashboards/d4", updatedAt: at(60 * 24 * 4) },
  ],
  connections: [
    { provider: "meta", name: "Meta Ads", connected: true, lapsed: false, enabledCount: 3, accountsCount: 6, lastSyncedAt: at(42), syncFailed: false, syncing: false },
    { provider: "google", name: "Google Ads", connected: true, lapsed: false, enabledCount: 2, accountsCount: 4, lastSyncedAt: at(180), syncFailed: true, syncing: false },
  ],
  activeShareLinks: 2,
  realDashboards: 3,
  firstRealDashboardHref: "/painel/dashboards/d1",
  guides: { available: false, rows: [] },
  tools: { reset: false, replay: false },
};

// conta nova: nada conectado, checklist aberto
const HOME_NEW: HomeData = {
  ...HOME,
  recent: [],
  connections: [
    { provider: "meta", name: "Meta Ads", connected: false, lapsed: false, enabledCount: 0, accountsCount: 0, lastSyncedAt: null, syncFailed: false, syncing: false },
    { provider: "google", name: "Google Ads", connected: false, lapsed: false, enabledCount: 0, accountsCount: 0, lastSyncedAt: null, syncFailed: false, syncing: false },
  ],
  activeShareLinks: 0,
  realDashboards: 0,
  firstRealDashboardHref: null,
};

const PROJECTS: ProjectsState = {
  projects: [
    { id: P1, name: "Loja Aurora", createdAt: day(90), logoUrl: AURORA_LOGO, enabledAccounts: 5, dashboards: 2, client: { status: "usando", lastVisitAt: at(60 * 26), visits30: 14 } },
    { id: P2, name: "Clínica Sol", createdAt: day(40), color: "#2563eb", enabledAccounts: 1, dashboards: 1, client: { status: "parado", lastVisitAt: day(26), visits30: 1 } },
    { id: P3, name: "Imobiliária Vista do Parque Empreendimentos", createdAt: day(8), enabledAccounts: 1, dashboards: 1, client: null },
  ],
  now: NOW,
  quantity: PLAN_PROJECTS.pro,
  maxAccountsPerPlatform: 3,
  canEdit: true,
  canArchive: true,
};

const dash = (id: string, templateId: string, name: string, client: string, real: boolean | "meta+google"): DashboardListItem => ({
  id,
  templateId,
  name,
  client,
  pages: ["visao-geral", "campanhas", "funil"],
  settings: { ...DEFAULT_SETTINGS, goal: 12_000_000, budget: 3_000_000 },
  live: false,
  sources: real
    ? [
        { id: `${id}-a`, name: `${client} · Meta`, platformId: "meta", isEnabled: true },
        ...(real === "meta+google" ? [{ id: `${id}-b`, name: `${client} · Google Ads`, platformId: "google" as const, isEnabled: true }] : []),
      ]
    : [],
  createdAt: day(30),
  updatedAt: day(1),
});

const DASHBOARDS: DashboardListItem[] = [
  dash("d1", "vyz-ecommerce", "Loja Aurora · Vendas", "Loja Aurora", true),
  dash("d2", "lavanda-leads", "Clínica Sol · Leads", "Clínica Sol", true),
  dash("d3", "pulso-imob", "Imobiliária Vista · Captação", "Imobiliária Vista", false),
  dash("d4", "vyz-ecommerce", "Aurora · Black Friday", "Loja Aurora", false),
  // prévia com números "reais" de mentira (preview-bench.ts): outros visuais, duas plataformas e um sem dado nenhum
  dash("d5", "noturno-ecommerce", "Aurora Outlet · Vendas", "Aurora Outlet", "meta+google"),
  dash("d6", "pulso-leads", "Escola Horizonte · Matrículas", "Escola Horizonte", true),
  dash("d7-vazio", "areia-ecommerce", "Café Grão · Vendas", "Café Grão", true),
  dash("d8", "fachada-imob", "Vista do Parque · Lançamento", "Imobiliária Vista", true),
  dash("d9", "vyz-leads", "Academia Ritmo · Leads", "Academia Ritmo", "meta+google"),
];

// a fila guarda o que chegou por função de busca: uma por combinação pedida na bancada
const PREVIEWS = new Map<string, ReturnType<typeof benchPreviews>>();
function previewsWith(delay: number, fail: boolean) {
  const key = `${delay}:${fail}`;
  if (!PREVIEWS.has(key)) PREVIEWS.set(key, benchPreviews(DASHBOARDS, delay, fail));
  return PREVIEWS.get(key)!;
}

const revenue = (mrr: number, subs: number): RevenueBlock => ({ mrr: { BRL: mrr }, subscribers: subs, revenue30: { BRL: Math.round(mrr * 1.08) }, churned30: Math.round(subs * 0.04), churnRate: 3.8, refunds30: { BRL: 219.9 }, refundCount30: 1, trials: 2 });

const REPORT: AdminReport = {
  generatedAt: NOW,
  users: {
    ok: true,
    data: {
      total: 482,
      new7: 37,
      new30: 141,
      newPrev7: 29,
      active7: 163,
      active30: 311,
      workspacesWithPlan: 96,
      signupsByDay: Array.from({ length: 30 }, (_, i) => ({ date: day(29 - i).slice(0, 10), n: (i * 7) % 11 })),
      cohorts: [0, 1, 2, 3, 4].map((w) => ({ week: day(7 * (w + 1)).slice(0, 10), size: 28 + w * 3, returned: 11 + w })),
    },
  },
  ga4: {
    ok: true,
    data: {
      active1: 84,
      active7: 402,
      active28: 1310,
      newUsers28: 921,
      sessions28: 3480,
      topSources: [
        { source: "google / organic", users: 412 },
        { source: "instagram / paid", users: 288 },
        { source: "(direct) / (none)", users: 201 },
        { source: "facebook / paid", users: 97 },
      ],
      cohorts: [0, 1, 2, 3].map((w) => ({ week: `Sem. ${46 - w}`, size: 180 + w * 12, weeks: [100, 38 - w, 27 - w, 21, 17] })),
    },
  },
  stripe: { ok: true, data: revenue(18_420.5, 71) },
  appStore: { ok: true, data: revenue(4_210, 19) },
  googlePlay: { ok: false, reason: "Sem credencial do Google Play (GOOGLE_SERVICE_ACCOUNT_PATH)." },
  revenueCat: { ok: true, data: { ...revenue(5_830, 25), note: "Soma App Store e Google Play, pela RevenueCat." } },
};

const USERS: AdminUserRow[] = [
  { id: "a1", email: "ana@lojaaurora.com.br", name: "Ana Prado", createdAt: day(120), lastSignInAt: day(0), signIns: 84, banned: false, workspace: { id: "w1", name: "Loja Aurora", role: "owner" }, plan: { id: "avancado", tier: "avancado", status: "active", provider: "stripe", periodEnd: day(-140), courtesy: false }, openCheckout: null },
  { id: "a2", email: "bruno@clinicasol.com", name: "Bruno Lima", createdAt: day(60), lastSignInAt: day(1), signIns: 31, banned: false, workspace: { id: "w2", name: "Clínica Sol", role: "owner" }, otherOrgs: [{ id: "w9", name: "Clínica Sol Teste", planId: "base" }], plan: { id: "pro", tier: "pro", status: "active", provider: "cortesia", periodEnd: day(-300), courtesy: true }, openCheckout: null },
  { id: "a3", email: "carla.souza.marketing@imobiliariavistadoparque.com.br", name: "Carla Souza", createdAt: day(14), lastSignInAt: day(6), signIns: 4, banned: false, workspace: null, plan: null, openCheckout: { id: "c1", planId: "pro", createdAt: day(13) } },
  { id: "a4", email: "diego@agencia.dev", name: null, createdAt: day(9), lastSignInAt: null, signIns: 0, banned: false, workspace: null, plan: null, openCheckout: null },
  { id: "a5", email: "eva@exemplo.com", name: "Eva Martins", createdAt: day(200), lastSignInAt: day(90), signIns: 12, banned: true, workspace: { id: "w5", name: "Estúdio Eva", role: "owner" }, plan: null, openCheckout: null },
  { id: "a6", email: "fabio@exemplo.com", name: "Fábio Reis", createdAt: day(33), lastSignInAt: day(2), signIns: 19, banned: false, workspace: { id: "w1", name: "Loja Aurora", role: "member" }, plan: { id: "avancado", tier: "avancado", status: "active", provider: "app_store", periodEnd: day(-20), courtesy: false }, openCheckout: null },
];

const EVENTS = ["dashboard.metrics_changed", "dashboard.viewed", "sync.finished", "dashboard.template_changed", "share_link.created", "dashboard.updated", "project.renamed", "integration.connected", "dashboard.created", "billing.checkout_completed"];

const SETTINGS: SettingsData = {
  now: NOW,
  profile: { fullName: "Pedro Freitas", email: "pedro@exemplo.com", phone: null },
  team: [
    { userId: "u1", name: "Pedro Freitas", email: "pedro@exemplo.com", role: "owner", joinedAt: day(30), isYou: true },
    { userId: "u2", name: "Marina Alves", email: "marina@exemplo.com", role: "member", joinedAt: day(12), isYou: false },
  ],
  invitations: [{ id: "i1", email: "novo@exemplo.com", role: "viewer", expiresAt: day(-5) }],
  access: Array.from({ length: 8 }, (_, i) => ({ id: i + 1, at: at(i * 95 + 3), label: i % 4 === 3 ? "Saiu da conta" : "Entrou com e-mail e senha", tone: "neutral" as const, device: i % 2 ? "Safari no iPhone" : "Chrome no macOS", ip: `189.40.12.${10 + i}` })),
  activity: EVENTS.map((e, i) => ({ id: `a${i}`, at: at(i * 47 + 2), label: activityLabel(e, e.startsWith("integration.") ? { provider: "meta" } : {}), tone: "neutral" as const, actorName: i % 3 === 2 ? null : "Pedro Freitas" })),
};

const BILLING: BillingOverview = {
  workspaceId: "ws1",
  provider: "mock",
  canManage: true,
  subscription: {
    id: "s1",
    tier: "pro",
    product: "dash",
    status: "active",
    interval: "year",
    accountsQuantity: 5,
    currentPeriodStart: day(165),
    currentPeriodEnd: day(-200),
    cancelAtPeriodEnd: false,
    createdAt: day(165),
    items: [{ id: "i1", kind: "plan", label: "Plano Padrão · até 5 workspaces", quantity: 1, monthlyCents: 12499 }],
    monthlyCents: 12499,
    extrasMonthlyCents: 0,
    recurringCents: 149990,
  },
  customer: { email: "pedro@exemplo.com", legalName: "Agência Exemplo Ltda", taxId: null, phone: null },
  invoices: [
    { id: "f1", status: "paid", description: null, totalCents: 149990, amountPaidCents: 149990, currency: "BRL", lines: [{ label: "Plano Padrão anual", quantity: 1, amountCents: 149990 }], periodStart: day(165), periodEnd: day(-200), paidAt: day(165), createdAt: day(165), hostedUrl: null, pdfUrl: null },
    { id: "f2", status: "paid", description: null, totalCents: 4990, amountPaidCents: 4990, currency: "BRL", lines: [{ label: "Plano Básico mensal", quantity: 1, amountCents: 4990 }], periodStart: day(196), periodEnd: day(165), paidAt: day(196), createdAt: day(196), hostedUrl: null, pdfUrl: null },
    { id: "f3", status: "open", description: null, totalCents: 190000, amountPaidCents: 0, currency: "BRL", lines: [{ label: "Dashboard sob medida", quantity: 1, amountCents: 190000 }], periodStart: null, periodEnd: null, paidAt: null, createdAt: day(3), hostedUrl: null, pdfUrl: null },
  ],
  transactions: [
    { id: "t1", kind: "charge", status: "succeeded", amountCents: 149990, currency: "BRL", method: "card", cardBrand: "visa", cardLast4: "4242", failureMessage: null, processedAt: day(165), createdAt: day(165) },
    { id: "t2", kind: "charge", status: "failed", amountCents: 149990, currency: "BRL", method: "card", cardBrand: "mastercard", cardLast4: "5100", failureMessage: "Cartão recusado pelo banco", processedAt: day(166), createdAt: day(166) },
    { id: "t3", kind: "charge", status: "succeeded", amountCents: 4990, currency: "BRL", method: "pix", cardBrand: null, cardLast4: null, failureMessage: null, processedAt: day(196), createdAt: day(196) },
  ],
  timeline: [
    { id: 3, change: "plan_changed" as BillingOverview["timeline"][number]["change"], label: "Plano trocado de Básico para Padrão", actorName: "Pedro Freitas", createdAt: day(165) },
    { id: 2, change: "plan_changed" as BillingOverview["timeline"][number]["change"], label: "Período trocado de mensal para anual", actorName: "Pedro Freitas", createdAt: day(165) },
    { id: 1, change: "plan_changed" as BillingOverview["timeline"][number]["change"], label: "Assinatura criada no Básico", actorName: null, createdAt: day(196) },
  ],
  serviceOrders: [{ id: "o1", itemId: "dash_custom", label: "Dashboard sob medida", quantity: 1, status: "in_progress", createdAt: day(3), deliveredAt: null }],
};
const PLAN_USAGE = { projects: 3, dashboards: 4, publishedLandingPages: 0, enabledPlatforms: ["meta", "google"] };

// contas para o assistente de novo dashboard: Meta com 2 ativas (já vêm marcadas) e Google com 4 (a pessoa escolhe)
const WIZARD_SOURCES = [
  { id: "wm1", name: "Loja Aurora · Meta", platformId: "meta" as const, isEnabled: true, businessName: "BM Aurora", lastSyncedAt: NOW },
  { id: "wm2", name: "Aurora Outlet · Meta", platformId: "meta" as const, isEnabled: true, businessName: "BM Aurora", lastSyncedAt: NOW },
  ...[1, 2, 3, 4].map((n) => ({ id: `wg${n}`, name: `Google Ads ${n}`, platformId: "google" as const, isEnabled: true, businessName: "MCC Agência", lastSyncedAt: NOW })),
];

const SCREENS: Record<string, Screen> = {
  ...SCREENS_DADOS,
  ...SCREENS_TAREFAS,
  ...SCREENS_WORKSPACE,
  inicio: {
    path: "/painel",
    node: () => (
      <div className="space-y-10">
        <HomePage data={HOME} projects={PROJECTS.projects} />
        <Upsell />
      </div>
    ),
  },
  "inicio-novo": { path: "/painel", node: () => <HomePage data={HOME_NEW} /> },
  workspaces: { path: "/painel/workspaces", node: () => <ProjectsPage state={PROJECTS} /> },
  "workspaces-vazio": { path: "/painel/workspaces", node: () => <ProjectsPage state={{ ...PROJECTS, projects: [] }} /> },
  // todos os workspaces do plano em uso (no Avançado, a mensagem sem o teto)
  "workspaces-cheio": { path: "/painel/workspaces", node: () => <ProjectsPage state={{ ...PROJECTS, quantity: PROJECTS.projects.length }} /> },
  dashboards: {
    path: "/painel/dashboards",
    node: (tier, role, params) => (
      <DashboardsList
        items={DASHBOARDS}
        limit={ENTITLEMENTS[tier].maxDashboards}
        planLabel={TIER_LABEL[tier]}
        canEdit={role !== "viewer"}
        sources={WIZARD_SOURCES}
        tier={tier}
        pagesTier={ENTITLEMENTS[tier].pages}
        hasProject
        brand={{ color: "#4B5320", logoUrl: null, canEdit: true }}
        // ?lento=N: cada lote de prévias demora N ms; ?falha=1: os pedidos falham
        loadPreviews={previewsWith(Number(params?.get("lento")) || 350, params?.get("falha") === "1")}
      />
    ),
  },
  plano: { path: "/painel/plano", node: () => <PlanPage overview={BILLING} usage={PLAN_USAGE} now={NOW} /> },
  configuracoes: { path: "/painel/configuracoes", node: () => <SettingsPage data={SETTINGS} /> },
  // tela cheia do dashboard (FocusShell): o conteúdo é o da bancada /dev/dados
  dashboard: { path: "/painel/dashboards/d1", node: () => <DataHarness /> },
  // a espera do dashboard (página e dados): silhueta com brilho e barra de progresso
  carregando: { path: "/painel/dashboards/d1", node: () => <DashboardLoading /> },
  interno: { path: "/painel/interno", node: () => <AdminDashboard report={REPORT} /> },
  usuarios: { path: "/painel/interno/usuarios", node: () => <UsersManager users={USERS} /> },
  // editor do dashboard (abas Páginas e "Marca e ajustes"; ?capa=1 mostra o painel da imagem de fundo, como num visual com capa); o Salvar não funciona sem banco
  editor: { path: "/painel/dashboards/d1/editar", node: (tier, _role, params) => <EditorBench tier={tier} params={params} /> },
};

const benchOk = async () => ({ ok: true as const, data: undefined });

/** O editor com um dashboard de exemplo. Criar página personalizada e o Personalizar da prévia gravam só na memória desta aba. */
function EditorBench({ tier, params }: { tier: Exclude<Tier, "personalizado">; params?: URLSearchParams }) {
  const names = (params?.get("personalizadas") ?? "").split(",").map((n) => n.trim()).filter(Boolean).slice(0, CUSTOM_PAGE_IDS.length);
  const custom = names.map((_, i) => CUSTOM_PAGE_IDS[i]);
  const allPages: PageId[] = [...DASHBOARDS[0].pages, ...custom];
  const hiddenPages = (params?.get("ocultas") ?? "").split(",").filter((p): p is PageId => allPages.includes(p as PageId));
  // as vagas já usadas (o servidor de verdade lê do banco)
  const used = useRef<string[]>(allPages);
  const dashboard: DashboardDetail = {
    ...DASHBOARDS[0],
    pages: allPages.filter((p) => !hiddenPages.includes(p)),
    allPages,
    hiddenPages,
    pageTitles: Object.fromEntries(custom.map((id, i) => [id, names[i]])),
    accounts: {},
    margin: null,
    metricPrefs: {},
    layout: {},
    metricGoals: [],
    logoUrl: null,
  };
  return (
    <DashboardEditor
      dashboard={dashboard}
      sources={[]}
      tier={tier}
      pagesTier={ENTITLEMENTS[tier].pages}
      whiteLabel={false}
      canArrange={tier === "avancado"}
      workspaceBrand={{ color: "#4B5320", logoUrl: null, hideVyz: false, canEdit: true }}
      preview={{}}
      initialTab={params?.get("aba") === "paginas" || params?.get("aba") === "metas" ? (params.get("aba") as "paginas" | "metas") : undefined}
      initialField={(["verba", "margem", "meta"] as const).find((c) => c === params?.get("campo"))}
      // ?capa=1: como num visual com capa (Fachada), com o painel da imagem de fundo
      cover={params?.get("capa") === "1" ? NO_COVER : undefined}
      actions={{
        saveLayout: benchOk,
        saveMetrics: benchOk,
        addCustomPage: async (_id, title) => {
          const id = nextCustomPageId(used.current);
          if (!id) return { ok: false, error: { code: "limit:custom_pages", message: "Este dashboard já tem 5 páginas personalizadas. Apague uma e salve para criar outra." } };
          used.current = [...used.current, id];
          return { ok: true, data: { id, title } };
        },
      }}
    />
  );
}

export function PanelHarness() {
  const params = useSearchParams();
  const key = params.get("tela") ?? "inicio";
  const screen = SCREENS[key];
  const plano = params.get("plano");
  const tier = plano === "base" || plano === "avancado" ? plano : "pro";
  const papel = params.get("papel");
  const role: MemberRole = papel === "viewer" || papel === "member" || papel === "admin" ? papel : "owner";
  if (!screen) return <p className="p-6">Tela &quot;{key}&quot; não existe. Opções: {Object.keys(SCREENS).join(", ")}.</p>;
  return (
    <WorkspaceProvider session={session(tier, role, params.get("org") === "compartilhada")}>
      <AppShell isAdmin previewPath={screen.path} simulatedBilling={params.get("simulado") === "1"} tour={params.get("tour") === "1" ? "preview" : false}>
        {screen.node(tier, role, params)}
      </AppShell>
    </WorkspaceProvider>
  );
}
