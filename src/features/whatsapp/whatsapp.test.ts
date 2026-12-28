import { describe, expect, it } from "vitest";
import type { Insight } from "@/features/insights/insights";
import {
  recipientAlertParams,
  recipientDailyParams,
  recipientWeeklyParams,
  recipientWelcomeParams,
} from "./recipient-reports";
import { dailyParams, weeklyParams, welcomeParams } from "./reports";
import {
  ALERT_MAX_PER_DAY,
  alertKey,
  allowedWhatsappReportKinds,
  evaluateWhatsappLimit,
  filterReportsForTier,
  parseReplyCommand,
  parseSixDigitCode,
  pickAlerts,
  planAllowsWhatsapp,
  planAllowsWhatsappKind,
  whatsappLimitsForTier,
  whatsappWizardStep,
} from "./rules";
import { cleanParam, renderTemplate, TEMPLATES, type TemplateId } from "./templates";

const ins = (id: string, weight: number, tone: Insight["tone"] = "bad", dashboardId = "d1"): Insight => ({
  id,
  dashboardId,
  dashboardName: "Meta",
  tone,
  title: `T ${id}`,
  body: `B ${id}`,
  weight,
});

describe("respostas PARAR / VOLTAR", () => {
  it.each(["PARAR", "parar", " Parar! ", "sair", "SAIR.", "pare por favor", "Stop"])("%s descadastra", (t) =>
    expect(parseReplyCommand(t)).toBe("stop"),
  );
  it.each(["VOLTAR", "voltar", "Voltar 🙂"])("%s volta", (t) => expect(parseReplyCommand(t)).toBe("resume"));
  it.each(["obrigado", "", null, "não quero parar de receber esses relatórios ótimos"])("%s não é comando", (t) =>
    expect(parseReplyCommand(t)).toBeNull(),
  );
});

describe("código de 6 dígitos no WhatsApp", () => {
  it.each([
    ["482913", "482913"],
    [" 482 913 ", "482913"],
    ["482-913", "482913"],
    ["código 482913", "482913"],
  ])("extrai %s → %s", (input, expected) => expect(parseSixDigitCode(input)).toBe(expected));

  it.each(["", null, "12345", "1234567", "texto longo ".repeat(10) + "482913"])("ignora %s", (input) =>
    expect(parseSixDigitCode(input)).toBeNull(),
  );
});

describe("templates", () => {
  it("renderiza com as variáveis na ordem", () => {
    expect(renderTemplate("alertas", ["Loja", "Meta", "Caiu.", "Detalhe"])).toBe(
      "Alerta da VYZ em Loja, dashboard Meta: Caiu. Detalhe Para não receber mais, responda PARAR.",
    );
  });
  it("recusa número errado de variáveis", () => expect(() => renderTemplate("diario", ["a"])).toThrow());
  it("cada template tem uma amostra por variável e as variáveis do corpo batem", () => {
    for (const id of Object.keys(TEMPLATES) as TemplateId[]) {
      const t = TEMPLATES[id];
      const used = new Set([...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
      expect(used.size).toBe(t.variables.length);
      expect(t.samples.length).toBe(t.variables.length);
      expect(t.body).not.toContain("—");
      expect(renderTemplate(id, t.samples)).not.toMatch(/\{\{/);
    }
  });
  it("limpa a variável (sem quebra de linha, sem vazio)", () => {
    expect(cleanParam("a\n\nb     c")).toBe("a b c");
    expect(cleanParam("")).toBe("-");
    expect(cleanParam("x".repeat(400)).length).toBe(300);
  });
  it("relatórios montam variáveis do motor de análises", () => {
    const pulse = [{ currency: "BRL", spend: 1100, conversions: 50, previousSpend: 1000, previousConversions: 40 }];
    const input = { firstName: "Ana Souza", workspaceName: "Loja", insights: [ins("kpi:cpa", 80)], pulse };
    expect(dailyParams(input)?.[0]).toBe("Ana");
    expect(weeklyParams(input)?.[3]).toBe("+10%");
    expect(weeklyParams(input)?.[5]).toBe("+25%");
    expect(dailyParams({ ...input, insights: [] })).toBeNull();
    expect(welcomeParams(input, { meta: 2, google: 1 })[2]).toBe("2 de Meta Ads e 1 de Google Ads");
  });
});

describe("montagem de blocos para destinatários (5 templates)", () => {
  const pulse = [
    {
      currency: "BRL",
      spend: 2000,
      value: 8000,
      conversions: 40,
      roas: 4,
      previousSpend: 1600,
      previousConversions: 32,
    },
  ];
  const portalUrl = "https://vyzualize.com.br/r/tok_abc";

  it("vyz_boas_vindas respeita blocos e inclui link do portal", () => {
    const params = recipientWelcomeParams(
      {
        recipientName: "Mariana Silva",
        scopeLabel: "Clínica Vida",
        blocks: ["investimento", "conversoes", "cpa", "roas", "receita", "destaques", "portal"],
        insights: [ins("kpi:roas", 85, "good")],
        pulse,
        portalUrl,
      },
      { meta: 2 },
    );
    expect(params).toHaveLength(6);
    expect(params[0]).toBe("Mariana");
    expect(params[1]).toBe("Clínica Vida");
    expect(params[5]).toContain("CPA:");
    expect(params[5]).toContain("ROAS: 4,00x");
    expect(params[5]).toContain(portalUrl);
    expect(renderTemplate("boas-vindas", params)).not.toMatch(/\{\{/);
  });

  it("vyz_resumo_diario respeita blocos sem destaques e limpa quebras de linha", () => {
    const params = recipientDailyParams({
      recipientName: "Carlos\nNeto",
      scopeLabel: "Loja\tSul",
      blocks: ["investimento", "cpa", "portal"],
      insights: [],
      pulse,
      portalUrl,
    });
    expect(params).not.toBeNull();
    expect(params!).toHaveLength(4);
    expect(params![0]).toBe("Carlos");
    expect(params![1]).toBe("Loja Sul");
    expect(params![2]).toContain("Investimento:");
    expect(params![3]).toContain("CPA:");
    expect(params![3]).toContain(portalUrl);
    expect(renderTemplate("diario", params!)).not.toMatch(/[\r\n\t]/);
  });

  it("vyz_resumo_semanal inclui blocos extras e link do portal na variável 7", () => {
    const params = recipientWeeklyParams({
      recipientName: "Ana",
      scopeLabel: "Espaço A",
      blocks: ["investimento", "conversoes", "roas", "receita", "destaques", "portal"],
      insights: [ins("kpi:cpa", 80, "good")],
      pulse,
      portalUrl,
    });
    expect(params).not.toBeNull();
    expect(params!).toHaveLength(7);
    expect(params![3]).toBe("+25%");
    expect(params![5]).toBe("+25%");
    expect(params![6]).toContain("ROAS: 4,00x");
    expect(params![6]).toContain("Receita:");
    expect(params![6]).toContain(portalUrl);
    expect(renderTemplate("semanal", params!)).not.toMatch(/\{\{/);
  });

  it("vyz_alerta inclui link do portal somente quando bloco portal está ativo", () => {
    const withPortal = recipientAlertParams("Espaço A", ins("a1", 90), ["destaques", "portal"], portalUrl);
    const withoutPortal = recipientAlertParams("Espaço A", ins("a1", 90), ["destaques"], portalUrl);
    expect(withPortal[3]).toContain(portalUrl);
    expect(withoutPortal[3]).not.toContain(portalUrl);
    expect(renderTemplate("alertas", withPortal)).not.toMatch(/\{\{/);
  });
});

describe("limite de alertas", () => {
  const now = Date.parse("2026-11-07T11:00:00Z");
  it("só alertas fortes, no máximo por dia", () => {
    const out = pickAlerts([ins("a", 90), ins("b", 85), ins("c", 80), ins("fraco", 60), ins("bom", 95, "good")], [], now);
    expect(out.map((i) => i.id)).toEqual(["a", "b"]);
    expect(out.length).toBe(ALERT_MAX_PER_DAY);
  });
  it("não repete a mesma chave em 24 h e conta os já enviados", () => {
    const sent = [{ refKey: alertKey(ins("a", 90)), createdAt: new Date(now - 3600_000).toISOString() }];
    expect(pickAlerts([ins("a", 90), ins("b", 85), ins("c", 80)], sent, now).map((i) => i.id)).toEqual(["b"]);
  });
  it("depois de 24 h pode repetir", () => {
    const sent = [{ refKey: alertKey(ins("a", 90)), createdAt: new Date(now - 25 * 3600_000).toISOString() }];
    expect(pickAlerts([ins("a", 90)], sent, now).map((i) => i.id)).toEqual(["a"]);
  });
});

describe("planos e limites de números por plano", () => {
  it("WhatsApp liberado desde o plano Básico com assinatura ativa", () => {
    expect(planAllowsWhatsapp({ pages_plan_id: "base", has_access: true })).toBe(true);
    expect(planAllowsWhatsapp({ pages_plan_id: "pro", has_access: true })).toBe(true);
    expect(planAllowsWhatsapp({ pages_plan_id: "avancado", has_access: true })).toBe(true);
    expect(planAllowsWhatsapp({ pages_plan_id: "personalizado", has_access: true })).toBe(true);
    expect(planAllowsWhatsapp({ pages_plan_id: "base", has_access: false })).toBe(false);
    expect(planAllowsWhatsapp(null)).toBe(false);
  });

  it("Básico e Padrão liberam semanal e boas-vindas; Avançado e Personalizado liberam todos", () => {
    expect(allowedWhatsappReportKinds("base")).toEqual(["boas-vindas", "semanal"]);
    expect(allowedWhatsappReportKinds("pro")).toEqual(["boas-vindas", "semanal"]);
    expect(allowedWhatsappReportKinds("avancado")).toEqual(["boas-vindas", "diario", "semanal", "alertas"]);
    expect(allowedWhatsappReportKinds("personalizado")).toEqual(["boas-vindas", "diario", "semanal", "alertas"]);

    expect(planAllowsWhatsappKind({ pages_plan_id: "base", has_access: true }, "semanal")).toBe(true);
    expect(planAllowsWhatsappKind({ pages_plan_id: "base", has_access: true }, "diario")).toBe(false);
    expect(planAllowsWhatsappKind({ pages_plan_id: "pro", has_access: true }, "alertas")).toBe(false);
    expect(planAllowsWhatsappKind({ pages_plan_id: "avancado", has_access: true }, "diario")).toBe(true);
    expect(planAllowsWhatsappKind({ pages_plan_id: "avancado", has_access: true }, "alertas")).toBe(true);
  });

  it("Básico: máximo 1 número no total na conta toda", () => {
    expect(whatsappLimitsForTier("base")).toMatchObject({ mode: "account", limit: 1 });

    // 0 usados -> permite 1º
    const first = evaluateWhatsappLimit({
      tier: "base",
      totalSpaces: 1,
      existingRecipients: [],
      existingSubscriptionsCount: 0,
      candidate: { scope: "projects", projectIds: ["p1"] },
    });
    expect(first.allowed).toBe(true);

    // 1 assinatura própria ativa -> bloqueia 1º cliente
    const blockedBySub = evaluateWhatsappLimit({
      tier: "base",
      totalSpaces: 1,
      existingRecipients: [],
      existingSubscriptionsCount: 1,
      candidate: { scope: "projects", projectIds: ["p1"] },
    });
    expect(blockedBySub.allowed).toBe(false);
    expect(blockedBySub.summary).toContain("1 de 1");

    // destinatário expirado/declined não conta no limite
    const ignoresExpired = evaluateWhatsappLimit({
      tier: "base",
      totalSpaces: 1,
      existingRecipients: [{ id: "r1", status: "expired", scope: "projects", projectIds: ["p1"] }],
      existingSubscriptionsCount: 0,
      candidate: { scope: "projects", projectIds: ["p1"] },
    });
    expect(ignoresExpired.allowed).toBe(true);
  });

  it("Padrão: até 1 número por espaço", () => {
    expect(whatsappLimitsForTier("pro")).toMatchObject({ mode: "per_space", limit: 1 });

    const existing = [{ id: "r1", status: "active", scope: "projects", projectIds: ["p1"] }];
    // Outro espaço (p2) -> permitido
    expect(
      evaluateWhatsappLimit({
        tier: "pro",
        totalSpaces: 3,
        existingRecipients: existing,
        candidate: { scope: "projects", projectIds: ["p2"] },
      }).allowed,
    ).toBe(true);
    // Mesmo espaço (p1) -> bloqueado
    expect(
      evaluateWhatsappLimit({
        tier: "pro",
        totalSpaces: 3,
        existingRecipients: existing,
        candidate: { scope: "projects", projectIds: ["p1"] },
      }).allowed,
    ).toBe(false);
    // Editar o próprio destinatário (excludeId: "r1") -> permitido
    expect(
      evaluateWhatsappLimit({
        tier: "pro",
        totalSpaces: 3,
        existingRecipients: existing,
        candidate: { excludeId: "r1", scope: "projects", projectIds: ["p1"] },
      }).allowed,
    ).toBe(true);
  });

  it("Avançado: até 3 números por espaço; Personalizado: até 10 por espaço", () => {
    expect(whatsappLimitsForTier("avancado")).toMatchObject({ mode: "per_space", limit: 3 });
    expect(whatsappLimitsForTier("personalizado")).toMatchObject({ mode: "per_space", limit: 10 });

    const threeInP1 = [
      { id: "r1", status: "active", scope: "projects", projectIds: ["p1"] },
      { id: "r2", status: "pending", scope: "projects", projectIds: ["p1"] },
      { id: "r3", status: "active", scope: "projects", projectIds: ["p1"] },
    ];
    // 4º em p1 no Avançado -> bloqueado
    expect(
      evaluateWhatsappLimit({
        tier: "avancado",
        totalSpaces: 2,
        existingRecipients: threeInP1,
        candidate: { scope: "projects", projectIds: ["p1"] },
      }).allowed,
    ).toBe(false);
    // 1º em p2 no Avançado -> permitido
    expect(
      evaluateWhatsappLimit({
        tier: "avancado",
        totalSpaces: 2,
        existingRecipients: threeInP1,
        candidate: { scope: "projects", projectIds: ["p2"] },
      }).allowed,
    ).toBe(true);
    // 4º em p1 no Personalizado -> permitido
    expect(
      evaluateWhatsappLimit({
        tier: "personalizado",
        totalSpaces: 2,
        existingRecipients: threeInP1,
        candidate: { scope: "projects", projectIds: ["p1"] },
      }).allowed,
    ).toBe(true);
  });

  it("filtra preferências enviadas fora do plano e calcula wizard", () => {
    expect(filterReportsForTier(["boas-vindas", "semanal", "diario", "alertas"], "base")).toEqual(["boas-vindas", "semanal"]);
    expect(filterReportsForTier(["boas-vindas", "semanal", "diario", "alertas"], "pro")).toEqual(["boas-vindas", "semanal"]);
    expect(filterReportsForTier(["semanal", "diario"], "avancado")).toEqual(["semanal", "diario"]);
    expect(whatsappWizardStep(null)).toBe(1);
    expect(whatsappWizardStep({ verified: false })).toBe(1);
    expect(whatsappWizardStep({ verified: true })).toBe(2);
  });
});
