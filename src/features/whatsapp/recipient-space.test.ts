import { describe, expect, it } from "vitest";
import { decideRecipientConsent, recipientSpaceKey, splitRecipientTargets } from "./recipient-space";
import { evaluateWhatsappLimit } from "./rules";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const D1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const D2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const D3 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";

describe("um cadastro por telefone em cada espaço", () => {
  it("marcar vários espaços gera um alvo por espaço", () => {
    const targets = splitRecipientTargets({
      scope: "projects",
      projectIds: [A, B, A],
      dashboardIds: [],
      dashToProject: new Map(),
    });
    expect(targets).toEqual([
      { scope: "projects", projectId: A, projectIds: [A], dashboardIds: [] },
      { scope: "projects", projectId: B, projectIds: [B], dashboardIds: [] },
    ]);
  });

  it("dashboards de espaços diferentes geram um cadastro por espaço, agrupando os do mesmo espaço", () => {
    const dashToProject = new Map<string, string | null>([
      [D1, A],
      [D2, A],
      [D3, B],
    ]);
    const targets = splitRecipientTargets({ scope: "dashboards", projectIds: [], dashboardIds: [D1, D3, D2], dashToProject });
    expect(targets).toEqual([
      { scope: "dashboards", projectId: A, projectIds: [A], dashboardIds: [D1, D2] },
      { scope: "dashboards", projectId: B, projectIds: [B], dashboardIds: [D3] },
    ]);
  });

  it("escopo organização gera um único alvo sem espaço", () => {
    expect(splitRecipientTargets({ scope: "organization", projectIds: [A], dashboardIds: [], dashToProject: new Map() })).toEqual([
      { scope: "organization", projectId: null, projectIds: [], dashboardIds: [] },
    ]);
  });

  it("a chave de unicidade é o espaço (ou organização)", () => {
    expect(recipientSpaceKey({ scope: "projects", project_id: A, project_ids: [A] })).toBe(A);
    expect(recipientSpaceKey({ scope: "dashboards", project_id: null, project_ids: [B] })).toBe(B);
    expect(recipientSpaceKey({ scope: "organization", project_id: null, project_ids: [] })).toBe("organization");
  });
});

describe("consentimento do telefone na organização", () => {
  const base = { verified_at: null, opted_in_at: null, opt_in_source: null, opted_out_at: null };

  it("sem outros cadastros, pede código", () => {
    expect(decideRecipientConsent([])).toEqual({ kind: "verify" });
  });

  it("telefone já verificado e ativo em outro espaço reaproveita o opt-in", () => {
    const d = decideRecipientConsent([
      { ...base, id: "pendente", status: "pending" },
      { ...base, id: "ativo", status: "active", verified_at: "2026-12-28T10:00:00Z", opted_in_at: "2026-12-28T10:00:00Z", opt_in_source: "whatsapp" },
    ]);
    expect(d.kind).toBe("reuse");
    if (d.kind === "reuse") expect(d.from.id).toBe("ativo");
  });

  it("telefone que respondeu PARAR bloqueia o novo cadastro, mesmo havendo outro ativo", () => {
    const d = decideRecipientConsent([
      { ...base, id: "parou", status: "active", verified_at: "2026-12-28T10:00:00Z", opted_out_at: "2026-12-28T12:00:00Z" },
    ]);
    expect(d).toEqual({ kind: "blocked", blockedByRecipientId: "parou" });
  });

  it("pendente em outro espaço não conta como consentimento", () => {
    expect(decideRecipientConsent([{ ...base, id: "p", status: "pending" }])).toEqual({ kind: "verify" });
  });
});

describe("limites por plano com um cadastro por espaço", () => {
  const rec = (id: string, projectId: string, phone: string) => ({ id, status: "active", scope: "projects", projectIds: [projectId], phone });

  it("Básico conta cadastros: o mesmo telefone em 2 espaços já estoura o limite de 1", () => {
    const first = evaluateWhatsappLimit({
      tier: "base",
      totalSpaces: 2,
      existingRecipients: [],
      candidate: { scope: "projects", projectIds: [A] },
    });
    expect(first.allowed).toBe(true);
    const second = evaluateWhatsappLimit({
      tier: "base",
      totalSpaces: 2,
      existingRecipients: [rec("1", A, "+5571999990000")],
      candidate: { scope: "projects", projectIds: [B] },
    });
    expect(second.allowed).toBe(false);
  });

  it("Padrão permite o mesmo telefone em espaços diferentes (1 por espaço)", () => {
    const ok = evaluateWhatsappLimit({
      tier: "pro",
      totalSpaces: 3,
      existingRecipients: [rec("1", A, "+5571999990000")],
      candidate: { scope: "projects", projectIds: [B] },
    });
    expect(ok.allowed).toBe(true);
    const sameSpaceOtherPhone = evaluateWhatsappLimit({
      tier: "pro",
      totalSpaces: 3,
      existingRecipients: [rec("1", A, "+5571999990000")],
      candidate: { scope: "projects", projectIds: [A] },
    });
    expect(sameSpaceOtherPhone.allowed).toBe(false);
  });

  it("Avançado permite até 3 cadastros por espaço; Personalizado até 10", () => {
    const three = [rec("1", A, "1"), rec("2", A, "2"), rec("3", A, "3")];
    expect(
      evaluateWhatsappLimit({ tier: "avancado", totalSpaces: 2, existingRecipients: three.slice(0, 2), candidate: { scope: "projects", projectIds: [A] } }).allowed,
    ).toBe(true);
    expect(
      evaluateWhatsappLimit({ tier: "avancado", totalSpaces: 2, existingRecipients: three, candidate: { scope: "projects", projectIds: [A] } }).allowed,
    ).toBe(false);
    // o mesmo telefone em outro espaço não conta no espaço A
    expect(
      evaluateWhatsappLimit({ tier: "avancado", totalSpaces: 2, existingRecipients: [...three, rec("4", B, "1")], candidate: { scope: "projects", projectIds: [B] } }).allowed,
    ).toBe(true);
    const ten = Array.from({ length: 10 }, (_, i) => rec(String(i), C, String(i)));
    expect(
      evaluateWhatsappLimit({ tier: "personalizado", totalSpaces: 1, existingRecipients: ten.slice(0, 9), candidate: { scope: "projects", projectIds: [C] } }).allowed,
    ).toBe(true);
    expect(
      evaluateWhatsappLimit({ tier: "personalizado", totalSpaces: 1, existingRecipients: ten, candidate: { scope: "projects", projectIds: [C] } }).allowed,
    ).toBe(false);
  });
});
