// Alertas de rastreamento, camada A: saúde do pixel, com os dados que a Meta devolve com as
// permissões que o VYZ já tem (ads_read + business_management):
//   act_{id}/adspixels      último disparo (last_fired_time) e dono (owner_business)
//   dataset_quality         por evento: correspondência (EMQ) e diagnósticos, cobertura do
//                           servidor com a meta da Meta, deduplicação, atraso e os conjuntos que
//                           usam o evento (event_ad_sets, com event_use e gasto)
//
//   A1 pixel parado               último disparo há mais de 24 h e conjuntos que otimizam por ele gastando
//   A4 diagnóstico da Meta        os "diagnostics" do evento, em português, com a % afetada
//                                 (problema se o evento otimiza e metade ou mais é afetada; atenção se
//                                 otimiza; para melhorar se nenhum conjunto com gasto usa o evento)
//   A5 qualidade                  EMQ < 6, deduplicação sem event_id, cobertura abaixo da meta,
//                                 mais de 10% dos eventos com atraso acima de 24 h
//   A0 sem acesso                 informação (não alerta): a conta otimiza por um pixel que a
//                                 pessoa conectada não consegue ler (dataset_quality vazio ou #270)
//
// A2 e A3 (volume diário de eventos) precisam do /{pixel}/stats, que só responde com
// ads_management: desligadas (config.ts, STATS_RULES).

import { TRACKING_LIMITS, type TrackingLimits } from "./config";
import type { DetailItem, FiredAlert, PixelRuleId, Severity } from "./rules";

export type PixelAccess = "full" | "none";

export type AdSetUse = { id: string; name: string; spend: number; use: string };

export type Diagnostic = { name: string; description: string; solution: string; percentage: number | null; affected: number | null; total: number | null };

export type EventQuality = {
  name: string;
  emq: number | null;
  diagnostics: Diagnostic[];
  coverage: { percentage: number; goal: number | null } | null;
  /** Deduplicação pelo event_id: % dos eventos do navegador e do servidor que trazem o id. */
  dedupe: { browser: number; server: number } | null;
  delay: { total: number; over24hShare: number } | null;
  adSets: AdSetUse[];
};

export type PixelSnapshot = {
  accountId: string;
  pixelId: string;
  pixelName: string;
  /** ISO; nulo = nunca disparou. */
  lastFiredTime: string | null;
  access: PixelAccess;
  /** Sem acesso: os conjuntos ativos da conta que otimizam por este pixel (vêm da conta, não do pixel). */
  optimizingAdSets?: { id: string; name: string }[];
  /** A pessoa conectada (para "peça acesso para <pessoa>"). */
  connectedPerson: string | null;
  /** O BM dono do pixel, quando a Meta informa. */
  ownerBusiness: string | null;
  events: EventQuality[];
};

// ---- leitura do dataset_quality ----------------------------------------------------------------

type Raw = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);

/** Os campos pedidos ao dataset_quality (uma chamada por pixel). */
export const DATASET_QUALITY_FIELDS =
  "web{event_name,event_match_quality{composite_score,diagnostics{name,description,solution,percentage,affected_event_count,total_event_count}},event_coverage{percentage,goal_percentage},dedupe_key_feedback,event_delay,event_ad_sets{ad_set_id,ad_set_name,spend_amount,event_use}}";

/** A resposta do dataset_quality em eventos. Sem "web" (resposta {}), null: a pessoa não lê o pixel. */
export function parseDatasetQuality(body: unknown): EventQuality[] | null {
  const web = obj(body).web;
  if (!Array.isArray(web)) return null;
  return arr(web).map((e) => {
    const emq = obj(e.event_match_quality);
    const cov = obj(e.event_coverage);
    const eventId = arr(e.dedupe_key_feedback).find((d) => d.dedupe_key === "event_id");
    const delay = obj(e.event_delay);
    const share = (v: unknown) => num(obj(v).percentage) ?? 0;
    return {
      name: str(e.event_name),
      emq: num(emq.composite_score),
      diagnostics: arr(emq.diagnostics).map((d) => ({
        name: str(d.name),
        description: str(d.description),
        solution: str(d.solution),
        percentage: num(d.percentage),
        affected: num(d.affected_event_count),
        total: num(d.total_event_count),
      })),
      coverage: num(cov.percentage) == null ? null : { percentage: num(cov.percentage)!, goal: num(cov.goal_percentage) },
      dedupe: e.dedupe_key_feedback ? { browser: eventId ? share(eventId.browser_events_with_dedupe_key) : 0, server: eventId ? share(eventId.server_events_with_dedupe_key) : 0 } : null,
      delay: num(delay.total_events) == null ? null : { total: num(delay.total_events)!, over24hShare: num(delay.pct_delayed_over_24h) ?? 0 },
      adSets: arr(e.event_ad_sets).map((s) => ({ id: str(s.ad_set_id), name: str(s.ad_set_name), spend: num(s.spend_amount) ?? 0, use: str(s.event_use) })),
    };
  });
}

// ---- diagnósticos da Meta em português ----------------------------------------------------------

type Translation = { title: string; solution: string };

/**
 * Os diagnósticos conhecidos, pelo nome (ou pela descrição) em inglês. O que não estiver aqui
 * aparece com o texto original da Meta, sem traduzir: melhor do que esconder.
 */
const DIAGNOSTICS: { match: RegExp; t: Translation }[] = [
  {
    match: /sample ip|valid ip|fake ip|placeholder ip|empty ip|ip (válido|inválido|de exemplo)|endereços? ip válido/i,
    t: { title: "IP inválido ou de exemplo enviado pelo servidor", solution: "Envie no evento do servidor o IP real de quem fez a ação (client_ip_address), não o IP do seu servidor nem um IP fixo de exemplo." },
  },
  {
    match: /relay ip|private relay/i,
    t: { title: "IP de retransmissão (iCloud Private Relay ou proxy)", solution: "Envie o IP original do visitante, lido antes do proxy (cabeçalho X-Forwarded-For), no evento do servidor." },
  },
  {
    match: /mismatch(ed)? ip|ip mismatch|ip (diferente|incompatível)/i,
    t: { title: "IP diferente entre navegador e servidor", solution: "Use no evento do servidor o mesmo IP do visitante que o navegador viu, e não o do servidor." },
  },
  {
    match: /ipv4|ipv6/i,
    t: { title: "IPv4 enviado no lugar do IPv6", solution: "Quando o visitante tiver IPv6, envie o IPv6 no evento do servidor: a correspondência melhora." },
  },
  {
    match: /\bfbc\b|click id|identificador de clique/i,
    t: { title: "Identificador de clique (fbc) faltando", solution: "Leia o cookie _fbc (ou o parâmetro fbclid da URL) e envie em todo evento do servidor." },
  },
  {
    match: /email placeholder|placeholder email|invalid email|e-?mail (de exemplo|inválido)/i,
    t: { title: "E-mail de exemplo ou inválido", solution: "Envie o e-mail real do cliente (com hash), ou não envie o campo; nunca um e-mail fixo de exemplo." },
  },
  {
    match: /phone placeholder|placeholder phone|invalid phone|telefone (de exemplo|inválido)/i,
    t: { title: "Telefone de exemplo ou inválido", solution: "Envie o telefone real com DDI e DDD (com hash), ou não envie o campo; nunca um número fixo." },
  },
  {
    match: /event_id|dedup|desduplica/i,
    t: { title: "Deduplicação falhando", solution: "Envie o mesmo event_id no evento do navegador e no do servidor para a Meta contar uma vez só." },
  },
];

/** A primeira frase de um texto (a solução "em uma frase"). */
export const firstSentence = (text: string) => (text.trim().match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0] ?? text.trim());

export function translateDiagnostic(d: Pick<Diagnostic, "name" | "description" | "solution">): Translation & { known: boolean } {
  const hay = `${d.name} ${d.description}`;
  const hit = DIAGNOSTICS.find((x) => x.match.test(hay));
  if (hit) return { ...hit.t, known: true };
  // desconhecido: o texto da Meta (que às vezes já vem em português), cortado na primeira frase
  return { title: d.name || "Aviso da Meta no evento", solution: firstSentence(d.solution || d.description) || "Veja o detalhe no Gerenciador de Eventos, aba Diagnóstico.", known: false };
}

// ---- regras --------------------------------------------------------------------------------------

/** Conjuntos que otimizam pelo evento e gastaram (event_use = Optimization, gasto > 0). */
export const optimizingAdSets = (e: EventQuality) => e.adSets.filter((s) => s.use.toLowerCase() === "optimization" && s.spend > 0);
const spendOf = (sets: AdSetUse[]) => Math.round(sets.reduce((s, x) => s + x.spend, 0) * 100) / 100;
const names = (sets: { name: string }[], max = 3) => sets.slice(0, max).map((s) => s.name).join(", ");

function alert(p: PixelSnapshot, rule: PixelRuleId, severity: Severity, event: string | null, since: string, details: Record<string, number | string | null | DetailItem[]>): FiredAlert {
  return { rule, severity, accountId: p.accountId, campaignId: null, campaignName: null, pixelId: p.pixelId, event, since, details: { pixelName: p.pixelName, ...details } };
}

/** As regras A de um pixel. `now` decide o "há mais de 24 h"; `today` (AAAA-MM-DD) é o "desde" dos alertas sem data própria. */
export function evaluatePixel(p: PixelSnapshot, now: Date, today: string, limits: TrackingLimits = TRACKING_LIMITS): FiredAlert[] {
  // sem acesso ao conjunto de dados: só a informação, e só se a conta usa o pixel para otimizar
  if (p.access === "none") {
    const sets = p.optimizingAdSets ?? [];
    if (!sets.length) return [];
    return [alert(p, "A0_no_access", "low", null, today, { person: p.connectedPerson, owner: p.ownerBusiness, adSets: sets.length, adSetNames: names(sets) })];
  }

  const out: FiredAlert[] = [];
  const optimizing = p.events.map((e) => ({ e, sets: optimizingAdSets(e) })).filter((x) => x.sets.length > 0);
  const allSets = [...new Map(optimizing.flatMap((x) => x.sets).map((s) => [s.id, s])).values()];

  // A1 · pixel parado com conjuntos otimizando por ele gastando
  const firedAt = p.lastFiredTime ? Date.parse(p.lastFiredTime) : null;
  const hours = firedAt == null ? null : (now.getTime() - firedAt) / 3_600_000;
  if (allSets.length && (hours == null || hours > limits.pixelStale.hours)) {
    out.push(
      alert(p, "A1_pixel_stale", "high", optimizing[0]?.e.name ?? null, p.lastFiredTime ? p.lastFiredTime.slice(0, 10) : today, {
        hours: hours == null ? null : Math.floor(hours),
        lastFired: p.lastFiredTime,
        adSets: allSets.length,
        adSetNames: names(allSets),
        spend: spendOf(allSets),
      }),
    );
  }

  for (const e of p.events) {
    const sets = optimizingAdSets(e);
    const isOptimization = sets.length > 0;

    // A4 · diagnósticos da Meta (todos os eventos)
    if (e.diagnostics.length) {
      const items: DetailItem[] = e.diagnostics.map((d) => {
        const t = translateDiagnostic(d);
        return { title: t.title, solution: t.solution, known: t.known ? 1 : 0, original: d.name, percentage: d.percentage, affected: d.affected, total: d.total };
      });
      const worst = Math.max(...e.diagnostics.map((d) => d.percentage ?? 0));
      // evento que não otimiza nenhum conjunto com gasto: só "para melhorar" (não muda a entrega)
      const severity: Severity = !isOptimization ? "low" : worst >= limits.diagnosticHighShare ? "high" : "medium";
      out.push(alert(p, "A4_meta_diagnostic", severity, e.name, today, { items, adSets: sets.length, adSetNames: names(sets), worst }));
    }

    // A5 · qualidade: só nos eventos que otimizam campanhas (os outros não mudam a entrega)
    if (!isOptimization) continue;
    const ctx = { adSets: sets.length, adSetNames: names(sets) };
    const Q = limits.quality;
    if (e.emq != null && e.emq < Q.minEmq) out.push(alert(p, "A5_emq_low", "medium", e.name, today, { score: e.emq, min: Q.minEmq, ...ctx }));
    if (e.dedupe && Math.min(e.dedupe.browser, e.dedupe.server) < Q.minDedupeShare)
      out.push(alert(p, "A5_dedupe_missing", "medium", e.name, today, { browser: e.dedupe.browser, server: e.dedupe.server, ...ctx }));
    if (e.coverage && e.coverage.goal != null && e.coverage.percentage < e.coverage.goal)
      out.push(alert(p, "A5_coverage_low", "low", e.name, today, { percentage: e.coverage.percentage, goal: e.coverage.goal, ...ctx }));
    if (e.delay && e.delay.total > 0 && e.delay.over24hShare > Q.maxDelayedShare)
      out.push(alert(p, "A5_delay_high", "medium", e.name, today, { share: e.delay.over24hShare, total: e.delay.total, ...ctx }));
  }

  return out;
}
