import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OPTIMIZE_WRITES } from "@/features/optimize/actions";

// O VYZ não altera as contas de anúncio (OPTIMIZE_WRITES = false): só lê e sugere.
// O site, as páginas legais e a tela de conexão não falam em Aplicar ou automático,
// e a privacidade lista as permissões que o código pede de verdade.
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const PAGES = ["src/features/marketing/sections/ComoFunciona.tsx", "src/features/marketing/sections/Perguntas.tsx", "src/app/(legal)/termos/page.tsx", "src/app/(legal)/privacidade/page.tsx"];
const CONNECT = ["src/features/onboarding/ConnectStep.tsx", "src/features/integrations/providers.ts"];

describe("textos sobre permissão de acesso", () => {
  it("as escritas nas plataformas estão desligadas", () => {
    expect(OPTIMIZE_WRITES).toBe(false);
  });

  it("nenhum texto promete aplicar mudanças ou automático", () => {
    for (const p of [...PAGES, ...CONNECT]) expect(read(p).replace(/\s+/g, " "), p).not.toMatch(/clica em Aplicar|liga o automático|ligar o automático|leitura e alterações|desfeitas em até/i);
  });

  it("as páginas legais dizem que o VYZ não altera campanhas", () => {
    for (const p of PAGES.slice(2)) expect(read(p).replace(/\s+/g, " "), p).toContain("não altera");
  });

  it("a privacidade descreve o que o código faz e lista as permissões que ele pede", () => {
    const privacy = read("src/app/(legal)/privacidade/page.tsx").replace(/\s+/g, " ");
    // todas as permissões da Meta que o código usa (as da tela de conexão e a de leitura das interações do post)
    const providers = read("src/features/integrations/providers.ts");
    const organic = read("src/server/sync/live/organic.ts");
    const docs = read("docs/PLATAFORMAS.md");
    for (const scope of ["ads_read", "business_management", "pages_show_list", "read_insights", "pages_read_engagement", "instagram_basic", "instagram_manage_insights"]) {
      expect(providers).toContain(`scope: "${scope}"`);
      expect(privacy).toContain(`<code>${scope}</code>`);
      expect(docs).toContain(`\`${scope}\``);
    }
    for (const p of ["src/features/integrations/providers.ts", "src/app/(legal)/privacidade/page.tsx"]) expect(read(p), p).not.toContain("ads_management");
    expect(organic).toContain("pages_read_user_content");
    expect(privacy).toContain("<code>pages_read_user_content</code>");
    expect(docs).toContain("`pages_read_user_content`");
    expect(read("src/server/integrations/providers/google.ts")).toContain('["openid", "email", "profile", ADWORDS_SCOPE]');
    for (const scope of ["https://www.googleapis.com/auth/adwords", "openid", "email", "profile"]) expect(privacy).toContain(`<code>${scope}</code>`);
    expect(read("src/app/(legal)/exclusao-de-dados/page.tsx")).not.toMatch(/páginas conectadas/);
  });

  it("nenhum marcador da empresa aparece, e a exclusão tem o prazo de 30 dias", () => {
    for (const p of PAGES.slice(2)) expect(read(p), p).not.toMatch(/\{C\.(legalName|cnpj|address)\}/);
    expect(read("src/app/(legal)/exclusao-de-dados/page.tsx")).toContain("até <strong>30 dias</strong>");
  });
});
