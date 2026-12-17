"use client";

// Visual "Astro": claro ou escuro, violeta e rosa. Menu lateral flutuante (só os ícones; abre
// por cima do conteúdo ao passar o mouse ou ao chegar pelo teclado), o cabeçalho de cada aba
// com o ícone e o título com a segunda parte no degradê, a fileira de números e os painéis.
// Na primeira aba: a tendência por dia empilhada por plataforma, plataforma contra plataforma,
// o funil cruzado, as campanhas mais fortes (índice de força), o que o site confirma e a tabela
// de campanhas com o detalhe da escolhida "em foco". As outras abas são as padrão, no tema dele.

import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  BarChart3,
  Briefcase,
  Camera,
  CircleDollarSign,
  Eye,
  Filter,
  Flag,
  GalleryHorizontalEnd,
  Globe,
  Layers,
  LayoutGrid,
  LayoutList,
  Megaphone,
  MoonStar,
  MousePointerClick,
  Percent,
  PieChart,
  Radar,
  Search,
  Siren,
  Sun,
  Target,
  TrendingUp,
  Type,
  Users,
  CalendarDays,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { metric } from "@/features/metrics/definitions";
import { PAGES } from "@/features/templates/pages";
import { PAGE_PLATFORM } from "@/features/templates/dashboards/composed";
import type { PageId } from "@/features/templates/types";
import { SkinBar, SkinChrome, SkinPage } from "./bklit-blocks";
import { SkinGrid } from "./SkinGrid";
import { ASTRO, ASTRO_CSS, astroVars, BRAND, GRADIENT, KpiRow, platformLabel, strengths, useAstroTheme, variation, type Kpi } from "./AstroParts";
import { adPlatforms, CampaignDetail, CampaignsPanel, DuelPanel, FunnelPanel, SitePanel, TopCampaignsPanel, TrendPanel } from "./AstroPanels";
import { chrono, goalOf, initials, value, type SkinProps } from "./shared";
import { series } from "@/features/metrics/compute";

const PAGE_ICON: Partial<Record<PageId, LucideIcon>> = {
  "visao-geral": LayoutGrid,
  "acoes-hoje": Siren,
  "meta-ads": Megaphone,
  criativos: GalleryHorizontalEnd,
  publico: Users,
  "google-ads": Search,
  termos: Type,
  site: Globe,
  "canais-site": Radar,
  crm: Briefcase,
  instagram: Camera,
  "pagina-facebook": Flag,
  conteudo: LayoutList,
  "criativos-ao-vivo": Layers,
  previsao: TrendingUp,
  mmm: PieChart,
  metas: Target,
  comparativo: ArrowLeftRight,
  funil: Filter,
  campanhas: Megaphone,
};

/** Grupos do menu, como na referência: mídia paga, análise do site e orgânico. */
const GROUP: Partial<Record<PageId, string>> = {
  site: "Analytics",
  "canais-site": "Analytics",
  crm: "Vendas",
  instagram: "Orgânico",
  "pagina-facebook": "Orgânico",
  conteudo: "Orgânico",
  previsao: "Análise",
  mmm: "Análise",
  metas: "Análise",
  comparativo: "Análise",
  funil: "Análise",
};
const groupOf = (p: PageId) => GROUP[p] ?? "Mídia paga";

/** A parte do título que qualifica a aba, no degradê ("Visão geral Google + Meta"). */
function qualifier(p: PageId, platforms: string[]): string {
  // aba de uma plataforma só (Criativos e Público são da Meta): o nome dela, não a soma
  const only = PAGE_PLATFORM[p];
  if (p === "criativos" && only) return platformLabel(only);
  if (p === "visao-geral" || p === "campanhas") return platforms.length ? platforms.join(" + ") : "consolidado";
  if (p === "meta-ads") return "Facebook + Instagram";
  if (p === "google-ads") return "detalhado";
  if (p === "site") return "GA4";
  if (p === "canais-site") return "mídia × site";
  if (p === "instagram" || p === "pagina-facebook") return "orgânico";
  return "";
}

export function AstroSkin({ ctx, name, client, pages, active, onPage, periodLabel, grid, controls, note, children, screen, bar }: SkinProps) {
  const [theme, setTheme] = useAstroTheme();
  const t = ASTRO[theme];
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const later = (v: boolean, ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(v), ms);
  };

  const g = goalOf(ctx.profile, ctx.cur.leads);
  const platforms = adPlatforms(ctx);
  const compare = ctx.compare !== false;
  const strength = useMemo(() => strengths(ctx.ds.campaigns, compare), [ctx.ds.campaigns, compare]);
  const days = chrono(ctx.ds.current);
  const chosen = ctx.ds.campaigns.find((c) => c.id === selected) ?? null;
  const pick = (id: string) => {
    setSelected(id);
    // no celular o detalhe fica embaixo da tabela: rola até ele
    requestAnimationFrame(() => document.querySelector(`[data-detalhe="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };

  const d = (id: Parameters<typeof value>[1], mode: "relative" | "pp" = "relative") => (compare ? variation(ctx.cur[id], ctx.prev[id], mode) : null);
  const vs = (id: Parameters<typeof value>[1]) => (compare && ctx.prev[id] ? `vs ${value(ctx, id, ctx.prev)}` : "");
  const spark = (id: Parameters<typeof value>[1]) => series(days, id);
  const kpis: Kpi[] = [
    { id: "spend", label: "Investimento", value: value(ctx, "spend"), delta: ctx.hideSpend ? null : d("spend"), footer: ctx.hideSpend ? "oculto neste link" : vs("spend"), spark: ctx.hideSpend ? undefined : spark("spend"), color: BRAND.pink, icon: CircleDollarSign, featured: true, hint: `Soma do custo de ${platforms.length ? platforms.map(platformLabel).join(" e ") : "todas as plataformas"} no período.` },
    { id: "impressions", label: "Impressões", value: value(ctx, "impressions"), delta: d("impressions"), footer: vs("impressions"), spark: spark("impressions"), icon: Eye },
    { id: "clicks", label: "Cliques", value: value(ctx, "clicks"), delta: d("clicks"), footer: vs("clicks"), spark: spark("clicks"), icon: MousePointerClick },
    { id: "ctr", label: "CTR", value: value(ctx, "ctr"), delta: d("ctr", "pp"), mode: "pp", footer: vs("ctr"), spark: spark("ctr"), icon: Percent },
    { id: g.conv, label: metric(g.conv, ctx.profile).label, value: value(ctx, g.conv), delta: d(g.conv), footer: vs(g.conv), spark: spark(g.conv), icon: Target },
    { id: g.cost, label: metric(g.cost, ctx.profile).label, value: value(ctx, g.cost), delta: ctx.hideSpend ? null : d(g.cost), invert: true, footer: ctx.hideSpend ? "" : vs(g.cost), spark: ctx.hideSpend ? undefined : spark(g.cost), icon: Target, hint: `${metric(g.cost, ctx.profile).label} = investimento ÷ ${metric(g.conv, ctx.profile).label.toLowerCase()}.` },
    g.sales
      ? { id: "roas", label: "ROAS", value: value(ctx, "roas"), delta: ctx.hideSpend ? null : d("roas"), footer: ctx.hideSpend ? "" : vs("roas"), spark: ctx.hideSpend ? undefined : spark("roas"), icon: TrendingUp, hint: "Receita atribuída ÷ investimento." }
      : { id: "convRate", label: metric("convRate", ctx.profile).label, value: value(ctx, "convRate"), delta: d("convRate", "pp"), mode: "pp" as const, footer: vs("convRate"), spark: spark("convRate"), icon: TrendingUp },
  ];

  const duel = platforms.length >= 2 ? ([platforms[0], platforms[1]] as const) : null;
  const hasSite = ctx.cur.sessions > 0 && ctx.cur.conversions > 0 && platforms.length > 0;
  const hasCampaigns = ctx.ds.campaigns.length > 0;
  // nada em branco: sem a segunda plataforma, sem site ou sem campanhas, o bloco sai e o vizinho ocupa
  const hidden = [...(duel ? [] : ["s-duelo"]), ...(hasSite ? [] : ["s-site"]), ...(hasCampaigns ? [] : ["s-fortes", "s-campanhas", "s-detalhe"])];

  const nodes = {
    "s-kpis": <KpiRow kpis={kpis} />,
    "s-tendencia": <TrendPanel ctx={ctx} t={t} />,
    "s-duelo": duel ? <DuelPanel ctx={ctx} t={t} a={duel[0]} b={duel[1]} /> : null,
    "s-funil": <FunnelPanel ctx={ctx} t={t} />,
    "s-fortes": <TopCampaignsPanel ctx={ctx} t={t} strength={strength} onPick={pick} onAll={pages.includes("campanhas") ? () => onPage?.("campanhas") : undefined} />,
    "s-site": <SitePanel ctx={ctx} t={t} />,
    "s-campanhas": <CampaignsPanel ctx={ctx} t={t} strength={strength} selected={selected} onPick={pick} />,
    "s-detalhe": <CampaignDetail ctx={ctx} t={t} campaign={chosen} strength={chosen ? strength.get(chosen.id) : null} />,
  };

  const Icon = PAGE_ICON[active] ?? BarChart3;
  const qual = qualifier(active, platforms.map(platformLabel));
  const groups = pages.reduce<{ name: string; items: PageId[] }[]>((acc, p) => {
    const name = groupOf(p);
    const last = acc.at(-1);
    if (last?.name === name) last.items.push(p);
    else acc.push({ name, items: [p] });
    return acc;
  }, []);
  const ThemeIcon = theme === "claro" ? MoonStar : Sun;

  return (
    <div
      data-visual="astro"
      data-chart-theme
      className={`astro @container ${screen ? "min-h-dvh" : "rounded-[22px]"}`}
      style={{
        ...astroVars(t),
        background: t.bg,
        backgroundImage: `radial-gradient(60rem 30rem at 85% 110%, ${t.glow1}, transparent 60%), radial-gradient(40rem 24rem at 10% -10%, ${t.glow2}, transparent 60%)`,
        fontFamily: "Rubik, var(--font-sans), system-ui, sans-serif",
      }}
    >
      <style>{ASTRO_CSS}</style>
      <SkinBar palette={t} bar={bar} className="px-3 pt-3 @[1024px]:pl-[88px]" />
      <div className={`relative flex min-w-0 gap-3 p-3 ${screen ? "pb-[var(--screen-pb,7rem)]" : ""}`}>
        {/* menu flutuante: 64 px com os ícones; abre para 256 px por cima do conteúdo (não empurra).
            O z-30 fica aqui e não só no menu: em tela cheia este bloco é sticky, e sticky cria uma
            camada própria; sem o z, os cartões que vêm depois passavam por cima do menu aberto. */}
        <div className={`relative z-30 hidden w-16 shrink-0 @[1024px]:block ${screen ? "sticky top-3 h-[calc(100dvh-1.5rem)] self-start" : ""}`}>
          <aside
            aria-label="Páginas do dashboard"
            data-open={open}
            onMouseEnter={() => later(true, 70)}
            onMouseLeave={() => later(false, 160)}
            onFocusCapture={() => later(true, 0)}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) later(false, 0);
            }}
            className={`group/sb absolute inset-y-0 left-0 z-30 flex flex-col overflow-hidden rounded-[22px] border border-line backdrop-blur-xl transition-[width] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] ${open ? "w-64" : "w-16"} ${screen ? "" : "max-h-[calc(100dvh-2rem)]"}`}
            style={{ background: "var(--a-sidebar)", boxShadow: "var(--a-shadow-float)" }}
          >
            <div className="relative flex h-16 shrink-0 items-center gap-3 px-[14px]">
              <span className="grid size-9 shrink-0 place-items-center rounded-[12px] text-[12px] font-bold text-white" style={{ background: GRADIENT }}>
                {initials(client)}
              </span>
              <span className={`min-w-0 transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}>
                <span className="block truncate text-[13px] font-semibold">{client}</span>
                <span className="block truncate text-[10.5px] text-fg-2">{name}</span>
              </span>
            </div>
            <nav data-tour="abas" className="flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto px-2 pb-2 [scrollbar-width:none]">
              {groups.map((gr, gi) => (
                <div key={`${gr.name}-${gi}`} className="flex flex-col gap-1">
                  <div className="relative flex h-7 items-center px-3.5">
                    <span className={`h-px w-5 bg-line transition-opacity ${open || gi === 0 ? "opacity-0" : "opacity-100"}`} />
                    <span className={`absolute left-3.5 text-[10px] font-medium tracking-[0.12em] whitespace-nowrap text-fg-2 uppercase transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}>{gr.name}</span>
                  </div>
                  {gr.items.map((p) => {
                    const PIcon = PAGE_ICON[p] ?? BarChart3;
                    const on = p === active;
                    return (
                      <button
                        key={p}
                        type="button"
                        title={open ? undefined : PAGES[p].name}
                        onClick={() => onPage?.(p)}
                        aria-current={on ? "page" : undefined}
                        className={`group/it relative flex h-10 shrink-0 items-center gap-3 rounded-[16.8px] px-3.5 text-left text-[13px] font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-violet)]/50 ${on ? "text-fg" : "text-fg-2 hover:text-fg"}`}
                      >
                        {on ? (
                          <>
                            <span className="absolute inset-0 rounded-[16.8px]" style={{ background: "var(--a-accent)", boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${BRAND.violet} 10%, transparent)` }} />
                            <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full" style={{ background: `linear-gradient(${BRAND.violet}, ${BRAND.pink})` }} />
                          </>
                        ) : (
                          <span className="absolute inset-0 rounded-[16.8px] bg-[var(--a-muted)] opacity-0 transition-opacity group-hover/it:opacity-100" />
                        )}
                        <span className="relative grid size-5 shrink-0 place-items-center" style={on ? { color: "var(--a-pink)" } : undefined}>
                          <PIcon size={18} aria-hidden />
                        </span>
                        <span className={`relative min-w-0 leading-tight transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}>
                          <span className="block truncate">{PAGES[p].name}</span>
                          <span className="block max-w-[170px] truncate text-[10.5px] font-normal text-fg-2">{PAGES[p].description}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="shrink-0 border-t border-line p-2">
              <button
                type="button"
                onClick={() => setTheme(theme === "claro" ? "escuro" : "claro")}
                aria-label={theme === "claro" ? "Usar tema escuro" : "Usar tema claro"}
                className="flex h-10 w-full items-center gap-3 rounded-[16.8px] px-3.5 text-[13px] font-medium whitespace-nowrap text-fg-2 hover:bg-[var(--a-muted)] hover:text-fg"
              >
                <ThemeIcon size={18} className="shrink-0" aria-hidden />
                <span className={`transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}>{theme === "claro" ? "Tema escuro" : "Tema claro"}</span>
              </button>
            </div>
          </aside>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* no celular e no estreito: as abas numa faixa que rola de lado e o tema ao lado */}
          <div className="flex items-center gap-2 @[1024px]:hidden">
            <nav aria-label="Páginas do dashboard" className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
              {pages.map((p) => {
                const PIcon = PAGE_ICON[p] ?? BarChart3;
                const on = p === active;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onPage?.(p)}
                    aria-current={on ? "page" : undefined}
                    className={`flex h-10 shrink-0 items-center gap-1.5 rounded-[16.8px] border px-3 text-[12.5px] font-medium whitespace-nowrap ${on ? "border-transparent text-fg" : "border-line bg-card text-fg-2"}`}
                    style={on ? { background: "var(--a-accent)" } : undefined}
                  >
                    <PIcon size={15} aria-hidden style={on ? { color: "var(--a-pink)" } : undefined} /> {PAGES[p].name}
                  </button>
                );
              })}
            </nav>
            <button type="button" onClick={() => setTheme(theme === "claro" ? "escuro" : "claro")} aria-label={theme === "claro" ? "Usar tema escuro" : "Usar tema claro"} className="grid size-10 shrink-0 place-items-center rounded-[16.8px] border border-line bg-card text-fg-2">
              <ThemeIcon size={18} aria-hidden />
            </button>
          </div>

          {/* cabeçalho da aba: ícone, título com a segunda parte no degradê e a descrição */}
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[16.8px] border border-line bg-card" style={{ color: "var(--a-pink)", boxShadow: "var(--a-shadow-card)" }}>
                <Icon size={20} aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 truncate text-[clamp(1.05rem,1.3vw,1.3rem)] leading-tight font-semibold tracking-tight">
                  <span className="truncate">{PAGES[active].name}</span>
                  {qual && <span className="a-gradient-text truncate">{qual}</span>}
                </h2>
                <p className="truncate text-[12px] text-fg-2">
                  {client} · {PAGES[active].description}
                </p>
              </div>
            </div>
            {!controls && (
              <span className="flex h-10 items-center gap-2 rounded-[16.8px] border border-line bg-card px-3 text-[13px] font-medium" style={{ boxShadow: "var(--a-shadow-card)" }}>
                <CalendarDays size={16} style={{ color: "var(--a-pink)" }} aria-hidden /> {periodLabel}
              </span>
            )}
          </header>

          <SkinChrome palette={t} controls={controls} note={note} screen={screen} />

          {children ? (
            <SkinPage palette={t}>{children}</SkinPage>
          ) : (
            <SkinGrid skin="astro" ctx={ctx} grid={grid} nodes={nodes} hide={hidden} />
          )}
        </div>
      </div>
    </div>
  );
}
