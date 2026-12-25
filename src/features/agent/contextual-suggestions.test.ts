import { describe, expect, it } from "vitest";
import { suggestionsForPath } from "./contextual-suggestions";

describe("perguntas sugeridas contextuais do VYZ", () => {
  it("adapta sugestões para dashboard aberto, contas, workspaces e tarefas", () => {
    const dash = suggestionsForPath("/painel/dashboards/11111111-1111-4111-8111-111111111111");
    expect(dash.contextLabel).toBe("Neste dashboard");
    expect(dash.items).toHaveLength(4);
    expect(dash.items[0]).toContain("dashboard");

    const contas = suggestionsForPath("/painel/contas");
    expect(contas.contextLabel).toBe("Em Contas e Conexões");
    expect(contas.items.some((s) => s.toLowerCase().includes("conex"))).toBe(true);

    const ws = suggestionsForPath("/painel/workspaces/abc");
    expect(ws.contextLabel).toBe("Em Clientes e Workspaces");

    const todo = suggestionsForPath("/painel/a-fazer");
    expect(todo.contextLabel).toBe("Em A Fazer");
  });

  it("usa sugestões padrão quando a rota não tem contexto específico", () => {
    const def = suggestionsForPath("/painel");
    expect(def.contextLabel).toBe("Sugestões rápidas");
    expect(def.items.length).toBeGreaterThan(0);
  });
});
