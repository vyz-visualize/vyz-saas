"use client";

// Bancada dos modelos (só desenvolvimento). Tudo vem da URL, para dar para mandar o
// link de uma tela exata:
//
//   /dev/templates?visual=lavanda              visual (os rascunhos aparecem marcados)
//     &objetivo=ecommerce                      objetivo (números do topo e funil)
//     &contas=meta,google,ga4                  contas ligadas (decidem as abas)
//     &recursos=previsao,mmm                   recursos ligados (metas, comparativo, previsao, mmm)
//     &plano=avancado                          base | pro | avancado (o Personalizar move blocos só no Avançado)
//     &pagina=visao-geral                      aba aberta
//     &criativos=comparativo                   aba de dentro de Criativos: comparativo | conteudo (sem nada, a galeria; `aba=` também vale)
//     &dados=reais                             Criativos como nos dashboards com contas ligadas (sem a página por plano do servidor)
//     &imagens=1                               criativos com imagem (de mentira), como nas contas reais; sem isso, a miniatura da amostra
//     &ocultar=1                               investimento oculto (como no link compartilhado)
//     &barra=0                                 sem a barra da bancada (nem no hover)
//     &link=1                                  como no link compartilhado (/r/<token>): tela toda, sem o painel
//     &app=1                                   como dentro do app (/app/d/<código>): o link sem rodapé
//     &logo=1                                  com a logo do cliente no dashboard
//     &personalizadas=Resumo do mês,Extra       páginas personalizadas (Avançado), no fim das abas, com esses nomes
//     &blocos=1                                a primeira página personalizada já vem com blocos (sem isso, em branco)
//     &ocultas=funil,publico                   páginas ocultas (somem das abas, como no dashboard salvo)
//     &pdf=1                                   as folhas do PDF (o que o Baixar PDF manda para a impressora)
//
// A tela é a do cliente: o dashboard de verdade (DashboardBody) dentro da mesma moldura
// da página real do painel (FocusShell), com as mesmas margens e o mesmo encaixe na
// altura da tela. A barra da bancada fica escondida e aparece com o mouse no topo.
// Salvar métricas e disposição fica só na memória da aba (recarregar volta ao padrão).

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { parseCreativesQuery } from "@/features/analytics/creatives/query";
import { sampleCreatives } from "@/features/analytics/creatives/sample";
import { creativesLanding } from "@/features/analytics/creatives/tabs";
import type { CreativesData } from "@/features/analytics/types";
import { DashboardBody } from "@/features/dashboards/DashboardBody";
import { datasetFor, DEFAULT_SETTINGS } from "@/features/dashboards/data";
import { canArrangeLayout } from "@/features/dashboards/layout/model";
import { ENTITLEMENTS, TIER_LABEL, type Tier } from "@/features/pricing/entitlements";
import { askLayout } from "@/server/dashboards/ask";
import { PublicShell } from "@/features/share/SharedDashboard";
import { FocusShell } from "@/features/workspace/AppShell";
import type { WorkspaceSession } from "@/features/workspace/session";
import { WorkspaceProvider } from "@/features/workspace/WorkspaceProvider";
import { dashboardTemplate } from "@/features/templates/dashboards";
import { composedId, composePages, FEATURES, OBJECTIVES, type FeatureId, type ObjectiveId, type VisualId } from "@/features/templates/dashboards/composed";
import { DRAFT_VISUALS, VISUAL_LIST } from "@/features/templates/dashboards/visuais";
import { CUSTOM_PAGE_IDS } from "@/features/templates/custom-pages";
import { PAGES } from "@/features/templates/pages";
import type { PageId } from "@/features/templates/types";
import { visiblePages } from "@/features/dashboards/model";

const ok = async () => ({ ok: true as const, data: undefined });
const ACCOUNTS = ["meta", "google", "ga4", "instagram", "facebook"] as const;
const PLANS: Exclude<Tier, "personalizado">[] = ["base", "pro", "avancado"];
/** Logo de mentira (só para ver onde ela entra). */
const BENCH_LOGO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 40"><rect width="150" height="40" rx="8" fill="#1f6f4a"/><text x="75" y="26" text-anchor="middle" font-family="Arial" font-weight="700" font-size="16" fill="#fff">Loja Verde</text></svg>')}`;
const list = (v: string | null, fallback: string) => (v ?? fallback).split(",").filter(Boolean);
/** Blocos de exemplo de uma página personalizada (&blocos=1): cards da Meta, a linha por dia e dois rankings. */
const BENCH_BLOCKS = [
  { id: "m:meta:spend", x: 0, y: 0, w: 3, h: 4 },
  { id: "m:meta:conversions", x: 3, y: 0, w: 3, h: 4 },
  { id: "m:meta:ctr", x: 6, y: 0, w: 3, h: 4 },
  { id: "m:google:conversions", x: 9, y: 0, w: 3, h: 4 },
  { id: "c:trend:conversions", x: 0, y: 4, w: 7, h: 12, title: "Resultados por dia" },
  { id: "c:rank:campaigns:conversions:desc", x: 7, y: 4, w: 5, h: 12 },
];

/** Imagem de mentira de um anúncio (só para ver a tela com imagem, como nas contas reais). */
const BENCH_TONES = [["#1f6f4a", "#e9f5ee"], ["#7a3e9d", "#f3e8fb"], ["#b4532a", "#fdeee6"], ["#1d5fa8", "#e6f0fb"], ["#8a6d1b", "#fbf4dc"]];
function benchImage(seed: string, title: string): string {
  const n = [...seed].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const [ink, paper] = BENCH_TONES[n % BENCH_TONES.length];
  const text = title.replace(/[<>&"']/g, "").slice(0, 22);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><rect width="400" height="500" fill="${paper}"/><circle cx="${120 + (n % 160)}" cy="190" r="120" fill="${ink}" opacity=".18"/><rect x="60" y="110" width="280" height="200" rx="24" fill="${ink}"/><circle cx="200" cy="210" r="46" fill="${paper}"/><rect x="40" y="350" width="320" height="26" rx="13" fill="${ink}"/><rect x="40" y="392" width="210" height="18" rx="9" fill="${ink}" opacity=".45"/><text x="40" y="460" font-family="Arial" font-weight="700" font-size="22" fill="${ink}">${text}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
const withImages = (c: CreativesData): CreativesData => ({
  ...c,
  gallery: c.gallery.map((g) => ({ ...g, thumbnailUrl: benchImage(g.id, g.name) })),
  compare: c.compare.map((a) => ({ ...a, thumbnailUrl: benchImage(a.id, a.name) })),
});

export function TemplatesBench() {
  const router = useRouter();
  const pathname = usePathname();
  const q = useSearchParams();
  const visuals = [...VISUAL_LIST, ...DRAFT_VISUALS];
  const visual = (visuals.find((v) => v.id === q.get("visual"))?.id ?? "lavanda") as VisualId;
  const objective = (OBJECTIVES.find((o) => o.id === q.get("objetivo"))?.id ?? "ecommerce") as ObjectiveId;
  const accountsKey = q.get("contas") ?? "meta,google,ga4";
  const featuresKey = q.get("recursos") ?? "";
  const accounts = useMemo(() => list(accountsKey, ""), [accountsKey]);
  const features = useMemo(() => list(featuresKey, "") as FeatureId[], [featuresKey]);
  const plan = (PLANS.find((p) => p === q.get("plano")) ?? "avancado") as Exclude<Tier, "personalizado">;
  const hideSpend = q.get("ocultar") === "1";
  const showBar = q.get("barra") !== "0";
  const asApp = q.get("app") === "1";
  const asLink = asApp || q.get("link") === "1";
  const withLogo = q.get("logo") === "1";
  // páginas personalizadas e ocultas, como viriam do dashboard salvo
  const customKey = q.get("personalizadas") ?? "";
  const hiddenKey = q.get("ocultas") ?? "";
  const customNames = useMemo(() => list(customKey, "").map((n) => n.trim()).filter(Boolean).slice(0, CUSTOM_PAGE_IDS.length), [customKey]);
  const pageTitles = useMemo(() => Object.fromEntries(customNames.map((n, i) => [CUSTOM_PAGE_IDS[i], n])), [customNames]);
  const pages = useMemo(() => visiblePages([...composePages(accounts, features), ...customNames.map((_, i) => CUSTOM_PAGE_IDS[i])], list(hiddenKey, "")).visible, [accounts, features, customNames, hiddenKey]);
  const layout = useMemo(() => (q.get("blocos") === "1" && customNames.length ? { [CUSTOM_PAGE_IDS[0]]: BENCH_BLOCKS } : undefined), [q, customNames]);
  // a aba de dentro de Criativos e o link antigo de uma página que virou aba (?pagina=conteudo)
  const cq = useMemo(() => {
    const parsed = parseCreativesQuery(Object.fromEntries(q.entries()));
    const aba = q.get("aba");
    return creativesLanding(pages, { ...parsed, tab: aba === "comparativo" || aba === "conteudo" ? aba : parsed.tab });
  }, [q, pages]);
  const page = (cq.page && pages.includes(cq.page) ? cq.page : pages[0]) as PageId;
  const real = q.get("dados") === "reais";
  const images = q.get("imagens") === "1";
  const t = dashboardTemplate(composedId(visual, objective));

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(q.toString());
    if (value === null || value === "") next.delete(key);
    else next.set(key, value);
    if (key !== "pagina") next.delete("pagina");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  const toggle = (key: string, current: string[], item: string) => set(key, (current.includes(item) ? current.filter((x) => x !== item) : [...current, item]).join(","));

  const spec = { templateId: t?.id ?? "", name: t?.name ?? "", client: "Loja Verde", pages, pageTitles, layout, settings: DEFAULT_SETTINGS, brand: { color: "", logo: withLogo ? BENCH_LOGO : undefined, hideVyz: q.get("semvyz") === "1" } };
  const creatives = useMemo(() => {
    if (!t || real) return undefined;
    const c = sampleCreatives(t, { name: spec.name, client: spec.client, settings: DEFAULT_SETTINGS }, pages, { tier: plan, tab: cq.tab, ads: cq.ads, upsell: !asLink }, { period: "30d", customDays: 30, hideSpend });
    return c && images ? withImages(c) : c;
  }, [t, real, images, spec.name, spec.client, pages, plan, cq, hideSpend, asLink]);
  // como nas contas ligadas: os criativos do próprio dashboard, com a imagem de cada anúncio
  const dataset = useMemo(() => {
    if (!t || !real || !images) return undefined;
    const ds = datasetFor({ templateId: t.id, name: spec.name, client: spec.client, settings: DEFAULT_SETTINGS }, 30);
    return { ...ds, creatives: ds.creatives.map((c, i) => (i % 5 === 4 ? c : { ...c, imageUrl: benchImage(c.id, c.name) })) };
  }, [t, real, images, spec.name, spec.client]);
  const isDraft = DRAFT_VISUALS.some((v) => v.id === visual);

  const bar = (
    <div className="border-b border-line bg-card/95 px-4 py-3 shadow-[0_12px_40px_-16px_rgba(0,0,0,.45)] backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px]">
        <strong className="text-[13px]">Bancada de modelos</strong>
        <Group label="Visual">
          {visuals.map((v) => (
            <Chip key={v.id} on={v.id === visual} onClick={() => set("visual", v.id)}>
              {v.name}
              {v.draft && <span className="ml-1 rounded-full bg-[#d9a23b]/25 px-1.5 text-[10px] text-[#b07f1c]">rascunho</span>}
            </Chip>
          ))}
        </Group>
        <Group label="Objetivo">
          <select value={objective} onChange={(e) => set("objetivo", e.target.value)} className="h-7 rounded-control border border-line bg-bg px-2">
            {OBJECTIVES.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Group>
        <Group label="Contas">
          {ACCOUNTS.map((a) => (
            <Chip key={a} on={accounts.includes(a)} onClick={() => toggle("contas", accounts, a)}>
              {a}
            </Chip>
          ))}
        </Group>
        <Group label="Recursos">
          {FEATURES.map((f) => (
            <Chip key={f.id} on={features.includes(f.id)} onClick={() => toggle("recursos", features, f.id)}>
              {f.label}
            </Chip>
          ))}
        </Group>
        <Group label="Plano">
          {PLANS.map((p) => (
            <Chip key={p} on={p === plan} onClick={() => set("plano", p)}>
              {TIER_LABEL[p]}
            </Chip>
          ))}
        </Group>
        <Group label="">
          <Chip on={hideSpend} onClick={() => set("ocultar", hideSpend ? null : "1")}>
            Investimento oculto
          </Chip>
          <Chip on={asLink} onClick={() => set("link", asLink ? null : "1")}>
            Link compartilhado
          </Chip>
          <Chip on={withLogo} onClick={() => set("logo", withLogo ? null : "1")}>
            Logo do cliente
          </Chip>
          <ThemeToggle />
        </Group>
      </div>
      <p className="mt-1.5 text-[11.5px] text-fg-2">
        {t ? <code>{t.id}</code> : "modelo não encontrado"} · plano do modelo: {t ? TIER_LABEL[t.tier] : "?"}
        {isDraft ? " · RASCUNHO: não aparece na galeria nem no banco" : ""} · abas: {pages.map((p) => PAGES[p]?.name ?? p).join(", ")} · salvar fica só nesta aba do navegador
      </p>
    </div>
  );

  const body = t ? (
    <DashboardBody
      // remonta ao trocar de modelo, contas ou plano: o estado do Personalizar começa do zero
      key={`${t.id}|${pages.join()}|${plan}|${hideSpend}|${asLink}|${real}|${images}`}
      spec={spec}
      hideSpend={hideSpend}
      initialPage={page}
      printing={q.get("pdf") === "1"}
      customizeId={asLink ? undefined : "00000000-0000-0000-0000-000000000000"}
      saveMetrics={ok}
      saveCards={ok}
      saveLayout={ok}
      askLayout={askLayout}
      canArrange={!asLink && canArrangeLayout(plan)}
      creatives={creatives}
      dataset={dataset}
      creativesAccess={{ tier: plan, upsell: !asLink, tab: cq.tab }}
      {...(asApp ? { fullScreen: true, embedded: true } : asLink ? { fullScreen: true, footnote: "Somente leitura · link válido até 31/12/2026" } : { backHref: "/dev/templates" })}
    />
  ) : (
    <p className="text-fg-2">Esse visual não tem modelo para o objetivo escolhido.</p>
  );

  return (
    <WorkspaceProvider session={benchSession(plan)}>
      <TooltipProvider>
        {/* a barra da bancada flutua por cima e só aparece com o mouse no topo: a tela embaixo é a do cliente */}
        {showBar && (
          <div className="group fixed inset-x-0 top-0 z-[200] h-3 focus-within:h-auto hover:h-auto">
            <div className="-translate-y-full opacity-0 transition-[transform,opacity] duration-200 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100">{bar}</div>
            <span className="pointer-events-none absolute top-0 left-1/2 h-1 w-16 -translate-x-1/2 rounded-b-full bg-accent/60 group-hover:opacity-0" aria-hidden />
          </div>
        )}
        {/* a mesma moldura da página real do dashboard (/painel/dashboards/[id]) ou a do link compartilhado (/r/<token>) */}
        {asApp ? (
          <div data-app-view>
            <PublicShell bleed>{body}</PublicShell>
          </div>
        ) : asLink ? (
          <PublicShell bleed>{body}</PublicShell>
        ) : (
          <FocusShell>{body}</FocusShell>
        )}
      </TooltipProvider>
    </WorkspaceProvider>
  );
}

/** Sessão de mentira, só para a moldura do painel (aviso da assinatura, papel, plano). */
function benchSession(tier: Exclude<Tier, "personalizado">): WorkspaceSession {
  return {
    user: { id: "u-bancada", email: "bancada@exemplo.com", fullName: "Bancada", avatarUrl: null },
    workspace: { id: "ws-bancada", name: "Loja Verde", slug: "loja-verde", businessTypeId: "ecommerce", brandColor: "#4B5320", brandLogoUrl: null, hideVyzBrand: false, onboardingStep: "done", onboardingCompletedAt: "2026-11-01T00:00:00.000Z", timezone: "America/Sao_Paulo", currency: "BRL", product: "dash" },
    role: "owner",
    access: { hasAccess: true, tier, status: "active", interval: "year", accountsQuantity: 5, currentPeriodEnd: "2027-11-01T00:00:00.000Z", cancelAtPeriodEnd: false, entitlements: ENTITLEMENTS[tier] },
    usage: { dashboards: 1, landingPages: 0, publishedLandingPages: 0, enabledAdAccounts: 3, billableAccounts: 3, activeConnections: 2, projects: 1 },
    memberships: [{ id: "ws-bancada", name: "Loja Verde", role: "owner" }],
  };
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {label && <span className="text-fg-2">{label}</span>}
      {children}
    </span>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`inline-flex h-7 items-center rounded-chip border px-2.5 ${on ? "border-accent bg-accent text-on-accent" : "border-line hover:border-accent"}`}>
      {children}
    </button>
  );
}
