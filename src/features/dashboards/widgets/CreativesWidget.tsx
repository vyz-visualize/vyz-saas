"use client";

// "Anúncios do período": a galeria de criativos dos dashboards de modelo (com as contas ligadas,
// é ela que aparece na aba Galeria de Criativos). Cada cartão traz a imagem grande do anúncio
// (vídeo: a capa, com o play), o nome, o post e os números. Todos os anúncios aparecem numa grade
// que segue o scroll da página (sem paginação), com o ordenador por métrica de performance.
// Clicar num cartão filtra o dashboard por ele.

import { useCallback } from "react";
import { CreativeSortControl, useCreativeSort } from "@/features/analytics/creatives/CreativeSortControl";
import { metricsOfDataset } from "@/features/analytics/creatives/creative-sort";
import { PostLink } from "@/features/analytics/creatives/PostLink";
import { filterAria, filterTone, useDashFilters } from "@/features/analytics/filter-context";
import { metric } from "@/features/metrics/definitions";
import type { Creative } from "@/features/metrics/source";
import { brl, brlCompact, decimal, int, pct } from "@/lib/format";
import { CreativeImage, isVideoFormat } from "./CreativeImage";
import type { WidgetContext } from "./Widgets";

const TONES = ["#8A9A5B", "#6E9BC6", "#D9A441", "#C8B9A0", "#A3A69C"];
/** Largura mínima do cartão, altura confortável (imagem grande) e a mínima. */
const CARD = { minCol: 230 };

export function CreativesWidget({ ctx }: { ctx: WidgetContext }) {
  const { ds, profile } = ctx;
  const resultLabel = metric("conversions", profile).label;
  const costLabel = profile === "video" ? "CPV" : metric("cpa", profile).label;
  const read = useCallback((c: Creative) => metricsOfDataset(c, resultLabel), [resultLabel]);
  const sort = useCreativeSort(ds.creatives, read, { hideSpend: !!ctx.hideSpend });
  if (!ds.creatives.length) return <p className="rounded-control border border-dashed border-line px-3 py-8 text-center text-[12.5px] text-fg-2">Nenhum anúncio veiculou no período.</p>;
  return (
    <div className="flex flex-col gap-3" data-galeria-criativos data-cresce-pagina>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-fg-2 tnum">
          {ds.creatives.length} {ds.creatives.length === 1 ? "anúncio" : "anúncios"}
        </p>
        <CreativeSortControl sort={sort} />
      </div>
      <ul className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${CARD.minCol}px, 100%), 1fr))` }}>
        {sort.sorted.map((c) => (
          <li key={c.id} className="min-w-0">
            <AdCard c={c} fill={false} hideSpend={!!ctx.hideSpend} resultLabel={resultLabel} costLabel={costLabel} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function AdCard({ c, fill, hideSpend, resultLabel, costLabel }: { c: Creative; fill: boolean; hideSpend: boolean; resultLabel: string; costLabel: string }) {
  const filters = useDashFilters();
  const tone = filterTone(filters, "ads", c.id);
  const ctr = c.clicks / Math.max(1, c.impressions);
  const cpa = c.conversions ? c.spend / c.conversions : NaN;
  return (
    // no encaixe, o cartão é um contêiner com altura: a segunda fileira de números sai quando a fileira é baixa
    <div className={fill ? "h-full [container-type:size]" : "h-full"}>
      <article
        data-filter-tone={tone ?? undefined}
        onClick={filters?.interactive ? (e) => !(e.target as Element).closest("button, a") && filters.toggle("ads", c.id, c.name, e) : undefined}
        className={`flex h-full flex-col overflow-hidden rounded-[14px] border bg-bg transition-[border-color,box-shadow] duration-150 hover:shadow-[0_10px_30px_-18px_rgb(0_0_0/0.55)] ${filters?.interactive ? "cursor-pointer" : ""} ${tone === "selected" ? "border-accent ring-1 ring-accent" : "border-line hover:border-fg-2/40"} ${tone === "dimmed" ? "opacity-45" : ""}`}
        aria-label={c.name}
      >
        {/* dados reais: a imagem do anúncio (vídeo: a capa); amostra ou sem imagem: a miniatura geométrica */}
        <div className={`relative ${fill ? "min-h-[84px] flex-1" : "aspect-square"}`} aria-hidden>
          <div className="absolute inset-0">
            <CreativeImage
              src={c.imageUrl}
              video={isVideoFormat(c.format)}
              className="size-full"
              fallback={
                <div className="absolute inset-0" style={{ background: TONES[c.tone % TONES.length] }}>
                  <span className="absolute inset-x-[18%] top-[22%] h-[18%] rounded-[3px] bg-black/15" />
                  <span className="absolute inset-x-[18%] top-[48%] h-[8%] rounded-[3px] bg-white/35" />
                </div>
              }
            />
          </div>
          <span className="absolute right-2 bottom-2 rounded-chip bg-black/50 px-1.5 py-px text-[10px] font-medium text-white backdrop-blur-sm">{c.format}</span>
        </div>
        <div className="flex shrink-0 flex-col p-3">
          <p className="truncate text-[13px] font-semibold text-fg" title={c.name}>
            {filters?.interactive ? (
              <button type="button" data-filter-item={c.id} aria-pressed={tone === "selected"} aria-label={filterAria("ads", c.name)} onClick={(e) => filters.toggle("ads", c.id, c.name, e)} className="max-w-full cursor-pointer truncate rounded-[3px] text-left outline-none focus-visible:ring-2 focus-visible:ring-accent">
                {c.name}
              </button>
            ) : (
              c.name
            )}
          </p>
          {c.postUrl && <PostLink url={c.postUrl} short className="mt-1 self-start" />}
          {/* duas colunas: o nome do resultado ("Vendas confirmadas", "Custo por venda") cabe inteiro */}
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] tnum">
            {!hideSpend && <Num label="Investimento" value={brlCompact(c.spend)} />}
            <Num label={resultLabel} value={int(c.conversions)} />
            {!hideSpend && <Num label={costLabel} value={Number.isFinite(cpa) ? brl(cpa, { decimals: cpa < 10_000 }) : "—"} />}
            <Num label="CTR" value={pct(ctr, 2)} />
            <Num extra label="Impressões" value={int(c.impressions)} />
            <Num extra label="Frequência" value={decimal(c.frequency)} warn={c.frequency > 3} />
          </dl>
        </div>
      </article>
    </div>
  );
}

/** `extra`: número de apoio, some quando o cartão fica baixo (janela pequena). */
function Num({ label, value, extra = false, warn = false }: { label: string; value: string; extra?: boolean; warn?: boolean }) {
  return (
    <div className={`min-w-0 ${extra ? "[@container(max-height:340px)]:hidden" : ""}`}>
      <dt className="truncate leading-tight text-fg-2" title={label}>
        {label}
      </dt>
      <dd className={`text-[13px] font-semibold ${warn ? "text-warning" : "text-fg"}`}>{value}</dd>
    </div>
  );
}
