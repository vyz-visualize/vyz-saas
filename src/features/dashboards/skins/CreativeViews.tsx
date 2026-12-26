"use client";

// A aba Criativos de cada visual: as abas de dentro (Galeria | Comparativo | Conteúdo) e a Galeria
// do jeito dele (os mesmos criativos e as mesmas contas; muda a apresentação). Todos os cards mostram as métricas escolhidas no botão "Métricas" e abrem o
// detalhe com todas as métricas e o post original.
// Todos os criativos aparecem no scroll da página (sem paginação), em todos os visuais, com o
// ordenador por métrica de performance (dropdown + inverter direção).
//   - Pulso (ação): a fila de decisão, escalar / manter / pausar, com o motivo;
//   - Noturno (tendência): a curva de vida de cada criativo, do 1º dia com entrega até hoje, e o cansaço;
//   - Areia (lead): o caminho de cada criativo, do clique ao resultado;
//   - Fachada (empreendimento): os criativos por campanha (empreendimento ou oferta), quando há mais de uma;
//   - Lavanda (relatório): o capítulo, com o texto e o destaque.

import { ArrowRight, Flame, Pause, Rocket, Scale } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { CardMetricsButton, CreativeCard } from "@/features/analytics/creatives/CardMetrics";
import type { CardCreative } from "@/features/analytics/creatives/card-metrics";
import { CreativeSortControl, useCreativeSort } from "@/features/analytics/creatives/CreativeSortControl";
import { metricsOfCard } from "@/features/analytics/creatives/creative-sort";
import { decimal, int, pct } from "@/lib/format";
import { MiniSpark } from "./extras";

export type CreativeViewKind = "pulso" | "noturno" | "areia" | "fachada" | "lavanda";

const sum = (xs: readonly (number | null)[]) => xs.reduce<number>((a, v) => a + (v ?? 0), 0);
const grid = "grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]";

/** Na janela baixa, o texto de apoio sai para a imagem dos criativos não encolher demais. */
const SHORT = "[@media(max-height:800px)]:hidden";
/** Na janela mais baixa ainda (notebook), sai também a fileira de cards da aba: ficam os criativos, que já trazem os números de cada um. */
const SHORTER = "[@media(max-height:720px)]:hidden";
/** A partir de duas colunas de card a Galeria encaixa; mais estreito que isso (celular), a página rola. */

/** Cabeçalho da aba: o título, o que ela responde e o botão "Métricas". */
function Head({ title, text, paged }: { title: string; text: string; paged: boolean }) {
  return (
    <header className={`flex flex-wrap items-end justify-between gap-3 ${paged ? "mb-3 shrink-0" : "mb-4"}`}>
      <div className="min-w-0">
        <h3 className="text-[16px] font-bold tracking-tight text-fg">{title}</h3>
        <p className={`mt-0.5 max-w-[70ch] text-[12.5px] text-fg-2 ${paged ? `line-clamp-2 ${SHORT}` : ""}`}>{text}</p>
      </div>
      <CardMetricsButton />
    </header>
  );
}

/** Os cards da Galeria do visual: todos numa grade responsiva que segue o scroll da página. */
function Cards<T>({ items, keyOf, render, attr }: { paged?: boolean; items: readonly T[]; keyOf: (item: T) => string; render: (item: T, fill: boolean, index: number) => ReactNode; /** Marca da grade (data-…), para os testes e a bancada. */ attr?: string }) {
  const mark = attr ? { [attr]: "" } : {};
  return (
    <div className={grid} {...mark}>
      {items.map((item, i) => (
        <Fragment key={keyOf(item)}>{render(item, false, i)}</Fragment>
      ))}
    </div>
  );
}

// ---- Pulso: fila de decisão ----------------------------------------------------------------------

export type Decision = { c: CardCreative; action: "escalar" | "manter" | "pausar"; reason: string };

/** Escalar, manter ou pausar, pelo custo contra a média dos criativos, a frequência e o cansaço do CTR. */
export function decide(list: readonly CardCreative[]): Decision[] {
  const results = sum(list.map((c) => c.result.value));
  const spend = sum(list.map((c) => c.spend));
  const avg = results > 0 ? spend / results : null;
  return list.map((c): Decision => {
    const r = c.result.value ?? 0;
    const cost = r > 0 && c.spend != null ? c.spend / r : null;
    const freq = c.frequency ?? 0;
    if (avg && (c.spend ?? 0) >= 2 * avg && r === 0) return { c, action: "pausar", reason: "gastou o custo de 2 resultados médios sem nenhum resultado" };
    if (avg && cost && cost > 1.5 * avg && freq >= 3) return { c, action: "pausar", reason: `custo ${pct(cost / avg - 1, 0)} acima da média e frequência ${decimal(freq, 1)}` };
    if (c.fatigue && c.fatigue.ctrChange <= -0.2) return { c, action: "pausar", reason: `cansando: CTR ${pct(Math.abs(c.fatigue.ctrChange), 0)} menor na 2ª metade do período` };
    if (avg && cost && r >= 3 && cost <= 0.8 * avg && freq < 2.5) return { c, action: "escalar", reason: `custo ${pct(1 - cost / avg, 0)} abaixo da média, frequência ${decimal(freq, 1)}` };
    if (!r && avg && (c.spend ?? 0) < 0.5 * avg) return { c, action: "manter", reason: "pouco investimento ainda para decidir" };
    return { c, action: "manter", reason: cost && avg ? `custo perto da média (${pct(cost / avg - 1, 0)})` : "sem resultado no período, ainda abaixo do custo médio" };
  });
}

const DECISION = {
  escalar: { title: "Escalar", icon: Rocket, text: "Mais barato que a média e sem repetir demais: dá para pôr mais verba." },
  manter: { title: "Manter", icon: Scale, text: "Na média, ou com pouco dado ainda." },
  pausar: { title: "Pausar ou trocar", icon: Pause, text: "Caro, repetido demais ou cansando." },
} as const;

const ORDER = ["escalar", "manter", "pausar"] as const;
const TONE = { escalar: "bg-accent text-on-accent", manter: "bg-surface-2 text-fg", pausar: "bg-error-fg/15 text-error-fg" } as const;

function PulsoQueue({ list, paged, flat = false }: { list: CardCreative[]; paged: boolean; /** Ordenado por métrica: uma grade só, na ordem escolhida. */ flat?: boolean }) {
  const decided = decide(list);
  const head = <Head paged={paged} title="Fila de decisão" text="Cada criativo com a decisão e o motivo, pelo custo contra a média dos criativos, a frequência e a queda do CTR. Confira os últimos 3 dias antes de pausar (ainda em maturação)." />;
  if (flat) {
    return (
      <>
        {head}
        <div className={grid} data-fila-decisao>
          {decided.map((d) => (
            <CreativeCard
              key={d.c.id}
              c={d.c}
              aside={
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${TONE[d.action]}`} data-decisao={d.action}>
                  {DECISION[d.action].title}
                </span>
              }
              footer={
                <p className="line-clamp-2 text-[11.5px] leading-snug text-fg-2" data-motivo>
                  {d.reason}
                </p>
              }
            />
          ))}
        </div>
      </>
    );
  }
  // em telas: a mesma fila numa grade só, na ordem escalar, manter, pausar, com a decisão no selo de cada card
  if (paged) {
    const queue = ORDER.flatMap((a) => decided.filter((d) => d.action === a));
    return (
      <>
        {head}
        <ul className={`mb-3 flex shrink-0 flex-wrap gap-2 text-[12px] ${SHORTER}`} data-fila-resumo>
          {ORDER.map((a) => {
            const D = DECISION[a];
            return (
              <li key={a} className="flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1" title={D.text}>
                <D.icon size={13} aria-hidden className={a === "pausar" ? "text-error-fg" : a === "escalar" ? "text-accent" : "text-fg-2"} />
                <span className="font-semibold text-fg">{D.title}</span>
                <span className="tnum text-fg-2">{decided.filter((d) => d.action === a).length}</span>
              </li>
            );
          })}
        </ul>
        <Cards
          paged
          attr="data-fila-decisao"
          items={queue}
          keyOf={(d) => d.c.id}
          render={(d, fill) => (
            <CreativeCard
              c={d.c}
              fill={fill}
              aside={
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${TONE[d.action]}`} data-decisao={d.action}>
                  {DECISION[d.action].title}
                </span>
              }
              footer={
                <p className="line-clamp-2 text-[11.5px] leading-snug text-fg-2" data-motivo>
                  {d.reason}
                </p>
              }
            />
          )}
        />
      </>
    );
  }
  return (
    <>
      {head}
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]" data-fila-decisao>
        {ORDER.map((a) => {
          const items = decided.filter((d) => d.action === a);
          const D = DECISION[a];
          return (
            <section key={a} className="min-w-0" data-decisao={a}>
              <h4 className="mb-1 flex items-center gap-2 text-[13.5px] font-bold text-fg">
                <D.icon size={15} aria-hidden className={a === "pausar" ? "text-error-fg" : a === "escalar" ? "text-accent" : "text-fg-2"} /> {D.title}
                <span className="ml-auto rounded-full bg-surface-2 px-2 text-[11px] tnum text-fg-2">{items.length}</span>
              </h4>
              <p className="mb-3 text-[11.5px] text-fg-2">{D.text}</p>
              <div className="grid gap-3">
                {items.length === 0 ? <p className="text-[12px] text-fg-2">Nenhum.</p> : items.map((d) => <CreativeCard key={d.c.id} c={d.c} footer={<p className="text-[11.5px] leading-snug text-fg-2" data-motivo>{d.reason}</p>} />)}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

// ---- Noturno: curva de vida ----------------------------------------------------------------------

/** O CTR por dia desde o 1º dia com entrega (os dias antes dele saem). */
export function lifeCurve(spark: readonly (number | null)[] | undefined): number[] {
  if (!spark?.length) return [];
  const first = spark.findIndex((v) => v != null && v > 0);
  return first < 0 ? [] : spark.slice(first).map((v) => v ?? 0);
}

function NoturnoLife({ list, paged }: { list: CardCreative[]; paged: boolean }) {
  const withCurve = list.map((c) => ({ c, curve: lifeCurve(c.ctrSpark) }));
  const any = withCurve.some((x) => x.curve.length >= 3);
  return (
    <>
      <Head paged={paged} title="Curva de vida dos criativos" text="O CTR do link de cada criativo dia a dia, do 1º dia com entrega até hoje (cada curva na escala dela, para mostrar a forma). Cansaço: frequência subindo e CTR caindo entre as metades do período." />
      {!any && <p className={`mb-3 text-[12px] text-fg-2 ${paged ? `shrink-0 ${SHORT}` : ""}`}>A curva de cada criativo aparece com o dia a dia dos anúncios (contas ligadas).</p>}
      <Cards
        paged={paged}
        attr="data-curva-vida"
        items={withCurve}
        keyOf={(x) => x.c.id}
        render={({ c, curve }, fill) => (
          <CreativeCard
            c={c}
            fill={fill}
            footer={
              curve.length >= 3 ? (
                <div>
                  <MiniSpark values={curve} color={c.fatigue ? "var(--error-fg)" : "var(--accent)"} className="h-12 w-full" label={`CTR do link por dia de ${c.name}`} />
                  <p className="mt-1 flex justify-between text-[10.5px] text-fg-2 tnum">
                    <span>dia 1 · {pct(curve[0] ?? 0, 2)}</span>
                    {c.fatigue ? (
                      <span className="flex items-center gap-1 font-semibold text-error-fg">
                        <Flame size={11} aria-hidden /> cansando
                      </span>
                    ) : null}
                    <span>
                      dia {curve.length} · {pct(curve.at(-1) ?? 0, 2)}
                    </span>
                  </p>
                </div>
              ) : null
            }
          />
        )}
      />
    </>
  );
}

// ---- Areia: do clique ao resultado ----------------------------------------------------------------

function AreiaPath({ list, paged, flat = false }: { list: CardCreative[]; paged: boolean; flat?: boolean }) {
  const word = list.find((c) => c.result.label)?.result.label ?? "resultados";
  const rows = flat ? [...list] : [...list].sort((a, b) => (b.result.value ?? 0) - (a.result.value ?? 0));
  const best = rows.filter((c) => (c.linkClicks ?? 0) >= 20 && c.result.value).sort((a, b) => (b.result.value ?? 0) / (b.linkClicks ?? 1) - (a.result.value ?? 0) / (a.linkClicks ?? 1))[0];
  return (
    <>
      <Head
        paged={paged}
        title={`Qual criativo traz ${word}`}
        text={`O caminho de cada criativo: impressões, cliques no link e ${word}, com a passagem entre eles. A venda por criativo precisa do CRM com a origem de cada lead; aqui, até o ${word.replace(/s$/, "")}.`}
      />
      {best && (
        <p className={`mb-3 text-[12.5px] text-fg ${paged ? "shrink-0 truncate" : ""}`} data-melhor-caminho>
          Quem mais converte o clique: <strong>{best.name}</strong>, {pct((best.result.value ?? 0) / (best.linkClicks ?? 1), 1)} dos cliques viram {word}.
        </p>
      )}
      <Cards
        paged={paged}
        attr="data-caminho"
        items={rows}
        keyOf={(c) => c.id}
        render={(c, fill) => (
          <CreativeCard
            c={c}
            fill={fill}
            footer={
              <p className="flex flex-wrap items-center gap-1 text-[11px] text-fg-2 tnum" aria-label="Caminho do criativo">
                <span>{c.impressions != null ? int(c.impressions) : "—"} imp.</span>
                <ArrowRight size={11} aria-hidden />
                <span>{c.linkClicks != null ? int(c.linkClicks) : "—"} cliques</span>
                {c.impressions && c.linkClicks != null ? <span className="text-fg">({pct(c.linkClicks / c.impressions, 2)})</span> : null}
                <ArrowRight size={11} aria-hidden />
                <span>
                  {c.result.value != null ? int(c.result.value) : "—"} {word}
                </span>
                {c.linkClicks && c.result.value != null ? <span className="font-semibold text-fg">({pct(c.result.value / c.linkClicks, 1)})</span> : null}
              </p>
            }
          />
        )}
      />
    </>
  );
}

// ---- Fachada: por empreendimento ou oferta --------------------------------------------------------

function FachadaOffers({ list, paged, flat = false }: { list: CardCreative[]; paged: boolean; flat?: boolean }) {
  const groups = new Map<string, CardCreative[]>();
  for (const c of list) groups.set(c.campaignName || "Sem campanha", [...(groups.get(c.campaignName || "Sem campanha") ?? []), c]);
  const byGroup = groups.size > 1 && !flat;
  const sorted = [...groups.entries()].sort((a, b) => sum(b[1].map((c) => c.result.value)) - sum(a[1].map((c) => c.result.value)));
  // em telas: os grupos na mesma ordem, um depois do outro (cada card já traz o nome da campanha dele)
  if (paged)
    return (
      <>
        <Head paged title={byGroup ? "Criativos por empreendimento ou oferta" : "Criativos"} text={byGroup ? "Na ordem da campanha (o empreendimento ou a oferta de cada uma) que mais trouxe resultado." : "Os criativos do período."} />
        <Cards paged attr="data-por-oferta" items={sorted.flatMap(([, items]) => items)} keyOf={(c) => c.id} render={(c, fill) => <CreativeCard c={c} fill={fill} />} />
      </>
    );
  return (
    <>
      <Head paged={false} title={byGroup ? "Criativos por empreendimento ou oferta" : "Criativos"} text={byGroup ? "Agrupados pela campanha (o empreendimento ou a oferta de cada uma), com o resultado de cada grupo." : "Os criativos do período."} />
      {byGroup ? (
        <div className="space-y-6" data-por-oferta>
          {sorted.map(([name, items]) => (
              <section key={name}>
                <h4 className="mb-2 flex flex-wrap items-baseline gap-x-3 border-b border-line pb-1.5 text-[14px] font-medium tracking-tight text-fg">
                  {name}
                  <span className="text-[11.5px] text-fg-2 tnum">
                    {items.length} {items.length === 1 ? "criativo" : "criativos"} · {int(sum(items.map((c) => c.result.value)))} {items[0]?.result.label}
                  </span>
                </h4>
                <div className={grid}>
                  {items.map((c) => (
                    <CreativeCard key={c.id} c={c} />
                  ))}
                </div>
              </section>
            ))}
        </div>
      ) : (
        <div className={grid}>
          {list.map((c) => (
            <CreativeCard key={c.id} c={c} />
          ))}
        </div>
      )}
    </>
  );
}

// ---- Lavanda: o capítulo --------------------------------------------------------------------------

function LavandaChapter({ list, paged, flat = false }: { list: CardCreative[]; paged: boolean; flat?: boolean }) {
  const byResult = [...list].sort((a, b) => (b.result.value ?? 0) - (a.result.value ?? 0));
  const best = byResult[0];
  // sem ordenação escolhida, a ordem do capítulo (resultado); com ela, a ordem escolhida
  const ranked = flat ? [...list] : byResult;
  const total = sum(list.map((c) => c.result.value));
  const word = best?.result.label ?? "resultados";
  return (
    <>
      <header className={paged ? "mb-3 shrink-0" : "mb-4"}>
        <p className={`text-[11px] font-semibold tracking-[0.14em] text-accent uppercase ${paged ? SHORTER : ""}`}>Anexo · Criativos</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
          <h3 className="text-[20px] font-bold tracking-tight text-fg">O que os criativos trouxeram</h3>
          <CardMetricsButton />
        </div>
        <p className={`mt-1 max-w-[75ch] text-[13px] text-fg-2 ${paged ? `line-clamp-2 ${SHORT}` : ""}`} data-texto-capitulo>
          {list.length} {list.length === 1 ? "criativo rodou" : "criativos rodaram"} no período e {total === 1 ? "trouxe" : "trouxeram"} {int(total)} {word}.
          {best && total > 0 ? ` O que mais trouxe foi “${best.name}”, com ${int(best.result.value ?? 0)} (${pct((best.result.value ?? 0) / total, 0)} do total).` : ""}
        </p>
      </header>
      {/* em telas: o destaque é o primeiro card, com o selo; os outros seguem na ordem do resultado */}
      {best && paged && (
        <Cards
          paged
          attr="data-destaque-criativo"
          items={ranked}
          keyOf={(c) => c.id}
          render={(c, fill, i) => <CreativeCard c={c} fill={fill} aside={i === 0 ? <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-on-accent">Destaque</span> : undefined} />}
        />
      )}
      {best && !paged && flat && (
        <div className={grid} data-destaque-criativo>
          {ranked.map((c) => (
            <CreativeCard key={c.id} c={c} aside={c.id === best.id ? <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-on-accent">Destaque</span> : undefined} />
          ))}
        </div>
      )}
      {best && !paged && !flat && (
        <div className="mb-4 grid items-start gap-3 @[900px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          {/* o destaque tem a altura do conteúdo (não a da grade ao lado) e acompanha a rolagem */}
          <div className="@[900px]:sticky @[900px]:top-4" data-destaque-criativo>
            <CreativeCard c={best} aside={<span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-on-accent">Destaque</span>} />
          </div>
          <div className={grid}>
            {ranked.slice(1).map((c) => (
              <CreativeCard key={c.id} c={c} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/**
 * A aba Criativos do visual: as abas de dentro (Galeria | Comparativo | Conteúdo) e, na Galeria,
 * o jeito de cada visual mostrar os criativos, com a imagem de cada um. O Comparativo e o
 * Conteúdo são os mesmos de todo dashboard (chegam prontos em `other`), na paleta do visual.
 * Todos os criativos seguem no scroll da página, sem paginação. O ordenador começa em
 * "Ordem do modelo" (a apresentação própria do visual) e, ao escolher uma métrica, mostra
 * os criativos numa grade só, na ordem escolhida.
 */
export function SkinCreatives({ kind, list, kpis, nav, other }: { kind: CreativeViewKind; list: CardCreative[]; /** A fileira de cards da aba (a padrão, editável). */ kpis?: ReactNode; nav?: ReactNode; other?: ReactNode; fit?: boolean }): ReactNode {
  const sort = useCreativeSort(list, metricsOfCard, { modelOrder: true, hideSpend: list.length > 0 && list.every((c) => c.spend == null) });
  if (other)
    return (
      <div data-criativos-visual={kind}>
        {nav && <div className="mb-4">{nav}</div>}
        {other}
      </div>
    );
  const paged = false;
  const flat = sort.choice !== "modelo";
  const shown = flat ? sort.sorted : list;
  return (
    <div data-criativos-visual={kind} data-cresce-pagina className="@container">
      {nav && <div className="mb-4">{nav}</div>}
      {kpis && <div className="mb-5">{kpis}</div>}
      {!list.length ? (
        <p className="py-10 text-center text-[12.5px] text-fg-2">Nenhum anúncio veiculou no período.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2" data-criativos-barra>
            <p className="text-[12.5px] text-fg-2 tnum">
              {list.length} {list.length === 1 ? "criativo" : "criativos"}
            </p>
            <CreativeSortControl sort={sort} />
          </div>
          {kind === "pulso" ? (
            <PulsoQueue list={shown} paged={paged} flat={flat} />
          ) : kind === "noturno" ? (
            <NoturnoLife list={shown} paged={paged} />
          ) : kind === "areia" ? (
            <AreiaPath list={shown} paged={paged} flat={flat} />
          ) : kind === "fachada" ? (
            <FachadaOffers list={shown} paged={paged} flat={flat} />
          ) : (
            <LavandaChapter list={shown} paged={paged} flat={flat} />
          )}
        </>
      )}
    </div>
  );
}
