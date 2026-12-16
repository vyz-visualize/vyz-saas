// O link do cliente (/r/<token>) em cada visual: renderiza a mesma árvore da página pública
// (VisitTracker, moldura pública e o dashboard em tela toda, com números "reais"), sem o
// TooltipProvider do painel, em todas as páginas de cada visual. Se algum componente quebrar
// fora do painel (como o Tooltip sem Provider, em 16/12/2026), o teste falha.

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/r/tok",
  useSearchParams: () => new URLSearchParams(),
}));
// ações do servidor que o dashboard importa (no link, só leitura: nunca chamadas)
vi.mock("@/server/dashboards/actions", () => ({ saveDashboardLayout: vi.fn(), setDashboardPageHidden: vi.fn(), saveDashboardMetricPrefs: vi.fn(), saveDashboardCreativeCards: vi.fn() }));
vi.mock("@/server/dashboards/ask", () => ({ askLayout: vi.fn() }));
vi.mock("@/server/dashboards/cover-actions", () => ({ connectLaunchSheet: vi.fn(), disconnectLaunchSheet: vi.fn(), saveDashboardCover: vi.fn(), uploadDashboardCover: vi.fn() }));
vi.mock("@/server/tracking/actions", () => ({ checkTrackingNow: vi.fn(), setTrackingVisibleToClient: vi.fn() }));

const { PublicSampleDashboard } = await import("./PublicDashboard");
const { TrackingChip } = await import("@/features/tracking/TrackingChip");
const { datasetFor, DEFAULT_SETTINGS } = await import("@/features/dashboards/data");
const { dashboardTemplate } = await import("@/features/templates/dashboards");
const { periodDays } = await import("@/features/workspace/types");

const VISUALS = ["vyz", "pulso", "noturno", "areia", "lavanda", "fachada", "astro"] as const;
const OBJECTIVES = ["ecommerce", "leads"] as const;
const status = { alerts: [], notices: [], accounts: 1, lastRunAt: "2026-12-16T12:00:00Z", lastManualAt: null, lastDay: "2026-12-15" };

function render(templateId: string, page: string) {
  const t = dashboardTemplate(templateId)!;
  const dashboard = { id: "00000000-0000-0000-0000-000000000001", templateId, name: "Visão geral", client: "Loja Verde", pages: t.pages, settings: DEFAULT_SETTINGS };
  const realData = datasetFor(dashboard, periodDays(DEFAULT_SETTINGS));
  return renderToString(
    createElement(PublicSampleDashboard, {
      token: "tok",
      shell: { brand: { color: null, logoUrl: null, hideVyz: false }, note: "Somente leitura" },
      dashboard,
      brand: { color: "", hideVyz: false },
      footnote: "Somente leitura",
      initialPage: page as never,
      creativesAccess: { tier: "avancado", upsell: false },
      realData,
      linkedPlatforms: ["meta"],
      trackingChip: createElement(TrackingChip, { status }),
      trackingInPresent: true,
      trackingAlerts: [],
    }),
  );
}

describe("link do cliente: todo visual abre sem erro", () => {
  for (const visual of VISUALS)
    for (const objective of OBJECTIVES) {
      const id = `${visual}-${objective}`;
      const t = dashboardTemplate(id);
      it(`${id} existe`, () => expect(t).toBeTruthy());
      if (!t) continue;
      it.each(t.pages)(`${id}: página %s`, (page) => {
        const html = render(id, page);
        expect(html.length).toBeGreaterThan(1000);
        expect(html).toContain("Rastreamento OK");
        // o cliente só vê: nada de convite para configurar nem link para o editor
        expect(html).not.toMatch(/Defina |defina a margem|data-invite=|\/editar/);
      });
    }
});

// No painel, quem edita vê os convites como link para o campo certo do editor (achado do teste de gestor).
const { SampleDashboard } = await import("@/features/dashboards/SampleDashboard");
describe("painel: convites de verba, alvo e margem viram link", () => {
  for (const visual of VISUALS) {
    const id = `${visual}-ecommerce`;
    it(`${id}: Metas e progresso sem verba nem alvo`, () => {
      const t = dashboardTemplate(id)!;
      const pages = [...new Set([...t.pages, "metas" as const])];
      const dashboard = { id: "00000000-0000-0000-0000-000000000001", templateId: id, name: "Visão geral", client: "Loja Verde", pages, settings: { ...DEFAULT_SETTINGS, margin: 0 } };
      const ds = datasetFor(dashboard, periodDays(DEFAULT_SETTINGS));
      // números reais sem verba nem alvo definidos (como no warehouse)
      const realData = { ...ds, goal: 0, breakEven: 0, budget: { ...ds.budget, monthly: 0 } };
      const html = (page: string, canEdit: boolean) =>
        renderToString(createElement(SampleDashboard, { dashboard, brand: { color: "", hideVyz: false }, canEdit, initialPage: page as never, realData, linkedPlatforms: ["meta"], creativesAccess: { tier: "avancado", upsell: false } }));
      const all = pages.map((p) => html(p, true)).join("\n");
      expect(all).toMatch(/href="\/painel\/dashboards\/00000000-0000-0000-0000-000000000001\/editar\?aba=metas&amp;campo=(verba|meta|margem)"/);
      const viewer = pages.map((p) => html(p, false)).join("\n");
      expect(viewer).not.toMatch(/data-invite=|\/editar\?aba=metas/);
    }, 60_000); // desenha todas as páginas duas vezes: com a suíte inteira em paralelo, passa dos 15 s padrão
  }
});
