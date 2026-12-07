"use client";

// Página de Criativos: as abas de dentro (Galeria | Comparativo | Conteúdo) e o que cada plano
// vê em cada uma.
//   - Galeria: no Básico, a lista e a amostra da galeria; do Padrão em diante, a galeria.
//   - Comparativo: aberto no Avançado; nos outros planos a aba aparece travada, com a amostra
//     e o caminho para liberar (só no painel: no link compartilhado ela nem aparece).
//   - Conteúdo: os posts do orgânico, quando o dashboard tem Instagram ou Página (quem monta a
//     página passa o miolo em `content`).
// Galeria e comparativo são arquivos à parte: quem não tem o recurso não baixa o código, e o
// servidor já não mandou os dados (access.ts).

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { FitFrame } from "@/features/dashboards/layout/FitFrame";
import { GRID_MIN_WIDTH } from "@/features/dashboards/layout/model";
import { useDashFilters } from "../filter-context";
import { hasFilters } from "../filters";
import { OrganicContent } from "../organic/OrganicPages";
import type { CreativesData, CreativesTab, LiveDashboardData, MetaView } from "../types";
import type { PageProps } from "../shared";
import { CreativeList } from "./CreativeList";
import { CreativesTabs } from "./CreativesTabs";
import { LockedCompare, LockedGallery } from "./LockedSamples";
import { creativesHref } from "./query";
import { creativeTabs, pickTab } from "./tabs";

/** Enquanto a galeria (ou o comparativo) carrega: a mesma grade, com os cartões em cinza. */
function Loading() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Carregando os criativos">
      <div className="h-8 w-64 max-w-full animate-pulse rounded-chip bg-card" />
      <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(250px,100%),1fr))]">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="overflow-hidden rounded-[16px] border border-line bg-card">
            <div className="aspect-[4/3] animate-pulse bg-surface-2" />
            <div className="space-y-2 p-3">
              <div className="h-3.5 w-3/4 animate-pulse rounded bg-surface-2" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-surface-2" />
              <div className="h-8 animate-pulse rounded-full bg-surface-2" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
const CreativeGallery = dynamic(() => import("./CreativeGallery").then((m) => m.CreativeGallery), { loading: Loading });
const CompareView = dynamic(() => import("./CompareView").then((m) => m.CompareView), { loading: Loading });

/** Do servidor: já cortado pelo plano. Prévias (galeria de templates, LP): a galeria, sem oferta. */
export function creativesFromData(data: LiveDashboardData): CreativesData {
  if (data.creatives) return data.creatives;
  const view = data.view as MetaView;
  return { level: "gallery", tab: "galeria", list: view.creativeList ?? [], gallery: view.creatives ?? [], compare: [], initialAds: [], hideSpend: data.hideSpend, currency: data.currency, breakEvenRoas: view.breakEvenRoas, upsellTier: null };
}

/** No Avançado, a galeria leva os marcados para o Comparativo (o link mantém o resto do endereço). */
function GalleryToCompare({ data, fit }: { data: CreativesData; fit: boolean }) {
  const search = useSearchParams()?.toString() ?? "";
  return <CreativeGallery data={data} fit={fit} compareHref={(ads) => creativesHref(search, "comparativo", ads)} />;
}

/** A aba Galeria: a lista (Básico) ou a galeria. Na tela do dashboard não rola: a galeria vira telas. */
export function GalleryBody({ data, fit = false }: { data: CreativesData; fit?: boolean }) {
  return (
    <FitFrame fit={fit} minWidth={GRID_MIN_WIDTH}>
      {(on) =>
        data.level === "list" ? (
          // a lista é uma tabela: na tela que não rola, ela rola dentro da própria área
          <div className={on ? "h-full min-h-0 space-y-4 overflow-y-auto" : "space-y-4"}>
            <CreativeList rows={data.list} currency={data.currency} hideSpend={data.hideSpend} />
            {data.upsellTier && <LockedGallery tier={data.upsellTier} />}
          </div>
        ) : data.level === "compare" ? (
          <GalleryToCompare data={data} fit={on} />
        ) : (
          <CreativeGallery data={data} fit={on} />
        )
      }
    </FitFrame>
  );
}

/** A aba Comparativo: os anúncios lado a lado (Avançado) ou, nos outros planos, a amostra travada. */
export function CompareBody({ data, fit = false }: { data: CreativesData; fit?: boolean }) {
  const filters = useDashFilters();
  if (data.level !== "compare") return data.upsellTier ? <LockedCompare tier={data.upsellTier} /> : null;
  return (
    <FitFrame fit={fit} minWidth={GRID_MIN_WIDTH}>
      {(on) => (
        // o comparativo tem mais blocos do que cabe numa tela: rola dentro da área, não a página
        <div className={on ? "h-full min-h-0 space-y-3 overflow-y-auto" : "space-y-3"} data-comparativo>
          {filters && hasFilters(filters.filters) && <p className="text-[12.5px] text-fg-2">O comparativo não usa os filtros do dashboard: só o período vale.</p>}
          <CompareView data={data} />
        </div>
      )}
    </FitFrame>
  );
}

type Props = {
  data: CreativesData;
  /** A fileira de cards da página: aparece na Galeria, acima dos criativos. */
  kpis?: ReactNode;
  /** O miolo da aba Conteúdo (os posts do orgânico). Sem isso, a aba não existe. */
  content?: ReactNode;
  /** Na tela do dashboard: encaixa na altura, sem rolar a página. */
  fit?: boolean;
};

export function CreativesPage({ data, kpis, content, fit = false }: Props) {
  const tabs = creativeTabs({ level: data.level, upsell: !!data.upsellTier, content: !!content });
  const active = pickTab(tabs, data.tab);
  return (
    <div className="@container space-y-3" data-criativos-aba={active}>
      <CreativesTabs tabs={tabs} active={active} ads={data.initialAds} />
      {/* janela baixa (notebook), na tela que não rola: a fileira de cards sai e ficam os criativos, que trazem os números de cada um */}
      {active === "galeria" && kpis && <div className={fit ? "[@media(max-height:720px)]:hidden" : undefined}>{kpis}</div>}
      <div data-dim-self>{active === "conteudo" ? content : active === "comparativo" ? <CompareBody data={data} fit={fit} /> : <GalleryBody data={data} fit={fit} />}</div>
    </div>
  );
}

/**
 * A página no dashboard Meta com dados reais. `withContent`: o dashboard tem a página Conteúdo,
 * que mora aqui. `tab`: a aba que o endereço pede quando não é a do servidor (o link antigo
 * ?pagina=conteudo, que hoje abre Criativos na aba Conteúdo).
 */
export function MetaCreatives({ data, withContent = false, tab }: PageProps & { withContent?: boolean; tab?: CreativesTab }) {
  const creatives = creativesFromData(data);
  return <CreativesPage data={tab && tab !== creatives.tab ? { ...creatives, tab } : creatives} content={withContent && data.organic ? <OrganicContent data={data} /> : undefined} />;
}
