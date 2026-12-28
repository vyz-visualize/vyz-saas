// Montagem dos parâmetros dos 5 templates já aprovados no Meta para
// destinatários (clientes e equipe), respeitando os blocos selecionados
// (investimento, conversões, CPA, ROAS, receita, destaques e link do portal).

import type { Insight } from "@/features/insights/insights";
import { accountsText, type PulseLike } from "./reports";
import { deltaText } from "./rules";
import { cleanParam } from "./templates";

export type WhatsappScope = "projects" | "organization" | "dashboards";
export type WhatsappRecipientKind = "client" | "member";
export type WhatsappRecipientStatus = "pending" | "active" | "declined" | "expired";
export type WhatsappBlock = "investimento" | "conversoes" | "cpa" | "roas" | "receita" | "destaques" | "portal";

export const WHATSAPP_SCOPES: { id: WhatsappScope; label: string; hint: string }[] = [
  { id: "projects", label: "Espaço / Cliente", hint: "Envia apenas os números dos espaços selecionados (padrão recomendado para clientes)." },
  { id: "dashboards", label: "Dashboard específico", hint: "Envia apenas os números dos dashboards selecionados." },
  { id: "organization", label: "Organização inteira", hint: "Consolida todos os espaços da organização (ideal para sócios ou marca única)." },
];

export const WHATSAPP_BLOCKS: { id: WhatsappBlock; label: string; hint: string }[] = [
  { id: "investimento", label: "Investimento", hint: "Total investido no período e variação." },
  { id: "conversoes", label: "Leads / Conversões", hint: "Total de conversões/leads e variação." },
  { id: "cpa", label: "CPA / CPL", hint: "Custo médio por conversão/lead." },
  { id: "roas", label: "ROAS", hint: "Retorno sobre o investimento em anúncios." },
  { id: "receita", label: "Receita", hint: "Valor total gerado em vendas/conversões." },
  { id: "destaques", label: "Destaques do VYZ", hint: "Principal análise ou movimentação detectada." },
  { id: "portal", label: "Link do Portal do Cliente", hint: "Inclui um link só de leitura dedicado ao cliente no corpo do relatório." },
];

export const DEFAULT_WHATSAPP_BLOCKS: WhatsappBlock[] = ["investimento", "conversoes", "cpa", "roas", "destaques"];

export const isWhatsappScope = (v: unknown): v is WhatsappScope =>
  v === "projects" || v === "organization" || v === "dashboards";

export const isWhatsappRecipientKind = (v: unknown): v is WhatsappRecipientKind =>
  v === "client" || v === "member";

export const isWhatsappBlock = (v: unknown): v is WhatsappBlock =>
  typeof v === "string" && WHATSAPP_BLOCKS.some((b) => b.id === v);

export type RecipientPulseLike = PulseLike & {
  value?: number;
  roas?: number | null;
};

export type RecipientReportInput = {
  recipientName: string;
  scopeLabel: string;
  blocks: readonly WhatsappBlock[];
  insights: Insight[];
  pulse: RecipientPulseLike[];
  portalUrl?: string | null;
};

const money = (v: number, currency: string) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);

const moneyDec = (v: number, currency: string) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);

const int = (v: number) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(v);

const firstName = (n: string) => n.trim().split(/\s+/)[0] || "olá";

function aggregatePulse(pulse: RecipientPulseLike[]) {
  const currency = pulse[0]?.currency ?? "BRL";
  const spend = pulse.reduce((n, p) => n + (p.spend ?? 0), 0);
  const prevSpend = pulse.reduce((n, p) => n + (p.previousSpend ?? 0), 0);
  const conv = pulse.reduce((n, p) => n + p.conversions, 0);
  const prevConv = pulse.reduce((n, p) => n + p.previousConversions, 0);
  const revenue = pulse.reduce((n, p) => n + (p.value ?? 0), 0);
  const cpa = conv > 0 && spend > 0 ? spend / conv : null;
  const roas = spend > 0 && revenue > 0 ? revenue / spend : null;
  return { currency, spend, prevSpend, conv, prevConv, revenue, cpa, roas };
}

function buildMetricsSnippet(blocks: ReadonlySet<WhatsappBlock>, agg: ReturnType<typeof aggregatePulse>, opts?: { skipSpendAndConv?: boolean }): string[] {
  const parts: string[] = [];
  if (!opts?.skipSpendAndConv) {
    if (blocks.has("investimento")) parts.push(`Investimento: ${money(agg.spend, agg.currency)} (${deltaText(agg.spend, agg.prevSpend)})`);
    if (blocks.has("conversoes")) parts.push(`Conversões: ${int(agg.conv)} (${deltaText(agg.conv, agg.prevConv)})`);
  }
  if (blocks.has("cpa") && agg.cpa !== null) parts.push(`CPA: ${moneyDec(agg.cpa, agg.currency)}`);
  if (blocks.has("roas") && agg.roas !== null) parts.push(`ROAS: ${agg.roas.toFixed(2).replace(".", ",")}x`);
  if (blocks.has("receita") && agg.revenue > 0) parts.push(`Receita: ${money(agg.revenue, agg.currency)}`);
  return parts;
}

function portalSuffix(blocks: ReadonlySet<WhatsappBlock>, portalUrl?: string | null): string {
  if (!blocks.has("portal") || !portalUrl) return "";
  return `Portal: ${portalUrl}`;
}

/**
 * Template: vyz_boas_vindas
 * 6 variáveis: [primeiro nome, escopo, contas conectadas, investimento 7d, conversões 7d, destaque + blocos/portal]
 */
export function recipientWelcomeParams(input: RecipientReportInput, accounts: Record<string, number>): string[] {
  const blocks = new Set<WhatsappBlock>(input.blocks.length ? input.blocks : DEFAULT_WHATSAPP_BLOCKS);
  const agg = aggregatePulse(input.pulse);
  const top = input.insights[0];

  const spendText = blocks.has("investimento") ? money(agg.spend, agg.currency) : "acompanhamento ativo";
  const convText = blocks.has("conversoes") ? int(agg.conv) : "sob demanda";

  const tailParts: string[] = [];
  if (blocks.has("destaques") && top) tailParts.push(`${top.title}.`);
  const extraMetrics = buildMetricsSnippet(blocks, agg, { skipSpendAndConv: true });
  if (extraMetrics.length) tailParts.push(`${extraMetrics.join(" · ")}.`);
  const portal = portalSuffix(blocks, input.portalUrl);
  if (portal) tailParts.push(portal);

  const highlight = tailParts.length
    ? tailParts.join(" ")
    : "os números aparecem aqui assim que a primeira sincronização terminar.";

  return [
    cleanParam(firstName(input.recipientName), 60),
    cleanParam(input.scopeLabel, 80),
    cleanParam(accountsText(accounts), 120),
    cleanParam(spendText, 60),
    cleanParam(convText, 60),
    cleanParam(highlight, 300),
  ];
}

/**
 * Template: vyz_resumo_diario
 * 4 variáveis: [primeiro nome, escopo, título/resumo principal, detalhe com blocos selecionados + portal]
 * Retorna null quando não há dados nem destaques para enviar.
 */
export function recipientDailyParams(input: RecipientReportInput): string[] | null {
  const blocks = new Set<WhatsappBlock>(input.blocks.length ? input.blocks : DEFAULT_WHATSAPP_BLOCKS);
  const agg = aggregatePulse(input.pulse);
  const top = input.insights[0];
  const metrics = buildMetricsSnippet(blocks, agg);
  const portal = portalSuffix(blocks, input.portalUrl);

  if (!input.pulse.length && !top) return null;

  let title: string;
  const detailParts: string[] = [];

  if (blocks.has("destaques") && top) {
    title = `${top.title}.`;
    detailParts.push(top.body);
    if (metrics.length) detailParts.push(`${metrics.join(" · ")}.`);
  } else if (metrics.length) {
    title = `${metrics[0]}.`;
    if (metrics.length > 1) detailParts.push(`${metrics.slice(1).join(" · ")}.`);
  } else if (top) {
    title = `${top.title}.`;
    detailParts.push(top.body);
  } else {
    return null;
  }

  if (portal) detailParts.push(portal);
  const detail = detailParts.length ? detailParts.join(" ") : "Acompanhe os detalhes no painel.";

  return [
    cleanParam(firstName(input.recipientName), 60),
    cleanParam(input.scopeLabel, 80),
    cleanParam(title, 180),
    cleanParam(detail, 300),
  ];
}

/**
 * Template: vyz_resumo_semanal
 * 7 variáveis: [primeiro nome, escopo, investimento, variação inv, conversões, variação conv, o que mudou + blocos + portal]
 * Nota do template aprovado: {{3}}..{{6}} têm texto fixo ("investidos" e "conversões"),
 * então investimento e conversões aparecem sempre quando há dados; os demais blocos e o portal vão em {{7}}.
 */
export function recipientWeeklyParams(input: RecipientReportInput): string[] | null {
  if (!input.pulse.length) return null;
  const blocks = new Set<WhatsappBlock>(input.blocks.length ? input.blocks : DEFAULT_WHATSAPP_BLOCKS);
  const agg = aggregatePulse(input.pulse);

  const tailParts: string[] = [];
  const extraMetrics = buildMetricsSnippet(blocks, agg, { skipSpendAndConv: true });
  if (extraMetrics.length) tailParts.push(`${extraMetrics.join(" · ")}.`);

  if (blocks.has("destaques")) {
    const moves = input.insights.filter((i) => i.id.startsWith("kpi:")).slice(0, 2);
    const changed = moves.length
      ? moves.map((m) => `${m.title}.`).join(" ")
      : input.insights[0]
        ? `${input.insights[0].title}.`
        : "nada fora do normal.";
    tailParts.push(changed);
  }

  const portal = portalSuffix(blocks, input.portalUrl);
  if (portal) tailParts.push(portal);

  const summary = tailParts.length ? tailParts.join(" ") : "semana estável nos principais indicadores.";

  return [
    cleanParam(firstName(input.recipientName), 60),
    cleanParam(input.scopeLabel, 80),
    cleanParam(money(agg.spend, agg.currency), 60),
    cleanParam(deltaText(agg.spend, agg.prevSpend), 40),
    cleanParam(int(agg.conv), 40),
    cleanParam(deltaText(agg.conv, agg.prevConv), 40),
    cleanParam(summary, 300),
  ];
}

/**
 * Template: vyz_alerta
 * 4 variáveis: [escopo, nome do dashboard, o que aconteceu, detalhe + portal]
 */
export function recipientAlertParams(scopeLabel: string, insight: Insight, blocks: readonly WhatsappBlock[], portalUrl?: string | null): string[] {
  const blockSet = new Set<WhatsappBlock>(blocks);
  const portal = portalSuffix(blockSet, portalUrl);
  const body = portal ? `${insight.body} ${portal}` : insight.body;
  return [
    cleanParam(scopeLabel, 80),
    cleanParam(insight.dashboardName, 80),
    cleanParam(`${insight.title}.`, 180),
    cleanParam(body, 300),
  ];
}
