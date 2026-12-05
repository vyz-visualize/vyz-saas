"use client";

import { ArrowRight, Building2, Check, LayoutDashboard, LayoutTemplate, Plug, Users, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { type PointerEvent, type ReactNode } from "react";
import { PlatformIcon } from "@/components/brand/PlatformIcon";
import { CutReveal } from "@/components/motion/CutReveal";
import { Reveal } from "@/components/motion/Reveal";
import { SectionWipe } from "@/components/motion/SectionWipe";
import { Odometer } from "@/components/ui/Odometer";
import { Segmented } from "@/components/ui/Segmented";
import { btn } from "@/components/ui/styles";
import { HelpTip } from "@/components/ui/Tooltip";
import { SHOW_LANDING_PAGES } from "@/lib/flags";
import { AVAILABLE_PLATFORM_LABEL, AVAILABLE_PLATFORMS } from "@/features/accounts/platforms";
import { usePlan } from "@/features/marketing/state/PlanProvider";
import { ENTITLEMENTS, membersLabel, planQuantities, type PlanLine } from "@/features/pricing/entitlements";
import { PLAN_TIPS, type PlanTipId } from "@/features/pricing/plan-tips";
import {
  DEFAULT_STATE,
  annualTotal,
  maxAnnualSavingPct,
  LP_PLAN_PAGES,
  PLAN_LABEL,
  lpMonthly,
  lpSetup,
  startingPrice,
  toQuery,
  type Period,
  type PlanId,
  type Product,
} from "@/features/pricing/pricing";
import { brl } from "@/lib/format";
import { MSG_SPECIALIST, waLink } from "@/lib/whatsapp";
import { AudioWave } from "./AudioWave";
import { SnapCarousel } from "./SnapCarousel";

// Planos: dois produtos (dashboards e landing pages, esta atrás de
// SHOW_LANDING_PAGES), três planos cada, e um clique até o checkout. Cada plano de dashboards tem
// um limite de workspaces (até 3, até 5 ou ilimitados); marca própria ou sob medida, Personalizado. As perguntas ficam na dobra seguinte.
// Em cada cartão de dashboards, as quatro quantidades vêm primeiro, na mesma ordem e com as mesmas
// palavras (planQuantities): clientes, contas conectadas por cliente, dashboards e usuários. Cada item
// tem a sua dica em linguagem simples (PLAN_TIPS, as mesmas da tabela de limites do painel).

const TIERS: PlanId[] = ["base", "pro", "avancado"];

// O que vale para qualquer plano: sai dos cartões e vai para o quadro abaixo deles.
const COMMON: ReactNode[] = ["Dashboards responsivos", "App para iOS e Android"];

// As que ainda não estão 100% (login, sincronização e dashboards): só no texto, sem ícone.
const IN_DEVELOPMENT = "TikTok Ads, LinkedIn Ads, YouTube, CRMs e outras";

/** O ícone de cada quantidade, o mesmo nos três cartões. */
const QUANTITY_ICON: Partial<Record<PlanTipId, LucideIcon>> = { workspaces: Building2, accounts: Plug, dashboards: LayoutDashboard, members: Users };

/** Item do cartão: o texto e, nos dashboards, a dica de PLAN_TIPS. */
type Feature = { text: string; tip?: PlanTipId };

type Card = {
  pitch: string;
  templates: string;
  templatesTip?: PlanTipId;
  /** As quantidades do plano (dashboards): abrem o cartão, num quadro só delas. */
  quantities?: PlanLine[];
  features: Feature[];
  /** Linha pequena abaixo do preço. */
  caption: string;
  price: number;
  /** Cobrança única na entrada (LP). */
  setup?: number;
  top?: ReactNode;
};

function dashCard(tier: PlanId, period: Period): Card {
  const e = ENTITLEMENTS[tier];
  const base = {
    price: startingPrice(tier, period),
    // o limite de workspaces saiu daqui: é a primeira linha do quadro de quantidades, logo abaixo
    caption: period === "anual" ? `no anual · ${brl(annualTotal(tier))} por ano` : "no mensal",
    // o Avançado sem número exato: "+5"
    templates: tier === "avancado" ? "+5 visuais de dashboard" : `${e.dashboardTemplates} visuais de dashboard`,
    templatesTip: "visuals" as const,
    quantities: planQuantities(tier),
  };
  if (tier === "base") {
    return {
      ...base,
      pitch: "Você conecta as contas e escolhe o template. Pronto em minutos.",
      features: [
        { text: "Todas as plataformas, com visão geral", tip: "platforms" },
        { text: "Criativos em lista", tip: "creativesList" },
        { text: "Link para o cliente e PDF", tip: "share" },
      ],
    };
  }
  if (tier === "pro") {
    return {
      ...base,
      pitch: "Tudo do Básico, com mais layouts, mais páginas e mais contas por cliente.",
      features: [
        { text: "Tudo do Básico", tip: "allOfBase" },
        { text: "Criativos em galeria, com previews", tip: "creativesGallery" },
      ],
    };
  }
  return {
    ...base,
    top: <AudioWave />,
    pitch: "Tudo do Padrão, com análise por voz e comparativo de criativos.",
    features: [
      { text: "Tudo do Padrão", tip: "allOfPro" },
      { text: "Análise por voz: pergunte e ouça a leitura dos números", tip: "voice" },
      { text: "Comparativo de criativos", tip: "creativesCompare" },
      { text: "MMM, análise preditiva, correlações e estatística avançada", tip: "mmm" },
    ],
  };
}

/** Abaixo dos cartões: as plataformas que já funcionam (todas em todos os planos) e o que vem. */
function AllPlans() {
  return (
    <Reveal className="mt-8">
      <div className="rounded-card border border-line bg-card p-5 sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
          <div className="max-w-[30rem]">
            <h3 className="title text-xl text-fg">Todas as plataformas, em todos os planos.</h3>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-fg-2">Nenhum plano tem restrição de plataforma. Estas já funcionam hoje:</p>
          </div>
          <ul aria-label="Plataformas disponíveis hoje" className="flex flex-wrap gap-x-5 gap-y-3">
            {AVAILABLE_PLATFORMS.map((id) => (
              <li key={id} className="flex items-center gap-2 text-[14.5px] font-semibold text-fg">
                <PlatformIcon id={id} size={30} />
                {AVAILABLE_PLATFORM_LABEL[id]}
              </li>
            ))}
          </ul>
        </div>
        <p className="dotted mt-5 flex gap-2.5 pt-4 text-[14px] leading-relaxed text-fg-2">
          <Wrench size={16} aria-hidden className="mt-0.5 shrink-0 text-accent" />
          <span>
            <span className="font-semibold text-fg">Em desenvolvimento:</span> {IN_DEVELOPMENT}. Cada uma entra em todos os planos assim que estiver 100%.
          </span>
        </p>
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[14px] text-fg">
          <span className="font-semibold">Também em todos os planos:</span>
          {COMMON.map((c, i) => (
            <span key={i} className="inline-flex items-center gap-1.5 text-fg-2">
              <Check size={15} aria-hidden className="text-accent" />
              {c}
            </span>
          ))}
        </p>
      </div>
    </Reveal>
  );
}

/** Itens sem dica (cartões de landing pages, fora do site enquanto SHOW_LANDING_PAGES estiver desligado). */
const lines = (...texts: string[]): Feature[] => texts.map((text) => ({ text }));

function lpCard(tier: PlanId): Card {
  const pages = LP_PLAN_PAGES[tier];
  const e = ENTITLEMENTS[tier];
  const base = {
    price: lpMonthly(tier),
    setup: lpSetup(tier),
    caption: `hospedagem e ajustes · ${pages} ${pages === 1 ? "página" : "páginas"}`,
    templates: `${e.landingTemplates} templates de landing page`,
  };
  if (tier === "base") {
    return { ...base, pitch: "Uma landing page feita pelo time, pronta para anúncio.", features: lines("1 landing page feita pelo time", "GTM e pixel configurados", "Formulário com os leads no painel", "Link lps.vyzualize.com.br") };
  }
  if (tier === "pro") {
    return { ...base, pitch: "Três páginas para testar ofertas e públicos.", features: lines("Tudo do Básico", "3 landing pages feitas pelo time", "Leads com a origem do clique (UTM)", membersLabel(tier, { capital: true })) };
  }
  return { ...base, pitch: "Cinco páginas para quem roda várias campanhas.", features: lines("Tudo do Padrão", "5 landing pages feitas pelo time", "Todos os templates", membersLabel(tier, { capital: true })) };
}

function PlanCard({ tier, product, period, card, featured, delay }: { tier: PlanId; product: Product; period: Period; card: Card; featured: boolean; delay: number }) {
  // checkout direto: o plano e o período (os projetos vêm com o plano)
  const href = `/assinar?${toQuery({ ...DEFAULT_STATE, produto: product, plano: tier, periodo: product === "lp" ? "mensal" : period })}`;

  function spotlight(e: PointerEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  }

  const id = `plano-${product}-${tier}`;
  return (
    <Reveal delay={delay} className={featured ? "flex-1" : "flex-1 lg:my-8"}>
      <article
        aria-labelledby={id}
        onPointerMove={spotlight}
        className={`group relative flex h-full flex-col overflow-hidden rounded-card border p-6 transition-colors duration-300 sm:p-7 ${
          featured ? "border-accent bg-accent text-on-accent lg:py-12" : "border-line bg-card text-fg hover:border-accent"
        }`}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            background: `radial-gradient(260px circle at var(--mx, 50%) var(--my, 0%), color-mix(in srgb, ${featured ? "var(--on-accent)" : "var(--accent)"} 14%, transparent), transparent 70%)`,
          }}
        />
        <div className="relative flex h-full flex-col">
          {card.top}
          <div className="flex items-center justify-between gap-3">
            <h3 id={id} className="title text-2xl">
              {PLAN_LABEL[tier]}
            </h3>
            {featured && <span className="rounded-chip bg-on-accent px-2.5 py-0.5 text-[12px] font-semibold text-accent">Recomendado</span>}
          </div>
          <p className={`mt-2 text-[15px] leading-relaxed ${featured ? "" : "text-fg-2"}`}>{card.pitch}</p>

          <div className="mt-6">
            <p className={`label-caps ${featured ? "" : "text-fg-2"}`}>{product === "dash" ? "a partir de" : "mensal"}</p>
            <p className="mt-1 flex items-baseline gap-1">
              <span className="text-[2.6rem] leading-none font-extrabold tracking-[-0.03em]">
                <Odometer value={brl(card.price)} />
              </span>
              <span className={`text-sm ${featured ? "" : "text-fg-2"}`}>/mês</span>
            </p>
            <p className={`mt-1.5 text-[13px] ${featured ? "" : "text-fg-2"}`}>{card.caption}</p>
            {card.setup ? (
              <p className={`mt-1 text-[13px] font-semibold ${featured ? "" : "text-fg"}`}>+ {brl(card.setup, { decimals: false })} na criação, uma vez</p>
            ) : null}
          </div>

          {card.quantities && (
            <ul aria-label={`O que cabe no ${PLAN_LABEL[tier]}`} className={`mt-5 space-y-2.5 rounded-control border px-3.5 py-3 text-[15px] font-semibold ${featured ? "border-current/25" : "border-line text-fg"}`}>
              {card.quantities.map((q) => {
                const Icon = QUANTITY_ICON[q.tip] ?? Check;
                return (
                  <li key={q.tip} className="flex gap-2.5">
                    <Icon size={18} aria-hidden className={`mt-0.5 shrink-0 ${featured ? "" : "text-accent"}`} />
                    <HelpTip tip={PLAN_TIPS[q.tip]}>{q.text}</HelpTip>
                  </li>
                );
              })}
            </ul>
          )}

          <p className={`${card.quantities ? "mt-3" : "mt-5"} flex items-start gap-2 rounded-control border px-3 py-2 text-[13.5px] font-semibold ${featured ? "border-current/25" : "border-line text-fg"}`}>
            <LayoutTemplate size={16} aria-hidden className={`mt-0.5 shrink-0 ${featured ? "" : "text-accent"}`} />
            {card.templatesTip ? <HelpTip tip={PLAN_TIPS[card.templatesTip]}>{card.templates}</HelpTip> : card.templates}
          </p>

          <ul className="mt-5 flex-1 space-y-2.5 text-[15px]">
            {card.features.map((f) => (
              <li key={f.text} className="flex gap-2.5">
                <Check size={18} aria-hidden className={`mt-0.5 shrink-0 ${featured ? "" : "text-accent"}`} />
                {f.tip ? <HelpTip tip={PLAN_TIPS[f.tip]}>{f.text}</HelpTip> : <span>{f.text}</span>}
              </li>
            ))}
          </ul>

          <Link
            href={href}
            data-track="plano_assinar"
            data-track-plano={tier}
            data-track-periodo={product === "lp" ? "mensal" : period}
            data-track-produto={product}
            className={`${featured ? "bg-on-accent text-accent hover:opacity-90" : "bg-accent text-on-accent hover:opacity-90"} mt-7 inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-control font-semibold transition-[opacity,transform] duration-200 active:scale-[0.98]`}
          >
            Assinar o {PLAN_LABEL[tier]}
            <ArrowRight size={17} aria-hidden />
          </Link>
        </div>
      </article>
    </Reveal>
  );
}

export function Planos() {
  const { state, update } = usePlan();
  // com as LPs fora do site, ?produto=lp na URL também cai nos dashboards
  const product: Product = SHOW_LANDING_PAGES ? state.produto : "dash";

  return (
    <section id="planos" aria-labelledby="planos-title" className="relative">
      <SectionWipe />
      <div className="mx-auto max-w-[1360px] px-4 pt-20 pb-24 sm:px-6 lg:px-10 lg:pt-28">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="label-caps text-fg-2">Planos</p>
            <CutReveal
              as="h2"
              id="planos-title"
              className="display mt-5 text-[clamp(2.4rem,6.4vw,5.6rem)] text-fg"
              lineClassName={(i) => (i === 1 ? "text-accent" : "")}
              lines={["Escolha o plano.", "Comece hoje."]}
            />
          </div>
          <div className="flex flex-col items-start gap-3 lg:items-end">
            {SHOW_LANDING_PAGES && (
              <Segmented
                label="Produto"
                value={product}
                onChange={(produto) => update({ produto })}
                options={[
                  { value: "dash", label: "Dashboards" },
                  { value: "lp", label: "Landing pages" },
                ]}
              />
            )}
            {product === "dash" ? (
              <Segmented
                size="sm"
                label="Período de cobrança"
                value={state.periodo}
                onChange={(periodo) => update({ periodo })}
                options={[
                  { value: "mensal", label: "Mensal" },
                  {
                    value: "anual",
                    label: "Anual",
                    badge: <span className="rounded-chip bg-accent-soft px-1.5 py-px text-[11px] font-semibold text-fg">até −{maxAnnualSavingPct()}%</span>,
                  },
                ]}
              />
            ) : (
              <p className="text-[13px] text-fg-2">Cobrança mensal · criação paga uma vez</p>
            )}
          </div>
        </div>

        {/* no celular, um plano por vez (deslizar), abrindo no recomendado */}
        <div key={product} className="mt-8 lg:mt-14">
          <SnapCarousel bp="plans" label="Planos" itemLabel="Plano" initial={TIERS.indexOf("pro")}>
            {TIERS.map((tier, i) => (
              <PlanCard
                key={tier}
                tier={tier}
                product={product}
                period={state.periodo}
                card={product === "dash" ? dashCard(tier, state.periodo) : lpCard(tier)}
                featured={tier === "pro"}
                delay={i * 110}
              />
            ))}
          </SnapCarousel>
        </div>

        {product === "dash" && <AllPlans />}

        <div className="mt-8 flex flex-col gap-3 text-sm text-fg-2 sm:flex-row sm:items-center sm:justify-between">
          <p>
            {product === "dash"
              ? "Valores em reais · operação grande, marca própria ou implementação sob medida: plano Personalizado, sob consulta."
              : "Valores em reais · mais páginas e domínio próprio você liga dentro do painel"}
          </p>
          <a href={waLink(MSG_SPECIALIST)} target="_blank" rel="noopener noreferrer" data-track="whatsapp_click" data-track-origem="planos" className={`${btn.ghost} -ml-3 w-fit sm:ml-0`}>
            Dúvida? Fale com um especialista →
          </a>
        </div>

      </div>
    </section>
  );
}
