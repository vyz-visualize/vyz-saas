"use client";

// Peças do visual "Astro" (docs da referência: painéis com cabeçalho de ícone, fileira de
// números com a minilinha, variação com seta e cor de bom ou ruim, índice de força das
// campanhas e o painel "em foco" do item escolhido). Claro ou escuro: a pessoa troca no menu
// e a escolha fica salva neste navegador.

import type { LucideIcon } from "lucide-react";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { useId, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useElementSize } from "@/components/charts/useSize";
import { PLATFORMS, type PlatformId } from "@/features/accounts/platforms";
import type { Campaign } from "@/features/metrics/source";
import { brl, brlCompact, decimal, int, pct } from "@/lib/format";
import { Spark, themeVars, type SkinPalette } from "./bklit-blocks";

// ---- tema -----------------------------------------------------------------------------

export type AstroTheme = "claro" | "escuro";

/** Cores fixas do Astro (iguais nos dois temas): a marca e o degradê. */
export const BRAND = { violet: "#6d3ee6", magenta: "#c13aa8", pink: "#e8336c" };
export const GRADIENT = `linear-gradient(90deg, ${BRAND.violet} 0%, ${BRAND.magenta} 50%, ${BRAND.pink} 100%)`;

type Tokens = SkinPalette & {
  violet: string;
  pink: string;
  teal: string;
  blue: string;
  amber: string;
  magenta: string;
  other: string;
  compare: string;
  muted2: string;
  accent2: string;
  secondary: string;
  secondaryFg: string;
  goodText: string;
  badText: string;
  warning: string;
  shadowCard: string;
  shadowFloat: string;
  glow1: string;
  glow2: string;
  seq: [string, string, string, string];
  sidebar: string;
};

export const ASTRO: Record<AstroTheme, Tokens> = {
  claro: {
    scheme: "light",
    bg: "#f4f5fb",
    card: "#ffffff",
    fg: "#263645",
    fg2: "#687286",
    line: "#e6e8f2",
    accent: "#e8336c",
    accentSoft: "#f3eeff",
    onAccent: "#ffffff",
    muted: "#eceef5",
    error: "#c52b3c",
    errorSoft: "#fbe4e6",
    good: "#0b7d2a",
    violet: "#6d3ee6",
    pink: "#e8336c",
    teal: "#0ea5a0",
    blue: "#2f6fe4",
    amber: "#f2a600",
    magenta: "#c026d3",
    other: "#a3a9ba",
    compare: "#b4b9c8",
    muted2: "#f1f2f8",
    accent2: "#f3eeff",
    secondary: "#efeafd",
    secondaryFg: "#4c2bb8",
    goodText: "#0b7d2a",
    badText: "#c52b3c",
    warning: "#fbb315",
    shadowCard: "0 1px 2px rgba(38,54,69,0.04), 0 8px 24px -12px rgba(76,43,184,0.10)",
    shadowFloat: "0 10px 40px -12px rgba(76,43,184,0.25), 0 2px 6px rgba(38,54,69,0.06)",
    glow1: "rgba(109,62,230,0.10)",
    glow2: "rgba(232,51,108,0.08)",
    seq: ["#b29cf5", "#8f6ced", "#6d3ee6", "#5128c2"],
    sidebar: "rgba(255,255,255,0.86)",
  },
  escuro: {
    scheme: "dark",
    bg: "#0f0d17",
    card: "#17141f",
    fg: "#edebf5",
    fg2: "#9d98b0",
    line: "rgba(255,255,255,0.08)",
    accent: "#ee4a79",
    accentSoft: "#241e36",
    onAccent: "#ffffff",
    muted: "#26222f",
    error: "#ff7d8c",
    errorSoft: "#3a1d26",
    good: "#3fd16a",
    violet: "#8b6cf0",
    pink: "#ee4a79",
    teal: "#0f9e97",
    blue: "#4a86ee",
    amber: "#c78a0e",
    magenta: "#cf48df",
    other: "#6b6780",
    compare: "#5d5970",
    muted2: "#211d2c",
    accent2: "#241e36",
    secondary: "#261f3d",
    secondaryFg: "#cbbdfb",
    goodText: "#3fd16a",
    badText: "#ff7d8c",
    warning: "#fbb315",
    shadowCard: "0 1px 2px rgba(0,0,0,0.3), 0 8px 24px -12px rgba(0,0,0,0.5)",
    shadowFloat: "0 10px 40px -12px rgba(0,0,0,0.6), 0 2px 6px rgba(0,0,0,0.3)",
    glow1: "rgba(139,108,240,0.16)",
    glow2: "rgba(238,74,121,0.10)",
    seq: ["#463196", "#5d40c4", "#7a5ae6", "#9d86f2"],
    sidebar: "rgba(23,20,31,0.86)",
  },
};

/** Tokens do Astro no contêiner: os da VYZ (themeVars) e os próprios, lidos pelas classes abaixo. */
export function astroVars(t: Tokens): CSSProperties {
  return {
    ...themeVars(t),
    "--a-violet": t.violet,
    "--a-pink": t.pink,
    "--a-muted": t.muted2,
    "--a-accent": t.accent2,
    "--a-secondary": t.secondary,
    "--a-secondary-fg": t.secondaryFg,
    "--a-good": t.goodText,
    "--a-bad": t.badText,
    "--a-warning": t.warning,
    "--a-shadow-card": t.shadowCard,
    "--a-shadow-float": t.shadowFloat,
    "--a-compare": t.compare,
    "--a-sidebar": t.sidebar,
    "--a-gradient": GRADIENT,
    // tokens da VYZ que a barra do topo e os controles usam (período, comparar, ações): sem eles, no escuro, ficavam com as cores do claro
    "--surface-2": t.muted2,
    "--nav-bg": t.card,
    "--field": t.card,
    "--elev-card": t.shadowCard,
    "--elev-pop": t.shadowFloat,
    // gráficos da Bklit: a grade, o rótulo dos eixos e a mira na paleta do Astro
    "--chart-grid": t.scheme === "dark" ? "#26222f" : "#eceef5",
    "--chart-crosshair": t.violet,
    "--chart-label": t.scheme === "dark" ? "#8f8aa3" : "#7a8296",
  } as CSSProperties;
}

const KEY = "vyz:astro:tema";
const listeners = new Set<() => void>();
const read = (): AstroTheme => {
  try {
    return localStorage.getItem(KEY) === "escuro" ? "escuro" : "claro";
  } catch {
    return "claro";
  }
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
};

/** Claro ou escuro, salvo no navegador (no servidor e no primeiro desenho, o claro). */
export function useAstroTheme(): [AstroTheme, (t: AstroTheme) => void] {
  const theme = useSyncExternalStore(subscribe, read, () => "claro" as const);
  const set = (t: AstroTheme) => {
    try {
      localStorage.setItem(KEY, t);
    } catch {
      // sem armazenamento (aba anônima): troca só nesta tela
    }
    listeners.forEach((fn) => fn());
  };
  return [theme, set];
}

/**
 * Regras do Astro para o que vem de fora (os blocos padrão das outras abas e o Personalizar):
 * cantos de 21,6 px, a sombra de cartão e o título de 13,5 px com o filete no degradê da marca.
 */
export const ASTRO_CSS = `
.astro { font-feature-settings: "ss01", "cv11"; }
.astro ::selection { background: color-mix(in oklab, var(--a-violet) 22%, transparent); }
.astro .m-in, .astro section.rounded-\\[22px\\] { border-radius: 21.6px; box-shadow: var(--a-shadow-card); }
.astro [data-block] h3 { font-size: 13.5px; font-weight: 600; letter-spacing: -0.01em; }
.astro [data-block] h3::before { width: 3px; height: 14px; background: linear-gradient(var(--a-violet), var(--a-pink)); }
.astro .a-scroll { scrollbar-width: thin; scrollbar-color: color-mix(in oklab, var(--fg-2) 30%, transparent) transparent; }
.astro .a-gradient-text { background-image: var(--a-gradient); -webkit-background-clip: text; background-clip: text; color: transparent; }
.astro .a-focus {
  border-color: transparent; border-width: 1.5px;
  background:
    radial-gradient(120% 50% at 100% 0%, color-mix(in oklab, var(--a-violet) 12%, transparent), transparent 65%) padding-box,
    radial-gradient(90% 40% at 0% 100%, color-mix(in oklab, var(--a-pink) 8%, transparent), transparent 60%) padding-box,
    linear-gradient(var(--card), var(--card)) padding-box,
    linear-gradient(140deg, var(--a-violet), color-mix(in oklab, var(--a-violet) 35%, var(--a-pink)) 45%, var(--a-pink)) border-box;
  box-shadow: 0 1px 2px rgb(38 54 69 / 0.05), 0 22px 44px -22px color-mix(in oklab, var(--a-violet) 55%, transparent);
}
.astro .a-enter { animation: astro-enter 320ms cubic-bezier(0.22, 1, 0.36, 1) both; }
@keyframes astro-enter { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .astro .a-enter { animation: none; } }
`;

// ---- plataformas ----------------------------------------------------------------------

/** Cor fixa de cada plataforma em todas as abas (Meta violeta, Google rosa); as outras na ordem da paleta. */
export function platformColor(t: Tokens, id: PlatformId, i = 0): string {
  if (id === "meta" || id === "facebook" || id === "instagram") return id === "instagram" ? t.magenta : t.violet;
  if (id === "google" || id === "youtube") return t.pink;
  return [t.teal, t.blue, t.amber, t.magenta][i % 4] ?? t.other;
}

export const platformLabel = (id: PlatformId) => PLATFORMS[id]?.name ?? id;

/** Chip da plataforma: as iniciais sobre a cor dela a 13%. */
export function PlatformChip({ id, color, showLabel = false }: { id: PlatformId; color: string; showLabel?: boolean }) {
  const name = platformLabel(id);
  return (
    <span
      title={name}
      className={`inline-flex shrink-0 items-center gap-1 rounded-[9.6px] text-[10px] font-bold ${showLabel ? "px-1.5 py-0.5" : "size-5 justify-center"}`}
      style={{ background: `color-mix(in oklab, ${color} 13%, transparent)`, color }}
    >
      {(PLATFORMS[id]?.short ?? name).slice(0, 2)}
      {showLabel && <span className="text-[11px] font-medium text-fg/80">{name}</span>}
    </span>
  );
}

// ---- variação -------------------------------------------------------------------------

/** Variação: relativa ((atual − anterior) ÷ |anterior|) ou em pontos percentuais (taxas). null = sem base. */
export function variation(now: number, before: number | null | undefined, mode: "relative" | "pp" = "relative"): number | null {
  if (before == null || !Number.isFinite(before) || !Number.isFinite(now)) return null;
  if (mode === "pp") return now - before;
  return before === 0 ? null : (now - before) / Math.abs(before);
}

const MINUS = "−";

export function deltaText(v: number, mode: "relative" | "pp" = "relative"): string {
  const sign = v > 0 ? "+" : v < 0 ? MINUS : "";
  return mode === "pp" ? `${sign}${decimal(Math.abs(v) * 100, 1)} p.p.` : `${sign}${pct(Math.abs(v))}`;
}

/** A seta diz a direção; a cor diz se é bom ou ruim (custo: cair é bom). Sem base: "—". */
export function DeltaBadge({ value, invert = false, mode = "relative", size = "xs" }: { value: number | null; invert?: boolean; mode?: "relative" | "pp"; size?: "xs" | "sm" }) {
  const box = size === "xs" ? "px-1.5 py-px text-[10px]" : "px-1.5 py-0.5 text-[11px]";
  const icon = size === "xs" ? 10 : 12;
  if (value == null || !Number.isFinite(value))
    return <span className={`inline-flex shrink-0 items-center rounded-full bg-[var(--a-muted)] font-semibold text-fg-2 tnum ${box}`}>—</span>;
  const flat = mode === "pp" ? Math.abs(value) < 0.0005 : Math.abs(value) < 0.005;
  const good = flat ? null : value > 0 !== invert;
  const Icon = flat ? Minus : value > 0 ? TrendingUp : TrendingDown;
  const style: CSSProperties = flat
    ? { background: "var(--a-muted)", color: "var(--fg-2)" }
    : good
      ? { background: "color-mix(in oklab, #0aac23 12%, transparent)", color: "var(--a-good)" }
      : { background: "color-mix(in oklab, var(--error-fg) 12%, transparent)", color: "var(--a-bad)" };
  const word = flat ? "estável" : good ? "positivo" : "negativo";
  const text = flat ? deltaText(0, mode) : deltaText(value, mode);
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full font-semibold whitespace-nowrap tnum ${box}`} style={style} aria-label={`${value > 0 ? "aumento" : value < 0 ? "queda" : "variação"} de ${text}, ${word}`}>
      <Icon size={icon} strokeWidth={2.5} aria-hidden />
      {text}
    </span>
  );
}

// ---- painel ---------------------------------------------------------------------------

/** Painel: cabeçalho com o ícone num quadrado, título e subtítulo; o corpo ocupa o resto. `focus`: o item escolhido. */
export function Panel({ icon: Icon, title, subtitle, actions, focus = false, children, className = "", ...data }: { icon?: LucideIcon; title: string; subtitle?: ReactNode; actions?: ReactNode; focus?: boolean; children: ReactNode; className?: string; [k: `data-${string}`]: unknown }) {
  return (
    <section
      {...data}
      data-variant={focus ? "focus" : "default"}
      className={`relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-[21.6px] border border-line bg-card ${focus ? "a-focus" : ""} ${className}`}
      style={focus ? undefined : { boxShadow: "var(--a-shadow-card)" }}
    >
      <header className="flex shrink-0 items-start justify-between gap-x-3 gap-y-2 px-4 pt-3 pb-1.5 max-sm:flex-wrap">
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon && (
            <span
              className="grid size-7 shrink-0 place-items-center rounded-[12px]"
              style={focus ? { background: GRADIENT, color: "#fff", boxShadow: `0 6px 14px -6px ${BRAND.violet}` } : { background: "var(--a-accent)", color: "var(--a-violet)" }}
            >
              <Icon size={16} aria-hidden />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-[13.5px] leading-tight font-semibold">{title}</h2>
            {subtitle && <p className="truncate text-[11.5px] leading-tight text-fg-2">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function PanelFootnote({ children }: { children: ReactNode }) {
  return <p className="shrink-0 px-4 pb-2.5 text-[10.5px] leading-snug text-fg-2">{children}</p>;
}

export function Empty({ children = "Sem dados no período." }: { children?: ReactNode }) {
  return <p className="grid flex-1 place-items-center px-4 py-6 text-center text-[12px] text-fg-2">{children}</p>;
}

/** Controle segmentado: a opção ativa numa pílula clara. Troca a métrica de um gráfico (nunca duas escalas no mesmo eixo). */
export function Seg<T extends string>({ value, options, onChange, label, size = "xs" }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; size?: "xs" | "sm" }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="relative inline-flex shrink-0 items-center gap-0.5 rounded-[16.8px] border border-line bg-[var(--a-muted)] p-0.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            id={`${id}-${o.value}`}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`relative flex items-center rounded-[10px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-violet)]/40 ${size === "xs" ? "h-6 px-2 text-[11px]" : "h-8 px-2.5 text-[12px]"} ${on ? "bg-card text-fg shadow-sm ring-1 ring-line" : "text-fg-2 hover:text-fg"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Legenda em linha: obrigatória com duas séries ou mais. Tracejado = período anterior. */
export function InlineLegend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-fg-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.dashed ? <span className="h-0 w-3.5 border-t-2 border-dashed" style={{ borderColor: i.color }} aria-hidden /> : <span className="size-2 rounded-[3px]" style={{ background: i.color }} aria-hidden />}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

// ---- números do período ---------------------------------------------------------------

export type Kpi = {
  id: string;
  label: string;
  value: string;
  delta: number | null;
  invert?: boolean;
  mode?: "relative" | "pp";
  footer: string;
  spark?: number[];
  color?: string;
  icon?: LucideIcon;
  hint?: string;
  featured?: boolean;
};

/**
 * Cartão de número: rótulo e variação em cima, o valor grande, o "vs anterior" e a minilinha
 * embaixo. Compacto (cartão baixo, quando a fileira quebra em várias linhas no espaço de uma):
 * sai a linha de baixo e o valor fica sempre à vista.
 */
export function KpiCard({ k, compact = false }: { k: Kpi; compact?: boolean }) {
  const Icon = k.icon;
  return (
    <div
      data-kpi={k.id}
      className={`group @container relative flex min-w-0 flex-col justify-between overflow-hidden rounded-[21.6px] border px-3.5 pt-3 pb-2.5 ${k.featured ? "border-transparent" : "border-line bg-card"}`}
      style={k.featured ? { background: "linear-gradient(to bottom right, var(--card), color-mix(in oklab, var(--a-accent) 70%, transparent))", boxShadow: `var(--a-shadow-card), 0 0 0 1px color-mix(in oklab, ${BRAND.violet} 15%, transparent)` } : { boxShadow: "var(--a-shadow-card)" }}
    >
      {k.featured && <span className="absolute inset-x-0 top-0 h-[2px]" style={{ background: GRADIENT }} aria-hidden />}
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-medium text-fg-2" title={k.hint} aria-label={k.hint ? `${k.label}: ${k.hint}` : undefined}>
          {Icon && <Icon size={14} className="shrink-0 @max-[160px]:hidden" aria-hidden />}
          <span className={`truncate ${k.hint ? "cursor-help decoration-dotted underline-offset-[3px] group-hover:underline" : ""}`}>{k.label}</span>
        </p>
        <span className="@max-[150px]:hidden">
          <DeltaBadge value={k.delta} invert={k.invert} mode={k.mode} />
        </span>
      </div>
      <p className="mt-1.5 truncate text-[clamp(1.05rem,1.3vw,1.6rem)] leading-none font-semibold tracking-tight tnum">{k.value}</p>
      <div className={`mt-1.5 items-end justify-between gap-2 ${compact ? "hidden" : "flex"}`}>
        <p className="truncate pb-0.5 text-[10.5px] text-fg-2 tnum">{k.footer || " "}</p>
        <span className="hidden @max-[150px]:inline-flex">
          <DeltaBadge value={k.delta} invert={k.invert} mode={k.mode} />
        </span>
        {k.spark && k.spark.length > 1 && (
          <div className="-mr-1 -mb-0.5 h-6 w-[38%] max-w-24 shrink-0 @max-[150px]:hidden">
            <Spark values={k.spark} color={k.color ?? BRAND.violet} className="h-full w-full" endDot={false} strokeWidth={1.5} />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A fileira: todos numa linha só a partir de 1024 px; 3 colunas no médio; 2 no celular (o último
 * ímpar ocupa as duas). No encaixe da tela o bloco tem a altura de uma linha: quando a fileira
 * quebra em várias, cada cartão fica baixo e vira compacto (sem isso o valor era cortado).
 */
export function KpiRow({ kpis }: { kpis: Kpi[] }) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  const n = kpis.length;
  // as mesmas colunas do CSS abaixo (a fileira é o próprio container das consultas)
  const cssCols = !size ? n : size.width >= 1024 ? n : size.width >= 640 ? 3 : 2;
  const cell = (rows: number) => (size ? (size.height - 10 * (rows - 1)) / rows : Infinity);
  let cols = cssCols;
  let compact = false;
  // apertado (altura fixa do encaixe): quantas linhas de cartão compacto (62 px) cabem, e o resto em colunas
  if (size && cell(Math.ceil(n / cssCols)) < 88) {
    const fit = Math.max(1, Math.floor((size.height + 10) / 72));
    cols = Math.max(cssCols, Math.ceil(n / fit));
    compact = cell(Math.ceil(n / cols)) < 88;
  }
  return (
    <div ref={ref} className="@container h-full min-h-0">
      <div
        data-kpi-row
        className="grid h-full min-h-0 grid-cols-2 gap-2.5 @[640px]:grid-cols-3 @[1024px]:auto-cols-fr @[1024px]:grid-flow-col @[1024px]:grid-cols-none @max-[640px]:[&>:last-child:nth-child(odd)]:col-span-2"
        style={cols !== cssCols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoFlow: "row" } : undefined}
      >
        {kpis.map((k) => (
          <KpiCard key={k.id} k={k} compact={compact} />
        ))}
      </div>
    </div>
  );
}

// ---- índice de força ------------------------------------------------------------------

export type Strength = { score: number; parts: { efficiency: number; volume: number; return: number; momentum: number; quality: number } };

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
function median(values: number[]): number {
  const v = values.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return 0;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Índice de força de 0 a 100, sobre as campanhas da consulta (a mesma campanha pode ter notas
 * diferentes em abas diferentes): eficiência (custo contra a mediana) 34%, volume 22%, retorno
 * 20%, momento (variação dos resultados) 14% e qualidade (CTR contra a mediana) 10%. Sem
 * investimento no período: null ("—").
 */
export function strengths(campaigns: readonly Campaign[], compare = true): Map<string, Strength | null> {
  const cost = (c: Campaign) => (c.conversions > 0 ? c.spend / c.conversions : 0);
  const roas = (c: Campaign) => (c.spend > 0 ? c.revenue / c.spend : 0);
  const ctr = (c: Campaign) => (c.impressions > 0 ? c.clicks / c.impressions : 0);
  const medCost = median(campaigns.filter((c) => c.conversions > 0).map(cost));
  const medRoas = median(campaigns.map(roas));
  const medCtr = median(campaigns.map(ctr));
  const maxConv = Math.max(1, ...campaigns.map((c) => c.conversions));
  const out = new Map<string, Strength | null>();
  for (const c of campaigns) {
    if (c.spend <= 0) {
      out.set(c.id, null);
      continue;
    }
    const efficiency = clamp01(c.conversions > 0 && medCost > 0 ? medCost / cost(c) / 2 : 0);
    const volume = clamp01(Math.sqrt(c.conversions / maxConv));
    const ret = clamp01(medRoas > 0 ? roas(c) / medRoas / 2 : 0.5);
    const before = c.prev?.conversions ?? 0;
    const momentum = clamp01(!compare || before <= 0 ? 0.5 : 0.5 + (c.conversions - before) / before);
    const quality = clamp01(medCtr > 0 ? ctr(c) / medCtr / 2 : 0.5);
    const score = Math.round(100 * (0.34 * efficiency + 0.22 * volume + 0.2 * ret + 0.14 * momentum + 0.1 * quality));
    out.set(c.id, { score, parts: { efficiency, volume, return: ret, momentum, quality } });
  }
  return out;
}

export const strengthBand = (score: number) => (score >= 65 ? "Forte" : score >= 45 ? "Estável" : "Fraca");

/** Anel de 20 px preenchido pela nota (verde forte, violeta estável, vermelho fraca), com o número. */
export function StrengthBadge({ s, showLabel = true }: { s: Strength | null | undefined; showLabel?: boolean }) {
  if (!s) return <span className="text-[12px] text-fg-2">—</span>;
  const band = strengthBand(s.score);
  const color = band === "Forte" ? "#0aac23" : band === "Estável" ? "var(--a-violet)" : "var(--error-fg)";
  const r = 8;
  const len = 2 * Math.PI * r;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5" title={`Força ${s.score}/100: ${band}`}>
      <svg viewBox="0 0 20 20" className="size-5 -rotate-90" aria-hidden>
        <circle cx={10} cy={10} r={r} fill="none" stroke="var(--a-muted)" strokeWidth={3} />
        <circle cx={10} cy={10} r={r} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${(s.score / 100) * len} ${len}`} />
      </svg>
      <span className="text-[12px] font-semibold tnum">{s.score}</span>
      {showLabel && <span className="text-[10.5px] text-fg-2">{band}</span>}
    </span>
  );
}

// ---- formatos -------------------------------------------------------------------------

export const fmt = {
  money: (cents: number) => brl(cents, { decimals: false }),
  money2: (cents: number) => brl(cents),
  moneyCompact: (cents: number) => brlCompact(cents),
  int: (n: number) => int(Math.round(n)),
  compact: (n: number) => (n >= 1e6 ? `${decimal(n / 1e6, 1)} mi` : n >= 1e4 ? `${decimal(n / 1e3, 1)} mil` : int(Math.round(n))),
  pct: (r: number) => pct(r, 2),
  multiple: (r: number) => `${decimal(r, 1)}x`,
};
