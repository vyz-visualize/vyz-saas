// Limites dos alertas de rastreamento (camada B: inconsistências nos números já sincronizados).
// Todos num lugar só, com testes em rules.test.ts. Mudou um número aqui, rode os testes.
//
// Janelas: o "dia" é o último dia completo (ontem, no fuso da conta). A janela recente é de 2,
// 3 ou 7 dias até ele; a base são os 28 dias imediatamente antes da janela.

export const TRACKING_LIMITS = {
  /** Dias da base de comparação, antes da janela avaliada. */
  baseDays: 28,

  /** B1 · gasto e cliques normais, mas 0 resultados por N dias seguidos. */
  noResults: {
    days: 2,
    /** Cliques no link por dia, em cada um dos dias, para valer. */
    minClicksPerDay: 30,
    /** Gasto de cada dia em relação à média diária da base ("gasto normal"). */
    minSpendShareOfBase: 0.5,
    /** Resultados esperados nos N dias pela taxa da base (resultados ÷ cliques). Abaixo disso,
     * zerar pode ser acaso (Poisson: com 3 esperados, zero acontece em 5% das vezes). */
    minExpectedResults: 3,
  },

  /** B2 · compras com valor zero. */
  zeroValue: {
    days: 3,
    /** Compras somadas na janela. */
    minPurchases: 3,
  },

  /** B3 · mais compras que checkouts ou que visualizações da página. */
  funnelInversion: {
    days: 7,
    minPurchases: 10,
    /** Folga: a atribuição (visualização, 1 dia) pode contar compra sem checkout atribuído. */
    tolerance: 1.2,
  },

  /** B4 · visualizações da página ÷ cliques no link abaixo da metade da base. */
  landingDrop: {
    days: 3,
    minClicksPerDay: 30,
    /** Cliques na base para a taxa da base valer. */
    minBaseClicks: 300,
    /** Taxa da janela abaixo desta fração da taxa da base. */
    maxShareOfBase: 0.5,
  },

  /** B5 · ticket médio do dia fora de N× a mediana da base. */
  ticketOutlier: {
    days: 3,
    /** Compras no dia avaliado. */
    minPurchasesPerDay: 3,
    /** Dias com compra (e valor) na base para a mediana valer. */
    minBaseDays: 7,
    factor: 5,
  },

  /** "Verificar agora": no máximo uma vez a cada N minutos por workspace. */
  manualCooldownMinutes: 15,

  // ---- camada A: saúde do pixel (dados da Meta: adspixels e dataset_quality) ----------------------

  /** A1 · pixel parado: último disparo há mais de N horas, com conjuntos otimizando por ele gastando. */
  pixelStale: { hours: 24 },
  /** A4 · diagnóstico da Meta num evento de otimização com pelo menos esta % afetada vira "problema". */
  diagnosticHighShare: 50,
  /** A5 · qualidade do evento de otimização. */
  quality: {
    /** Correspondência (EMQ, 0 a 10) abaixo disso. */
    minEmq: 6,
    /** Eventos do navegador ou do servidor com event_id abaixo desta %: deduplicação falhando. */
    minDedupeShare: 90,
    /** % de eventos com atraso acima de 24 h acima disso. */
    maxDelayedShare: 10,
  },
} as const;

/**
 * Regras da camada A que dependem do /{pixel}/stats (volume de eventos por dia), que só responde
 * com a permissão ads_management. O VYZ não pede ads_management (decisão de 16/12/2026): ficam
 * desligadas até a permissão existir.
 *   A2 · evento de otimização sem volume nas últimas 24 h, com gasto nos conjuntos (alta)
 *   A3 · queda brusca de PageView/Lead/Purchase/InitiateCheckout abaixo de 50% da média de 7 dias,
 *        com gasto estável (±30%) (média)
 */
export const STATS_RULES = {
  requires: "ads_management",
  enabled: false,
  A2_event_no_volume: { hours: 24 },
  A3_event_drop: { maxShareOfAverage: 0.5, averageDays: 7, spendBand: 0.3 },
} as const;

export type TrackingLimits = typeof TRACKING_LIMITS;
