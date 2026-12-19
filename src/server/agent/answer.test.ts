import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { AgentContext } from "@/features/agent/engine/types";
import { ENTITLEMENTS, TIER_LABEL } from "@/features/pricing/entitlements";
import type { WorkspaceSession } from "@/features/workspace/session";
import { answerAgent, canUseAgentAi, checkAgentQuota, quotaRulesFor } from "./answer";

function mockSession(tier: "base" | "pro" | "avancado" | "personalizado" | null, trial = false): WorkspaceSession {
  const effective = tier ?? "base";
  return {
    user: { id: "00000000-0000-0000-0000-000000000001", email: "gustavo@vyz.test", fullName: "Gustavo", avatarUrl: null },
    workspace: {
      id: "00000000-0000-0000-0000-000000000010",
      name: "Org Teste",
      slug: "org-teste",
      businessTypeId: null,
      brandColor: "#4B5320",
      brandLogoUrl: null,
      hideVyzBrand: false,
      onboardingStep: "done",
      onboardingCompletedAt: "2026-12-01T00:00:00Z",
      timezone: "America/Sao_Paulo",
      currency: "BRL",
      product: "dash",
    },
    role: "owner",
    access: {
      hasAccess: true,
      status: trial ? "trialing" : "active",
      interval: "month",
      tier,
      currentPeriodEnd: "2027-01-01T00:00:00Z",
      cancelAtPeriodEnd: false,
      accountsQuantity: 5,
      trial,
      trialEnded: false,
      entitlements: ENTITLEMENTS[effective],
    },
    usage: { dashboards: 1, landingPages: 0, publishedLandingPages: 0, enabledAdAccounts: 1, billableAccounts: 1, activeConnections: 1, projects: 1 },
    memberships: [],
    projects: [],
    currentProjectId: null,
  };
}

function mockCtx(tier: "base" | "pro" | "avancado" | "personalizado"): AgentContext {
  return {
    now: new Date("2026-12-19T12:00:00Z"),
    tier,
    tierLabel: TIER_LABEL[tier],
    ent: ENTITLEMENTS[tier],
    dashboards: [],
    landingPages: false,
    counts: { dashboards: 1, landingPublished: 0, accounts: 1, projects: 1, contractedProjects: 5 },
  };
}

describe("elegibilidade e cotas do VYZ com IA", () => {
  it("libera IA para pro, avancado, personalizado e teste grátis; bloqueia base fora do teste", () => {
    expect(canUseAgentAi("base", false)).toBe(false);
    expect(canUseAgentAi(null, false)).toBe(false);
    expect(canUseAgentAi("base", true)).toBe(true);
    expect(canUseAgentAi("pro", false)).toBe(true);
    expect(canUseAgentAi("avancado", false)).toBe(true);
    expect(canUseAgentAi("personalizado", false)).toBe(true);
  });

  it("mapeia corretamente as regras de cota por plano (teste grátis usa cota do Pro)", () => {
    expect(quotaRulesFor("base", false)).toBeNull();
    expect(quotaRulesFor("base", true)).toEqual({ hour: "agent_ai_pro_hour", day: "agent_ai_pro_day" });
    expect(quotaRulesFor("pro", false)).toEqual({ hour: "agent_ai_pro_hour", day: "agent_ai_pro_day" });
    expect(quotaRulesFor("avancado", false)).toEqual({ hour: "agent_ai_avancado_hour", day: "agent_ai_avancado_day" });
    expect(quotaRulesFor("personalizado", false)).toEqual({ hour: "agent_ai_personalizado_hour", day: "agent_ai_personalizado_day" });
  });

  it("bloqueia quando cota horária ou diária estoura", async () => {
    const hourBlock = await checkAgentQuota("pro", false, "u1", async (rule) => rule !== "agent_ai_pro_hour");
    expect(hourBlock).toEqual({ allowed: false, reason: "hour" });

    const dayBlock = await checkAgentQuota("pro", false, "u1", async (rule) => rule !== "agent_ai_pro_day");
    expect(dayBlock).toEqual({ allowed: false, reason: "day" });

    const ok = await checkAgentQuota("avancado", false, "u1", async () => true);
    expect(ok).toEqual({ allowed: true });
  });
});

describe("orquestrador answerAgent", () => {
  it("plano Básico (sem teste grátis) fica no LocalEngine sem chamar LLM", async () => {
    const runLlm = vi.fn();
    const res = await answerAgent({
      question: "Qual campanha está queimando verba?",
      session: mockSession("base", false),
      db: {} as never,
      deps: {
        loadContext: async () => mockCtx("base"),
        hasAiKey: () => true,
        runLlm,
        persistHistory: false,
      },
    });
    expect(res.engine).toBe("local");
    expect(runLlm).not.toHaveBeenCalled();
  });

  it("teste grátis ativo e plano Pro chamam o LLM quando há chave e cota", async () => {
    const runLlm = vi.fn(async () => ({
      answer: { text: "Campanha X teve **ROAS 4,2x**.", spoken: "Campanha X teve ROAS 4,2x.", understood: true },
      model: "claude-opus-5-5",
      toolsUsed: ["campanhas_ranking"],
      inputTokens: 120,
      outputTokens: 60,
      cacheReadTokens: 0,
      latencyMs: 320,
    }));

    const trialRes = await answerAgent({
      question: "Qual campanha teve melhor ROAS?",
      session: mockSession("base", true),
      db: {} as never,
      deps: {
        loadContext: async () => mockCtx("base"),
        hasAiKey: () => true,
        checkQuota: async () => true,
        runLlm,
        persistHistory: false,
      },
    });
    expect(trialRes.engine).toBe("llm");
    expect(trialRes.answer.text).toContain("ROAS 4,2x");

    const proRes = await answerAgent({
      question: "Analise minhas campanhas",
      session: mockSession("pro", false),
      db: {} as never,
      deps: {
        loadContext: async () => mockCtx("pro"),
        hasAiKey: () => true,
        checkQuota: async () => true,
        runLlm,
        persistHistory: false,
      },
    });
    expect(proRes.engine).toBe("llm");
    expect(runLlm).toHaveBeenCalledTimes(2);
  });

  it("estourar cota cai no LocalEngine com aviso curto sem lançar erro", async () => {
    const runLlm = vi.fn();
    const res = await answerAgent({
      question: "Quanto investi esse mês?",
      session: mockSession("pro", false),
      db: {} as never,
      deps: {
        loadContext: async () => mockCtx("pro"),
        hasAiKey: () => true,
        checkQuota: async () => false,
        runLlm,
        persistHistory: false,
      },
    });
    expect(res.engine).toBe("local");
    expect(res.answer.text).toContain("limite de perguntas com IA");
    expect(runLlm).not.toHaveBeenCalled();
  });

  it("falha no LLM faz fallback limpo para o LocalEngine", async () => {
    const res = await answerAgent({
      question: "Quanto investi esse mês?",
      session: mockSession("avancado", false),
      db: {} as never,
      deps: {
        loadContext: async () => mockCtx("avancado"),
        hasAiKey: () => true,
        checkQuota: async () => true,
        runLlm: async () => {
          throw new Error("timeout da API");
        },
        persistHistory: false,
      },
    });
    expect(res.engine).toBe("local");
    expect(res.answer.text.length).toBeGreaterThan(0);
  });

  it("ação simples de interface (modo escuro) resolve no motor local sem chamar LLM", async () => {
    const runLlm = vi.fn();
    const res = await answerAgent({
      question: "Ativar modo escuro",
      session: mockSession("avancado", false),
      db: {} as never,
      deps: {
        loadContext: async () => mockCtx("avancado"),
        hasAiKey: () => true,
        checkQuota: async () => true,
        runLlm,
        persistHistory: false,
      },
    });
    expect(res.engine).toBe("local");
    expect(res.answer.action).toEqual({ type: "theme", theme: "dark" });
    expect(runLlm).not.toHaveBeenCalled();
  });
});
