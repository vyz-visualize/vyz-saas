import type { PlatformId } from "@/features/accounts/platforms";
import type { MetricId, Profile } from "@/features/metrics/definitions";
import type { Tier } from "@/features/pricing/entitlements";

/** Largura num grid de 4 colunas (em telas estreitas, tudo vira 1 ou 2). */
export type Span = 1 | 2 | 3 | 4;

export type KpiSub = "delta" | "split" | "breakEven" | "ofLeads" | "budget" | "goal";
export type KpiSpec = { metric: MetricId; sub?: KpiSub; highlight?: boolean };

/** O que dá para ranquear num bloco "rank" (os blocos que a pessoa pede no editor). */
export type RankEntity = "products" | "campaigns" | "creatives" | "platforms" | "regions" | "devices" | "placements" | "terms";
export type RankMetric = "revenue" | "sold" | "roas" | "profit" | "spend" | "conversions" | "cpa" | "ctr" | "clicks" | "cpc" | "impressions" | "ticket" | "frequency";

export type WidgetSpec = { span?: Span; title?: string; /** Altura em linhas da grade (6 a 20). Sem isso, a padrão do tipo de bloco. */ rows?: number } & (
  | { type: "line"; metric: MetricId; goal?: boolean }
  /** Desempenho diário: a pessoa escolhe a métrica (as da lista); uma linha por plataforma. */
  | { type: "trend"; metrics: MetricId[] }
  /** Ranking das campanhas pela métrica que decide, com a plataforma de cada uma. */
  | { type: "ranking"; metric: "roas" | "cpa" }
  /** Ranking de qualquer coisa por uma métrica (produtos por receita, estados por vendas...), de uma plataforma ou de todas. */
  | { type: "rank"; entity: RankEntity; metric: RankMetric; dir?: "asc" | "desc"; platform?: PlatformId }
  /** Quebra do período (posicionamento, dispositivo, estado, hora), de uma plataforma ou de todas. */
  | { type: "breakdown"; dimension: "placement" | "device" | "region" | "hour"; platform?: PlatformId }
  /** Termos de pesquisa do Google: tabela completa, desperdício, correspondência ou palavras. */
  | { type: "searchTerms"; view: "table" | "waste" | "match" | "words" }
  /** Retenção dos vídeos (25%, 50%, 75%, 100%). */
  | { type: "videos"; platform?: PlatformId }
  | { type: "funnel" }
  | { type: "bars"; source: "campaigns" | "platforms" | "clients"; metric: "roas" | "cpa" | "conversions" | "spend"; reference?: "breakEven" | "goal" }
  | { type: "scatter" }
  | { type: "split" }
  | { type: "platforms" }
  | { type: "table"; source: "campaigns" | "products" | "clients" }
  | { type: "creatives" }
  | { type: "goals" }
  | { type: "audience" }
  | { type: "compare" }
  | { type: "crm" }
  | { type: "alerts" }
  | { type: "audio" }
);

export type PageLayout = { kpis: KpiSpec[]; widgets: WidgetSpec[] };

export type PageId =
  | "visao-geral"
  | "por-plataforma"
  | "campanhas"
  | "funil"
  | "criativos"
  | "metas"
  | "publico"
  | "comparativo"
  | "leads-crm"
  | "produtos"
  | "audio"
  | "carteira"
  | "canais"
  | "saude-conta"
  | "executivo"
  | "termos"
  | "organico"
  | "conteudo"
  // páginas montadas pelas plataformas escolhidas (modelos novos: visual + objetivo + contas)
  | "meta-ads"
  | "google-ads"
  | "site"
  | "canais-site"
  | "instagram"
  | "pagina-facebook"
  | "crm"
  // recursos do Avançado, escolhidos no novo dashboard (desenhados pelos visuais deles)
  | "criativos-ao-vivo"
  | "previsao"
  | "mmm"
  // abas que o próprio visual desenha (não ficam gravadas no dashboard: todo dashboard do visual tem)
  | "acoes-hoje"
  // páginas personalizadas (Avançado): vagas fixas; o nome e os blocos são de cada dashboard (templates/custom-pages.ts)
  | "personalizada-1"
  | "personalizada-2"
  | "personalizada-3"
  | "personalizada-4"
  | "personalizada-5";

export type BuildContext = { profile: Profile; sources: PlatformId[] };

export type PageDef = {
  id: PageId;
  name: string;
  /** Plano mínimo para usar a página. */
  tier: "base" | "pro" | "avancado";
  description: string;
  /** Só aparece nos templates que já a trazem. */
  templateOnly?: boolean;
  soon?: boolean;
  build: (ctx: BuildContext) => PageLayout;
};

export type DashboardCategory = "E-commerce" | "Leads" | "Imobiliário" | "Negócio local" | "Agência" | "Mídia" | "Executivo";

/** Visual próprio da primeira aba (features/dashboards/skins). */
export type SkinId = "lavanda" | "pulso" | "monocromo" | "noturno" | "areia" | "fachada" | "astro" | "criativos-ao-vivo" | "previsao" | "mmm";

export type DashboardTemplate = {
  id: string;
  name: string;
  category: DashboardCategory;
  tier: Exclude<Tier, "personalizado">;
  profile: Profile;
  sources: PlatformId[];
  pages: PageId[];
  description: string;
  /** live = lê os dados sincronizados das contas; sample (padrão) = dados de exemplo. */
  dataMode?: "sample" | "live";
  /** Com visual próprio, a primeira aba é desenhada no estilo dele. */
  skin?: SkinId;
  /** Modelo antigo: continua abrindo os dashboards que já existem, mas não é mais oferecido. */
  legacy?: boolean;
  /** Modelo novo (visual + objetivo): as páginas saem das contas escolhidas (compose.ts). */
  composed?: { visual: string; objective: string };
};
