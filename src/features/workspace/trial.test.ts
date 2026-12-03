import { describe, expect, it } from "vitest";
import { FREE_ACCOUNT_MESSAGES, freeAccountFinishSchema, freeAccountSchema } from "@/features/auth/schemas";
import { fieldErrors } from "@/features/auth/form";
import { statusOf, STATUS_LABEL } from "@/features/admin/users";
import { subscriptionNotice } from "./notice";
import { TRIAL_COPY, trialEndLabel, trialLocksProvider } from "./trial";

const errorsOf = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) => (r.success ? {} : fieldErrors(r.error!.issues));

describe("teste grátis", () => {
  it("só o Meta Ads conecta durante o teste; fora dele, nada trava", () => {
    expect(trialLocksProvider({ trial: true }, "meta")).toBe(false);
    expect(trialLocksProvider({ trial: true }, "google")).toBe(true);
    expect(trialLocksProvider({ trial: true }, "ga4")).toBe(true);
    expect(trialLocksProvider({ trial: false }, "google")).toBe(false);
    expect(trialLocksProvider(null, "google")).toBe(false);
  });

  it("a faixa do topo mostra o prazo do teste e, no fim, o caminho para assinar", () => {
    const trial = subscriptionNotice({ hasAccess: true, status: "trialing", cancelAtPeriodEnd: true, currentPeriodEnd: "2026-12-10T15:00:00Z", trial: true });
    expect(trial?.tone).toBe("info");
    expect(trial?.text).toMatch(/^Teste grátis até 10\/12\/2026/);
    expect(trial?.action).toEqual({ label: "Assinar", href: "/painel/plano" });
    // o teste não aparece como "assinatura cancelada"
    expect(trial?.text).not.toMatch(/cancelada/);

    const ended = subscriptionNotice({ hasAccess: false, status: null, cancelAtPeriodEnd: false, currentPeriodEnd: null, trialEnded: true });
    expect(ended?.tone).toBe("error");
    expect(ended?.text).toMatch(/teste grátis terminou/);
    expect(ended?.action.label).toBe("Assinar");
  });

  it("rótulos", () => {
    expect(trialEndLabel({ currentPeriodEnd: "2026-12-10T15:00:00Z" })).toBe("até 10/12/2026");
    expect(TRIAL_COPY.offer).toBe("7 dias grátis com 1 conta do Meta Ads");
  });

  it("conta nova: nome, e-mail, senha, empresa e aceite", () => {
    const ok = freeAccountSchema.safeParse({ fullName: " Ana Souza ", email: " Ana@Loja.com ", password: "Senha-forte-123", company: " Loja da Ana ", acceptTerms: true });
    expect(ok.success).toBe(true);
    expect(ok.data).toMatchObject({ fullName: "Ana Souza", email: "ana@loja.com", company: "Loja da Ana" });
    const bad = errorsOf(freeAccountSchema.safeParse({ fullName: "A", email: "ana@", password: "", company: "  ", acceptTerms: false }));
    expect(bad.fullName).toBe(FREE_ACCOUNT_MESSAGES.fullName);
    expect(bad.company).toBe(FREE_ACCOUNT_MESSAGES.company);
    expect(bad.acceptTerms).toBe(FREE_ACCOUNT_MESSAGES.terms);
    expect(bad.email).toBeDefined();
    expect(bad.password).toBeDefined();
  });

  it("voltou do Google sem organização: só a empresa e o aceite", () => {
    expect(freeAccountFinishSchema.safeParse({ company: "Agência X", acceptTerms: true }).success).toBe(true);
    expect(errorsOf(freeAccountFinishSchema.safeParse({ company: "", acceptTerms: false }))).toEqual({ company: FREE_ACCOUNT_MESSAGES.company, acceptTerms: FREE_ACCOUNT_MESSAGES.terms });
  });

  it("no Interno, o teste aparece como Teste grátis (e não como cliente com plano)", () => {
    const row = { banned: false, openCheckout: null, plan: { id: "base", tier: "base", status: "trialing", provider: "trial", periodEnd: null, courtesy: false } };
    expect(statusOf(row)).toBe("gratis");
    expect(STATUS_LABEL.gratis).toBe("Teste grátis");
    expect(statusOf({ ...row, plan: { ...row.plan, status: "canceled" } })).toBe("sem_plano");
  });
});
