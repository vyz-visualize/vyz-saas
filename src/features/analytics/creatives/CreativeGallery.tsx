"use client";

// Galeria de criativos (Padrão em diante): a imagem grande de cada anúncio, os números,
// ordenar por e o alerta de cansaço. No Avançado, cada card ganha "Comparar".
// Todos os criativos aparecem numa grade que segue o scroll da página (sem paginação),
// com o ordenador por métrica de performance (dropdown + inverter direção).

import { PostLink } from "./PostLink";
import { BarChart3, Check, Flame, GitCompareArrows, ImageOff } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { TrendSpark } from "@/components/charts/TrendSpark";
import { MetricHelpNote, useMetricHelp } from "@/components/ui/MetricHelp";
import { btn } from "@/components/ui/styles";
import { decimal, int, pct } from "@/lib/format";
import { filterAria, filterTone, useDashFilters } from "../filter-context";
import { hasFilters } from "../filters";
import { formatValue, money, moneyCompact } from "../format";
import type { CreativeVM, CreativesData } from "../types";
import { Chip, Roas, Thumb } from "../ui";
import { MAX_COMPARE, MIN_COMPARE } from "./limits";
import { RETENTION_HELP } from "./metrics";
import { CreativeDetail } from "./CreativeDetail";
import { resultTitle } from "./objectives";
import { CreativeSortControl, useCreativeSort } from "./CreativeSortControl";
import { metricsOfGallery } from "./creative-sort";
import { fatigueFromCreative } from "./intelligence";

type Props = {
  data: Pick<CreativesData, "gallery" | "hideSpend" | "currency" | "breakEvenRoas">;
  /** Link para o comparativo com os escolhidos. Sem isso, a galeria não oferece "Comparar". */
  compareHref?: (ads: readonly string[]) => string;
  /** Mantido por compatibilidade: a galeria sempre flui no scroll da página. */
  fit?: boolean;
};

/** Tamanhos do cartão na grade: largura mínima, altura confortável (imagem grande) e a mínima (cartão enxuto). */
const CARD = { minCol: 250 };

export function CreativeGallery({ data, compareHref }: Props) {
  const { gallery, hideSpend } = data;
  const dashFilters = useDashFilters();
  const filtered = !!dashFilters && hasFilters(dashFilters.filters);
  const sort = useCreativeSort(gallery, metricsOfGallery, { hideSpend });
  const list = sort.sorted;
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const assessments = new Map(gallery.map((c) => [c.id, fatigueFromCreative(c)]));
  const tired = gallery.filter((c) => assessments.get(c.id)?.status === "fatigued");
  const attention = gallery.filter((c) => assessments.get(c.id)?.status === "attention");
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_COMPARE ? [...p, id] : p));
  if (!gallery.length) return <EmptyGallery filtered={filtered} />;
  const compareReady = !!compareHref && picked.length >= MIN_COMPARE;
  return (
    <div className="space-y-3" data-cresce-pagina>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-fg-2">
          <strong className="font-semibold text-fg tnum">{gallery.length}</strong> {gallery.length === 1 ? "anúncio com entrega no período" : "anúncios com entrega no período"}
          {tired.length > 0 && (
            <>
              {" · "}
              <span className="font-semibold text-error-fg">
                {tired.length === 1 ? "1 em fadiga" : `${tired.length} em fadiga`}
              </span>
            </>
          )}
          {attention.length > 0 && (
            <>
              {" · "}
              <span className="font-semibold text-amber-600 dark:text-amber-400">
                {attention.length === 1 ? "1 em atenção" : `${attention.length} em atenção`}
              </span>
            </>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {compareReady && (
            <Link href={compareHref(picked)} className={`${btn.small} h-8 shrink-0 whitespace-nowrap`}>
              <GitCompareArrows size={14} aria-hidden /> Comparar {picked.length} selecionados
            </Link>
          )}
          <CreativeSortControl sort={sort} />
        </div>
      </div>
      <ul className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${CARD.minCol}px, 100%), 1fr))` }} data-galeria-grade>
        {list.map((c, i) => (
          <li key={c.id} className="min-w-0">
            <CreativeCard c={c} data={data} fill={false} rank={i + 1} onDetail={() => setOpen(c.id)} compare={compareHref ? { on: picked.includes(c.id), full: picked.length >= MAX_COMPARE, toggle: () => toggle(c.id) } : undefined} />
          </li>
        ))}
      </ul>
      <CreativeDetail c={gallery.find((c) => c.id === open) ?? null} data={data} onClose={() => setOpen(null)} />
      {compareReady && (
        <div className="sticky bottom-20 z-20 flex items-center justify-between gap-3 rounded-card border border-line bg-card px-3 py-2 md:bottom-4 print:hidden">
          <p className="min-w-0 truncate text-[13px] text-fg-2 tnum">{picked.length} anúncios marcados</p>
          <Link href={compareHref(picked)} className={`${btn.small} shrink-0 whitespace-nowrap`}>
            Comparar selecionados
          </Link>
        </div>
      )}
    </div>
  );
}

/** Sem anúncio no período (ou com os filtros): o porquê e o que fazer, em vez de uma área vazia. */
function EmptyGallery({ filtered }: { filtered: boolean }) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line px-4 py-10 text-center" data-galeria-vazia>
      <span className="inline-flex size-11 items-center justify-center rounded-full bg-accent-soft text-fg">
        <ImageOff size={20} aria-hidden />
      </span>
      <p className="text-[14.5px] font-semibold text-fg">{filtered ? "Nenhum anúncio com esses filtros." : "Nenhum anúncio veiculou no período."}</p>
      <p className="max-w-[46ch] text-[13px] text-fg-2">{filtered ? "Tire um dos filtros para ver os criativos de novo." : "Escolha um período maior. Os criativos aparecem aqui assim que um anúncio tiver entrega."}</p>
    </div>
  );
}

function CreativeCard({ c, data, compare, onDetail, fill, rank }: { c: CreativeVM; data: Props["data"]; compare?: { on: boolean; full: boolean; toggle: () => void }; /** Abre o detalhe só deste anúncio. */ onDetail?: () => void; /** Ocupa a altura da fileira: a imagem estica e o texto mantém o tamanho. */ fill: boolean; /** Posição na ordem escolhida. */ rank: number }) {
  const { currency, hideSpend, breakEvenRoas } = data;
  const filters = useDashFilters();
  const clickable = !!filters?.interactive;
  const tone = filterTone(filters, "ads", c.id);
  const fatigueInfo = fatigueFromCreative(c);
  const tiredText = fatigueInfo.status === "fatigued" ? fatigueInfo.reason : null;
  const fatigueBadgeClass = fatigueInfo.status === "fatigued" ? "bg-error text-white" : fatigueInfo.status === "attention" ? "bg-amber-500 text-black" : "bg-emerald-600/90 text-white";
  return (
    // no encaixe, o cartão é um contêiner com altura: o que é detalhe some quando a fileira é baixa (janela pequena)
    <div className={fill ? "h-full [container-type:size]" : "h-full"}>
      <article
        data-filter-tone={tone ?? undefined}
        onClick={
          clickable
            ? (e) => {
                if ((e.target as Element).closest("a, button")) return;
                filters.toggle("ads", c.id, c.name, e);
              }
            : undefined
        }
        className={`flex h-full flex-col overflow-hidden rounded-[16px] border bg-card transition-[border-color,box-shadow] duration-150 hover:shadow-[0_10px_30px_-18px_rgb(0_0_0/0.55)] ${clickable ? "cursor-pointer" : ""} ${tone === "selected" ? "border-accent ring-2 ring-accent" : fatigueInfo.status === "fatigued" ? "border-error/40" : "border-line hover:border-fg-2/40"} ${tone === "dimmed" ? "opacity-45" : ""}`}
        aria-label={c.name}
      >
        {/* a imagem do criativo (vídeo: a capa): o maior elemento do cartão */}
        <div className={`relative ${fill ? "min-h-[84px] flex-1" : "aspect-square"}`}>
          <div className="absolute inset-0">
            <Thumb seed={c.id} url={c.thumbnailUrl} label={c.headline ?? c.name} badge={c.format} className="size-full" />
          </div>
          <span className="absolute top-2 right-2 rounded-chip bg-black/55 px-1.5 py-px text-[11px] font-semibold text-white tnum backdrop-blur-sm" title="Posição na ordem escolhida" aria-hidden>
            {rank}º
          </span>
          <span title={fatigueInfo.reason} className={`absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-chip px-1.5 py-px text-[10.5px] font-semibold ${fatigueBadgeClass}`}>
            {fatigueInfo.status === "fatigued" && <Flame size={11} aria-hidden />} {fatigueInfo.label}
          </span>
        </div>
        <div className="flex shrink-0 flex-col p-3">
          <div className="flex items-start justify-between gap-2">
            <h4 className={`${fill ? "truncate" : "line-clamp-2"} min-w-0 text-[13.5px] leading-snug font-semibold text-fg`} title={c.name}>
              {clickable ? (
                <button type="button" data-filter-item={c.id} aria-pressed={tone === "selected"} aria-label={filterAria("ads", c.name)} onClick={(e) => filters.toggle("ads", c.id, c.name, e)} className="max-w-full cursor-pointer truncate rounded-[4px] text-left outline-none focus-visible:ring-2 focus-visible:ring-accent">
                  {c.name}
                </button>
              ) : (
                c.name
              )}
            </h4>
            {c.status !== "active" && <Chip>{c.status === "paused" ? "Pausado" : c.status}</Chip>}
          </div>
          <p className="mt-0.5 flex min-w-0 items-center gap-2 text-[11.5px] text-fg-2">
            <span className="min-w-0 truncate">{c.campaignName}</span>
            <PostLink url={c.postUrl} short className="ml-auto" />
          </p>
          <dl className="mt-2.5 grid grid-cols-3 gap-x-2 gap-y-2 text-[11px] tnum">
            {!hideSpend && <Metric label="Investimento" value={moneyCompact(c.spend, currency)} />}
            {!hideSpend && (c.hasRevenue ? <Metric label="ROAS" value={<Roas value={c.roas} breakEven={breakEvenRoas} />} /> : <Metric label="Custo por resultado" value={money(c.costPerResult, currency)} />)}
            <Metric label={resultTitle(c.result.label)} value={c.result.value == null ? "—" : int(c.result.value)} />
            {/* a segunda fileira de números e a curva saem quando o cartão fica baixo (elas estão no detalhe) */}
            <Metric extra label="CTR do link" value={formatValue(c.linkCtr, "pct")} />
            <Metric extra label="Freq. média" value={c.frequency == null ? "—" : decimal(c.frequency, 2)} />
            <Metric extra label="Retenção 3 s" help={RETENTION_HELP} value={c.hookRate == null ? "—" : pct(c.hookRate, 0)} />
            <Metric extra label="Hold Rate" help="ThruPlays ÷ visualizações de 3 s." value={c.holdRate == null ? "—" : pct(c.holdRate, 0)} />
          </dl>
          <div className="mt-2.5 [@container(max-height:400px)]:hidden">
            <p className="mb-1 text-[10.5px] text-fg-2">CTR do link por dia</p>
            <TrendSpark values={c.ctrSpark} maturing={0} tone={c.fatigue ? "bad" : "good"} className="h-7" />
          </div>
          {!fill && tiredText && <p className="mt-2 rounded-control bg-error-soft px-2 py-1.5 text-[11.5px] leading-snug text-error-fg">{tiredText}</p>}
          <div className="mt-2.5 flex gap-2">
            {onDetail && (
              <button
                type="button"
                onClick={onDetail}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full bg-fg text-[12.5px] font-semibold whitespace-nowrap text-bg outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <BarChart3 size={14} aria-hidden /> Ver detalhes
              </button>
            )}
            {compare && (
              <button
                type="button"
                aria-pressed={compare.on}
                disabled={!compare.on && compare.full}
                onClick={compare.toggle}
                className={`inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full border text-[12.5px] font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40 ${compare.on ? "border-accent bg-accent-soft text-fg" : "border-line text-fg-2 hover:border-accent hover:text-fg"}`}
              >
                {compare.on ? <Check size={14} aria-hidden /> : <GitCompareArrows size={14} aria-hidden />}
                Comparar
              </button>
            )}
          </div>
        </div>
      </article>
    </div>
  );
}

/** `extra`: número de apoio, some quando o cartão fica baixo (janela pequena). */
function Metric({ label, value, help, extra = false }: { label: string; value: ReactNode; help?: string; extra?: boolean }) {
  const cls = extra ? "[@container(max-height:330px)]:hidden" : "";
  return help ? <HelpMetric label={label} value={value} help={help} className={cls} /> : <PlainMetric label={label} value={value} className={cls} />;
}

function HelpMetric({ label, value, help, className }: { label: string; value: ReactNode; help: string; className: string }) {
  const { open, button } = useMetricHelp(label);
  return (
    <div className={`flex min-w-0 flex-col ${className}`}>
      <dt className="leading-tight text-fg-2">{label}</dt>
      {/* o ⓘ ao lado do valor: no rótulo ele quebrava a linha nos cartões estreitos */}
      <dd className="flex items-center text-[13px] font-semibold text-fg">
        {value}
        {button}
      </dd>
      {open && <MetricHelpNote text={help} />}
    </div>
  );
}

function PlainMetric({ label, value, className }: { label: string; value: ReactNode; className: string }) {
  return (
    <div className={`flex min-w-0 flex-col justify-between ${className}`}>
      <dt className="leading-tight text-fg-2">{label}</dt>
      <dd className="text-[13px] font-semibold text-fg">{value}</dd>
    </div>
  );
}
