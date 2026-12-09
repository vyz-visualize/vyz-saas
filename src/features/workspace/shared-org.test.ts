import { describe, expect, it } from "vitest";
import { inSharedOrganization, organizationGroups, type MemberRole } from "./session";

const m = (id: string, name: string, role: MemberRole) => ({ id, name, role });

describe("organizações próprias e compartilhadas", () => {
  const list = [m("b", "Marina Costa", "member"), m("a", "VYZ Suporte", "owner"), m("c", "Ana Lima", "viewer")];

  it("separa as da pessoa (dona) das compartilhadas, com a aberta primeiro", () => {
    const g = organizationGroups(list, "c");
    expect(g.own.map((o) => o.id)).toEqual(["a"]);
    expect(g.shared.map((o) => o.id)).toEqual(["c", "b"]);
  });

  it("na organização de outra pessoa: avisa e oferece voltar para a sua", () => {
    expect(inSharedOrganization(list, "b")).toEqual({ shared: true, home: list[1] });
  });

  it("na própria organização: sem aviso", () => {
    expect(inSharedOrganization(list, "a").shared).toBe(false);
  });

  it("cliente convidado que só tem a organização de outro: sem aviso (não há para onde voltar)", () => {
    expect(inSharedOrganization([m("b", "Marina Costa", "viewer")], "b").shared).toBe(false);
  });

  it("só organizações de outros: tudo em compartilhadas, sem volta", () => {
    const only = [m("b", "Marina Costa", "member"), m("c", "Ana Lima", "admin")];
    expect(organizationGroups(only, "b").own).toEqual([]);
    expect(inSharedOrganization(only, "b")).toEqual({ shared: true, home: null });
  });
});
