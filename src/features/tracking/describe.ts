// O texto de cada alerta, para o gestor: o que aconteceu, o impacto e o que fazer, sem
// jargão de API. Os números vêm dos detalhes gravados; o texto é montado na hora (mudar a
// frase não exige mexer no banco).

import type { Details, RuleId, Severity } from "./rules";

export type AlertView = {
  rule: RuleId;
  severity: Severity;
  accountName: string;
  campaignName: string | null;
  event: string | null;
  since: string;
  details: Details;
  /** Moeda da conta (padrão BRL). */
  currency?: string;
};

export type AlertText = { title: string; what: string; impact: string; todo: string };

const int = (n: unknown) => new Intl.NumberFormat("pt-BR").format(Math.round(Number(n) || 0));
const pct = (n: unknown) => `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format((Number(n) || 0) * 100)}%`;
const moneyIn = (currency: string) => (n: unknown) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(n) || 0);
const dayLabel = (d: string) => {
  const [, m, day] = d.split("-");
  return `${day}/${m}`;
};
const plural = (n: number, one: string, many: string) => `${int(n)} ${n === 1 ? one : many}`;

const RESULT_WORD: Record<string, { one: string; many: string }> = {
  purchases: { one: "venda", many: "vendas" },
  leads: { one: "lead", many: "leads" },
};

export const SEVERITY_LABEL: Record<Severity, string> = { high: "Problema", medium: "Atenção", low: "Para melhorar" };

export function describeAlert(a: AlertView): AlertText {
  const d = a.details;
  const money = moneyIn(a.currency ?? "BRL");
  const where = a.campaignName ? `a campanha "${a.campaignName}"` : `a conta ${a.accountName}`;
  const ofWhere = a.campaignName ? `da campanha "${a.campaignName}"` : `da conta ${a.accountName}`;
  switch (a.rule) {
    case "B1_no_results": {
      const w = RESULT_WORD[String(d.result)] ?? RESULT_WORD.purchases;
      return {
        title: `Nenhum${w.one === "venda" ? "a" : ""} ${w.one} em ${int(d.days)} dias, com cliques normais`,
        what: `Nos últimos ${int(d.days)} dias, ${where} teve ${plural(Number(d.clicks), "clique", "cliques")} e ${money(d.spend)} de investimento, mas nenhum${w.one === "venda" ? "a" : ""} ${w.one}. Pelo ritmo dos 28 dias anteriores, eram esperad${w.one === "venda" ? "as" : "os"} cerca de ${int(d.expected)}.`,
        impact: `Sem o evento de ${w.one}, a Meta não sabe quem converte: a campanha continua gastando e otimiza no escuro.`,
        todo: `Faça um${w.one === "venda" ? "a" : ""} ${w.one} de teste e confira no Gerenciador de Eventos se o evento chega; veja se a página de obrigado ou o formulário mudou.`,
      };
    }
    case "B2_zero_value":
      return {
        title: "Vendas chegando sem valor",
        what: `Nos últimos ${int(d.days)} dias, ${where} registrou ${plural(Number(d.purchases), "venda", "vendas")}, todas com valor R$ 0.`,
        impact: "Receita, ROAS e custo por venda ficam errados, e a Meta não consegue otimizar por valor.",
        todo: "Confira se o evento de compra envia o valor do pedido e a moeda (parâmetros value e currency) no site ou na plataforma de vendas.",
      };
    case "B3_funnel_inversion": {
      const step = d.step === "checkouts" ? "inícios de checkout" : "visualizações da página";
      return {
        title: `Mais vendas que ${step}`,
        what: `Nos últimos ${int(d.days)} dias, ${where} registrou ${plural(Number(d.purchases), "venda", "vendas")} e só ${int(d.stepCount)} ${step}. Não dá para vender mais do que entra no passo anterior.`,
        impact: "Provável compra contada em dobro (navegador e servidor sem deduplicação) ou outro evento marcado como compra: o resultado aparece maior do que é.",
        todo: "No Gerenciador de Eventos, veja se a compra chega duas vezes por pedido e se o mesmo ID do evento vai no navegador e no servidor.",
      };
    }
    case "B4_landing_drop":
      return {
        title: "Cliques não estão virando visitas na página",
        what: `Nos últimos ${int(d.days)} dias, só ${pct(d.rate)} dos cliques no link ${ofWhere} viraram visualização da página (antes eram ${pct(d.baseRate)}).`,
        impact: "Ou a página não está carregando, ou o pixel saiu dela: quem clica não é contado e a otimização perde o sinal.",
        todo: "Abra o link do anúncio no celular, veja se a página carrega rápido e se o pixel dispara (extensão Meta Pixel Helper).",
      };
    case "B5_ticket_outlier": {
      const high = Number(d.ticket) > Number(d.median);
      return {
        title: high ? "Ticket médio fora do normal (muito alto)" : "Ticket médio fora do normal (muito baixo)",
        what: `Em ${dayLabel(String(d.day))}, ${where} teve ticket médio de ${money(d.ticket)} em ${plural(Number(d.purchases), "venda", "vendas")}; o normal nos 28 dias anteriores era ${money(d.median)}.`,
        impact: "Receita e ROAS do período ficam distorcidos e podem enganar a decisão de verba.",
        todo: "Confira se o valor vai em reais (e não em centavos ou em outra moeda) e se a compra não está somando o carrinho mais de uma vez.",
      };
    }
    default:
      return describePixelAlert(a);
  }
}

const pctPlain = (n: unknown) => `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(Number(n) || 0)}%`;
const decimal = (n: unknown) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(Number(n) || 0);

/** "IP inválido" fica "IP inválido"; "Correspondência" vira "correspondência". */
const lowerFirst = (t: string) => (/^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));

/** O passo a passo para o dono do BM dar acesso ao conjunto de dados (pixel). */
export const DATASET_ACCESS_STEPS = [
  "Entre em business.facebook.com com quem administra o Gerenciador de Negócios dono do pixel.",
  "Abra Configurações do negócio › Fontes de dados › Conjuntos de dados e escolha o pixel.",
  "Clique em Atribuir pessoas (ou Adicionar pessoas) e marque a pessoa conectada no VYZ.",
  "Ative pelo menos Ver conjunto de dados (ou Gerenciar) e salve. Depois, aqui, clique em Verificar agora.",
] as const;

function describePixelAlert(a: AlertView): AlertText {
  const d = a.details;
  const pixel = `"${String(d.pixelName ?? "sem nome")}"`;
  const ev = a.event ?? "evento";
  const sets = Number(d.adSets) || 0;
  const optimizing = sets ? `${plural(sets, "conjunto otimiza", "conjuntos otimizam")} por ${ev}` : "";
  const person = d.person ? String(d.person) : "a pessoa conectada no VYZ";
  switch (a.rule as Exclude<RuleId, `B${string}`>) {
    case "A0_no_access":
      return {
        title: `Não conseguimos ler o pixel ${pixel}`,
        what: `Não conseguimos ler o pixel ${pixel}. Peça ao dono do BM para dar acesso ao conjunto de dados para ${person}.`,
        impact: `${plural(sets, "conjunto ativo da conta otimiza", "conjuntos ativos da conta otimizam")} por este pixel${d.adSetNames ? ` (${d.adSetNames})` : ""}${d.owner ? `; o pixel é do BM "${d.owner}"` : ""}. Sem o acesso, o VYZ não confere se ele está disparando.`,
        todo: DATASET_ACCESS_STEPS.map((s, i) => `${i + 1}. ${s}`).join(" "),
      };
    case "A1_pixel_stale": {
      const when = d.hours == null ? "nunca disparou" : `não dispara há ${plural(Number(d.hours), "hora", "horas")}`;
      return {
        title: `Pixel ${pixel} parado`,
        what: `O pixel ${pixel} ${when}, e ${plural(sets, "conjunto que otimiza", "conjuntos que otimizam")} por ele${d.adSetNames ? ` (${d.adSetNames})` : ""} ${sets === 1 ? "tem" : "têm"} ${moneyIn(a.currency ?? "BRL")(d.spend)} de gasto recente.`,
        impact: "A Meta não recebe as conversões: as campanhas continuam gastando sem sinal para otimizar, e os resultados no relatório somem.",
        todo: "Abra o site, faça a ação (cadastro ou compra) e veja no Gerenciador de Eventos, aba Testar eventos, se o pixel dispara; confira se o código não saiu do site ou do gerenciador de tags.",
      };
    }
    case "A4_meta_diagnostic": {
      const items = Array.isArray(d.items) ? d.items : [];
      const lines = items.map((it) => {
        const share = it.percentage != null ? pctPlain(it.percentage) : null;
        const count = it.affected != null && it.total != null ? `${int(it.affected)} de ${int(it.total)} eventos` : null;
        return `${it.title}${share || count ? ` (${[share, count].filter(Boolean).join(", ")})` : ""}`;
      });
      return {
        title: items.length === 1 ? `Aviso da Meta no ${ev}: ${lowerFirst(String(items[0].title))}` : `${int(items.length)} avisos da Meta no ${ev}`,
        what: `No pixel ${pixel}, evento ${ev}: ${lines.join("; ")}.`,
        impact: sets
          ? `${optimizing}: com dados errados a Meta reconhece menos quem converteu, e o custo por resultado sobe.`
          : "A Meta reconhece menos quem converteu; o evento perde força para públicos e relatórios.",
        todo: items.map((it) => String(it.solution)).join(" "),
      };
    }
    case "A5_emq_low":
      return {
        title: `Correspondência baixa no ${ev} (${decimal(d.score)} de 10)`,
        what: `A Meta só consegue ligar parte dos eventos ${ev} do pixel ${pixel} a uma pessoa: nota ${decimal(d.score)} de 10 (o mínimo recomendado é ${int(d.min)}).`,
        impact: `${optimizing}: com pouca correspondência, a otimização aprende devagar e o resultado atribuído fica menor que o real.`,
        todo: "Envie mais dados do cliente no evento (e-mail, telefone, nome, fbp e fbc), com hash, pela API de Conversões.",
      };
    case "A5_dedupe_missing":
      return {
        title: `Deduplicação incompleta no ${ev}`,
        what: `No pixel ${pixel}, só ${pctPlain(d.browser)} dos eventos ${ev} do navegador e ${pctPlain(d.server)} dos do servidor trazem o ID do evento (event_id).`,
        impact: "Sem o mesmo ID nos dois lados, a Meta pode contar a conversão duas vezes (resultado inflado) ou descartar uma delas.",
        todo: "Gere um event_id por ação e envie o mesmo valor no pixel do navegador e no evento do servidor.",
      };
    case "A5_coverage_low":
      return {
        title: `Servidor cobre pouco do ${ev}`,
        what: `A API de Conversões envia ${pctPlain(d.percentage)} dos eventos ${ev} que o navegador vê no pixel ${pixel}; a meta da Meta é ${pctPlain(d.goal)}.`,
        impact: "Bloqueadores e navegadores com privacidade derrubam o pixel do navegador; sem o servidor, essas conversões se perdem.",
        todo: `Envie todo ${ev} também pelo servidor (API de Conversões), com o mesmo event_id do navegador.`,
      };
    case "A5_delay_high":
      return {
        title: `Eventos ${ev} chegando atrasados`,
        what: `${pctPlain(d.share)} dos eventos ${ev} do pixel ${pixel} chegaram à Meta mais de 24 horas depois da ação.`,
        impact: "Evento atrasado chega tarde para a otimização do dia e pode nem ser atribuído ao anúncio.",
        todo: "Envie o evento do servidor na hora da ação, e não em lote no fim do dia.",
      };
  }
  return { title: "Aviso de rastreamento", what: "", impact: "", todo: "" };
}

/** "desde 14/12" ou "desde ontem". */
export function sinceLabel(since: string, lastDay: string): string {
  return since === lastDay ? "desde ontem" : `desde ${dayLabel(since)}`;
}
