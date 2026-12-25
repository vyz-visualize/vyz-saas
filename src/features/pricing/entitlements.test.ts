import { VISUALS } from "@/features/templates/dashboards/composed";
import { describe, expect, it } from "vitest";
import { AVAILABLE_PLATFORMS, availablePlatformsText, PLATFORMS } from "@/features/accounts/platforms";
import { CONNECTIONS } from "@/features/accounts/connection-modes";
import { ALL_DASHBOARD_TEMPLATES } from "@/features/templates/live";
import { LANDING_TEMPLATES } from "@/features/templates/landing-pages";
import { PAGES } from "@/features/templates/pages";
import { STORE_PLAN_HIGHLIGHTS, STORE_PLAN_TIERS } from "@vyz/shared";
import { accountsLabel, canAddCustomPages, canUse, ENTITLEMENTS, isUnlimitedMemberLimit, LIMIT_ROWS, LIMIT_TIERS, membersLabel, planQuantities, templateCountsLabel, TIERS, UNLIMITED_MEMBERS, unlimitedMembers } from "./entitlements";
import { PLAN_TIPS } from "./plan-tips";

const count = (tier: (typeof TIERS)[number], list: { tier: string }[]) => list.filter((t) => canUse(tier, t.tier as never)).length;

describe("limites por plano", () => {
  it("contagem de templates bate com o cadastro", () => {
    for (const tier of TIERS) {
      expect(VISUALS.filter((v) => canUse(tier, v.tier)).length).toBe(ENTITLEMENTS[tier].dashboardTemplates);
      expect(count(tier, LANDING_TEMPLATES)).toBe(ENTITLEMENTS[tier].landingTemplates);
    }
  });

  it("rótulo dos cartões da LP", () => {
    expect(templateCountsLabel("base")).toBe("2 visuais de dashboard · 4 de landing page");
    expect(templateCountsLabel("pro")).toBe("3 visuais de dashboard · 8 de landing page");
    expect(templateCountsLabel("avancado")).toBe("7 visuais de dashboard · 13 de landing page");
  });

  it("todas as plataformas em todos os planos, sem restrição", () => {
    for (const t of TIERS) for (const p of Object.values(PLATFORMS)) expect(canUse(t, p.tier)).toBe(true);
    expect(TIERS.map((t) => ENTITLEMENTS[t].platforms)).toEqual(["all", "all", "all", "all"]);
    expect(LIMIT_TIERS.map((t) => LIMIT_ROWS.find((r) => r.label === "Plataformas")?.value(t))).toEqual(["todas", "todas", "todas"]);
  });

  it("as que funcionam hoje: anúncios, orgânico, GA4 e os CRMs", () => {
    expect(availablePlatformsText()).toBe("Meta Ads, Instagram, Facebook, Google Ads, YouTube, TikTok Ads, LinkedIn Ads, Mercado Ads, GA4, Search Console, Google Meu Negócio, RD Station, HubSpot, Pipedrive, Kommo, Salesforce, Hotmart, Kiwify, WooCommerce, Shopify, Nuvemshop, Eduzz, ActiveCampaign, Mailchimp, Klaviyo e RD Station Marketing");
    for (const id of AVAILABLE_PLATFORMS) expect(CONNECTIONS[id].status).toBe("live");
  });

  it("páginas: Base essenciais, Pro + Pro, Avançado todas", () => {
    expect(canUse("base", PAGES.publico.tier)).toBe(false);
    expect(canUse("pro", PAGES.publico.tier)).toBe(true);
    // Criativos é de todos os planos; a profundidade vem de ENTITLEMENTS.creatives
    expect(canUse("base", PAGES.criativos.tier)).toBe(true);
    expect(canUse("pro", PAGES["leads-crm"].tier)).toBe(false);
    expect(canUse("avancado", PAGES["leads-crm"].tier)).toBe(true);
  });

  it("marca própria (white-label) inclusa em todos os planos pagos desde o Básico", () => {
    expect(TIERS.filter((t) => ENTITLEMENTS[t].whiteLabel)).toEqual(["base", "pro", "avancado", "personalizado"]);
    expect(LIMIT_TIERS.map((t) => LIMIT_ROWS.find((r) => r.label === "Marca própria (white-label)")?.value(t))).toEqual(["incluso", "incluso", "incluso"]);
  });

  it("todo template usa só plataformas do próprio plano", () => {
    for (const t of ALL_DASHBOARD_TEMPLATES) for (const s of t.sources) expect(canUse(t.tier, PLATFORMS[s].tier)).toBe(true);
  });
});

describe("dashboards e usuários por plano", () => {
  it("dashboards: Básico 3, Padrão 10, Avançado 40, Personalizado 100", () => {
    expect(TIERS.map((t) => ENTITLEMENTS[t].maxDashboards)).toEqual([3, 10, 40, 100]);
  });

  it("usuários: Básico 1; os outros ilimitados (UNLIMITED_MEMBERS = 1000)", () => {
    expect(UNLIMITED_MEMBERS).toBe(1000);
    expect(TIERS.map((t) => ENTITLEMENTS[t].maxMembers)).toEqual([1, 1000, 1000, 1000]);
    expect(TIERS.map(unlimitedMembers)).toEqual([false, true, true, true]);
    expect(unlimitedMembers(null)).toBe(false);
  });

  it("membersLabel: \"1 usuário\" / \"usuários ilimitados\", sem o número interno", () => {
    expect(TIERS.map((t) => membersLabel(t))).toEqual(["1 usuário", "usuários ilimitados", "usuários ilimitados", "usuários ilimitados"]);
    expect(membersLabel("base", { capital: true })).toBe("1 usuário");
    expect(membersLabel("pro", { capital: true })).toBe("Usuários ilimitados");
  });

  it("limite lido do banco: 1000 ou mais (ou nulo) é ilimitado", () => {
    expect(isUnlimitedMemberLimit(1)).toBe(false);
    expect(isUnlimitedMemberLimit(5)).toBe(false);
    expect(isUnlimitedMemberLimit(1000)).toBe(true);
    expect(isUnlimitedMemberLimit(null)).toBe(true);
  });

  it("tabela de limites: Usuários \"1\" e \"ilimitados\"; o 1000 nunca aparece", () => {
    const row = (label: string) => LIMIT_ROWS.find((r) => r.label === label)!;
    expect(LIMIT_TIERS.map(row("Usuários").value)).toEqual(["1", "ilimitados", "ilimitados"]);
    expect(LIMIT_TIERS.map(row("Dashboards").value)).toEqual(["até 3", "até 10", "até 40"]);
    for (const r of LIMIT_ROWS) for (const t of TIERS) expect(r.value(t)).not.toContain("1000");
  });
});

describe("contas conectadas por plano", () => {
  it("contas de cada plataforma por cliente: Básico 1, Padrão 3, Avançado 20, Personalizado 40", () => {
    expect(TIERS.map((t) => ENTITLEMENTS[t].maxAccountsPerPlatform)).toEqual([1, 3, 20, 40]);
    // nenhum plano dá menos que o de baixo, e o banco aceita de 1 a 50 (check da coluna)
    const values = TIERS.map((t) => ENTITLEMENTS[t].maxAccountsPerPlatform);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
    for (const v of values) expect(v >= 1 && v <= 50).toBe(true);
  });

  it("accountsLabel: singular no Básico, \"Até N contas\" nos outros", () => {
    expect(TIERS.map(accountsLabel)).toEqual([
      "1 conta de cada plataforma por cliente",
      "Até 3 contas de cada plataforma por cliente",
      "Até 20 contas de cada plataforma por cliente",
      "Até 40 contas de cada plataforma por cliente",
    ]);
  });

  it("tabela de limites: a linha de contas mostra 1, até 3 e até 20", () => {
    const row = LIMIT_ROWS.find((r) => r.label === "Contas de cada plataforma por cliente")!;
    expect(LIMIT_TIERS.map(row.value)).toEqual(["1", "até 3", "até 20"]);
  });
});

describe("clareza dos planos: quantidades primeiro e dicas", () => {
  it("as quatro quantidades de cada plano, na mesma ordem e com as mesmas palavras", () => {
    expect(planQuantities("base").map((q) => q.text)).toEqual(["Até 3 workspaces (clientes)", "1 conta de cada plataforma por cliente", "Até 3 dashboards", "1 usuário"]);
    expect(planQuantities("pro").map((q) => q.text)).toEqual(["Até 5 workspaces (clientes)", "Até 3 contas de cada plataforma por cliente", "Até 10 dashboards", "Usuários ilimitados"]);
    expect(planQuantities("avancado").map((q) => q.text)).toEqual(["Workspaces ilimitados (clientes)", "Até 20 contas de cada plataforma por cliente", "Até 40 dashboards", "Usuários ilimitados"]);
    for (const t of STORE_PLAN_TIERS) expect(planQuantities(t).map((q) => q.tip)).toEqual(["workspaces", "accounts", "dashboards", "members"]);
  });

  it("o paywall do app abre com as mesmas quatro linhas do site", () => {
    for (const t of STORE_PLAN_TIERS) expect(STORE_PLAN_HIGHLIGHTS[t].slice(0, 4)).toEqual(planQuantities(t).map((q) => q.text));
  });

  it("o Avançado não fala mais em \"até 3 contas\"", () => {
    const texts = [...planQuantities("avancado").map((q) => q.text), ...STORE_PLAN_HIGHLIGHTS.avancado];
    for (const text of texts) expect(text).not.toMatch(/3 contas/);
  });

  it("a tabela de limites começa pelas quantidades, e toda linha tem dica", () => {
    expect(LIMIT_ROWS.slice(0, 4).map((r) => r.label)).toEqual(["Workspaces (clientes)", "Contas de cada plataforma por cliente", "Dashboards", "Usuários"]);
    for (const r of LIMIT_ROWS) expect(r.tip.length).toBeGreaterThan(40);
  });

  it("dicas e textos dos planos sem travessão", () => {
    for (const tip of Object.values(PLAN_TIPS)) expect(tip).not.toContain("\u2014");
    for (const t of STORE_PLAN_TIERS) for (const h of STORE_PLAN_HIGHLIGHTS[t]) expect(h).not.toContain("\u2014");
  });

  it("o paywall do app não cita outra loja nem meio de pagamento (revisão da Apple)", () => {
    // os mesmos termos de apps/mobile/scripts/audit-bundle.mjs
    const terms = ["Android", "Google Play", "Play Store", "Pix", "cartão", "cartao", "boleto", "assinar no site", "/assinar", "R$"];
    for (const t of STORE_PLAN_TIERS) for (const h of STORE_PLAN_HIGHLIGHTS[t]) for (const term of terms) expect(h).not.toContain(term);
  });
});

describe("páginas personalizadas por plano", () => {
  it("só o Avançado e o Personalizado criam; sem plano, não", () => {
    expect((["base", "pro", "avancado", "personalizado"] as const).map((t) => canAddCustomPages(ENTITLEMENTS[t].pages))).toEqual([false, false, true, true]);
    expect(canAddCustomPages(null)).toBe(false);
    expect(canAddCustomPages(undefined)).toBe(false);
  });

  it("a comparação de planos mostra a linha, com dica", () => {
    const row = LIMIT_ROWS.find((r) => r.label === "Páginas personalizadas")!;
    expect(LIMIT_TIERS.map((t) => row.value(t))).toEqual(["não", "não", "até 5 por dashboard"]);
    expect(row.tip).toBe(PLAN_TIPS.customPages);
    expect(row.tip).not.toContain("—");
  });
});

describe("Assistente VYZ com IA por plano", () => {
  it("libera IA a partir do Padrão (pro), mantendo Básico no chat local", () => {
    expect(TIERS.map((t) => ENTITLEMENTS[t].agentAi)).toEqual([false, true, true, true]);
    const row = LIMIT_ROWS.find((r) => r.label === "Assistente VYZ")!;
    expect(LIMIT_TIERS.map((t) => row.value(t))).toEqual(["chat", "chat com IA", "IA + voz"]);
    expect(STORE_PLAN_HIGHLIGHTS.pro.some((h) => /IA/i.test(h))).toBe(true);
  });
});
