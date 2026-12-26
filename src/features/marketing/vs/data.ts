// Páginas comparativas de fundo de funil (/vs/reportei, /vs/mlabs-analytics, /vs/looker-studio).
// Fonte única do conteúdo, dos metadados e do JSON-LD. Os fatos dos concorrentes vêm da
// auditoria competitiva de dezembro/2026 (páginas públicas de preço e recursos); nada de
// avaliações, depoimentos ou números inventados. Onde o concorrente é melhor, a página diz.

export const VS_SLUGS = ["reportei", "mlabs-analytics", "looker-studio"] as const;
export type VsSlug = (typeof VS_SLUGS)[number];

export type VsRow = { criterion: string; vyz: string; other: string };

export type VsPageData = {
  slug: VsSlug;
  competitor: string;
  /** Rótulo curto para links ("Vyzualize vs Reportei"). */
  linkLabel: string;
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  headline: [string, string];
  lead: string;
  tableCaption: string;
  rows: VsRow[];
  priceNote: string;
  chooseVyz: string[];
  chooseOtherTitle: string;
  chooseOther: string[];
  faq: { q: string; a: string }[];
};

const VYZ_PRICE = "R$ 41,66/mês no anual (R$ 49,90 no mensal), plano Básico com até 3 workspaces";
const VYZ_WHITE_LABEL = "Incluso em todos os planos pagos, desde o Básico: sua logo, sua cor e a opção de ocultar a marca VYZ";
const VYZ_APP = "App nativo para iOS e Android, com resumo da manhã por push";
const VYZ_TRACKING = "Sim: o VYZ verifica o rastreamento das contas e mostra os alertas no painel";
const VYZ_AGENT =
  "Agente VYZ no painel e no app, com as regras do painel (não soma Meta e Google, por exemplo). Chat em todos os planos pagos; análise com IA a partir do Padrão; voz no Avançado";
const VYZ_LINK = "Link com a sua marca, que o cliente abre e filtra sem login, ou PDF";
const VYZ_CONNECTORS =
  "Conectores nativos de mídia, analytics, vendas, e-commerce e e-mail marketing. TikTok Ads, LinkedIn Ads e outros CRMs por token ou conforme homologação";

const PRICE_NOTE =
  "Preços de entrada consultados nas páginas públicas de cada empresa em dezembro de 2026. Valores e planos podem mudar; confira no site de cada um antes de decidir.";

export const VS_PAGES: Record<VsSlug, VsPageData> = {
  reportei: {
    slug: "reportei",
    competitor: "Reportei",
    linkLabel: "Vyzualize vs Reportei",
    metaTitle: "Vyzualize vs Reportei: comparativo para gestores de tráfego",
    metaDescription:
      "Compare Vyzualize e Reportei: preço de entrada, white-label, app nativo iOS e Android, alertas de rastreamento, conectores e agente de IA. Veja quando cada um faz sentido.",
    eyebrow: "Comparativo",
    headline: ["Vyzualize vs Reportei:", "o painel vivo no bolso do gestor."],
    lead:
      "O Reportei é uma referência em relatórios multicanal para agências no Brasil. O Vyzualize foi feito para o dia a dia de quem gere tráfego: painel vivo com white-label desde o Básico, app nativo para iOS e Android com resumo da manhã, alertas de rastreamento e o agente VYZ, que lê os números com critério de engenharia de dados.",
    tableCaption: "Vyzualize e Reportei lado a lado",
    rows: [
      { criterion: "Preço de entrada", vyz: VYZ_PRICE, other: "A partir de R$ 62,42/mês no anual (R$ 749/ano ou 12x de R$ 68,66), com 5 projetos" },
      { criterion: "White-label", vyz: VYZ_WHITE_LABEL, other: "Sim, nos planos pagos" },
      { criterion: "App no celular", vyz: VYZ_APP, other: "Foco web e em relatórios; sem app mobile-first para a rotina diária" },
      { criterion: "Alertas de rastreamento", vyz: VYZ_TRACKING, other: "Automação de envio de relatórios, inclusive por e-mail" },
      { criterion: "Conectores", vyz: VYZ_CONNECTORS, other: "Mais de 50 integrações nativas e mais de 1.159 via Connect" },
      { criterion: "Inteligência artificial", vyz: VYZ_AGENT, other: "Reportei AI, Studio (apresentações) e MCP" },
      { criterion: "Entrega ao cliente", vyz: VYZ_LINK, other: "Relatórios e links, com foco no relatório multicanal" },
    ],
    priceNote: PRICE_NOTE,
    chooseVyz: [
      "Você quer acompanhar as contas pelo celular e receber o resumo da manhã no app.",
      "White-label desde o plano de entrada pesa na conta: no Vyzualize ele já vem no Básico.",
      "Você quer saber quando o rastreamento falha antes de o cliente perguntar pelo resultado.",
      "Prefere um agente que responde com as regras do painel, sem misturar métricas de plataformas diferentes.",
    ],
    chooseOtherTitle: "Quando o Reportei pode fazer sentido",
    chooseOther: [
      "Você precisa de uma lista muito grande de integrações, inclusive as disponíveis via Connect.",
      "A agência já trabalha com relatórios e apresentações montadas no Studio.",
      "Você quer levar os dados para outra ferramenta por MCP.",
    ],
    faq: [
      {
        q: "O Vyzualize é mais barato que o Reportei?",
        a: "No plano de entrada, sim. O Básico do Vyzualize sai por R$ 41,66/mês no anual (R$ 49,90 no mensal), com até 3 workspaces e white-label incluso. O Reportei começa em R$ 62,42/mês no anual, com 5 projetos. Compare também o número de clientes e os recursos que você usa.",
      },
      {
        q: "O Vyzualize tem white-label como o Reportei?",
        a: "Tem, e em todos os planos pagos, desde o Básico: sua logo, sua cor e a opção de ocultar a marca VYZ. O cliente recebe um link que abre sem login.",
      },
      {
        q: "O Vyzualize tem aplicativo?",
        a: "Tem, app nativo para iOS e Android. Ele envia por push o resumo da manhã, com o destaque mais importante do dia, e dá acesso ao painel e ao agente VYZ pelo celular.",
      },
      {
        q: "O Reportei tem mais integrações que o Vyzualize?",
        a: "Tem. O Reportei informa mais de 50 integrações nativas e mais de 1.159 via Connect. O Vyzualize tem conectores nativos de mídia, analytics, vendas, e-commerce e e-mail marketing; TikTok Ads, LinkedIn Ads e outros CRMs entram por token ou conforme homologação.",
      },
    ],
  },

  "mlabs-analytics": {
    slug: "mlabs-analytics",
    competitor: "mLabs Analytics",
    linkLabel: "Vyzualize vs mLabs Analytics",
    metaTitle: "Vyzualize vs mLabs Analytics: comparativo para agências",
    metaDescription:
      "Compare Vyzualize e mLabs Analytics (ex-DashGoo): preço, white-label, app nativo iOS e Android, alertas de rastreamento e agente VYZ. Veja quando cada um faz sentido.",
    eyebrow: "Comparativo",
    headline: ["Vyzualize vs mLabs Analytics:", "relatório na web ou painel vivo no celular."],
    lead:
      "O mLabs Analytics (ex-DashGoo) tem preço de entrada agressivo e portal white-label desde o plano Iniciante. O Vyzualize também inclui white-label desde o Básico e vai além do relatório: app nativo para iOS e Android com resumo da manhã, alertas de rastreamento e o agente VYZ, que lê os números com critério de engenharia de dados.",
    tableCaption: "Vyzualize e mLabs Analytics lado a lado",
    rows: [
      { criterion: "Preço de entrada", vyz: VYZ_PRICE, other: "A partir de R$ 34,90/mês no anual (plano Iniciante); o Completo sai por R$ 49,90/mês no anual" },
      { criterion: "White-label", vyz: VYZ_WHITE_LABEL, other: "Portal white-label desde o plano Iniciante" },
      { criterion: "App no celular", vyz: VYZ_APP, other: "Foco web (o app da mLabs é o mLabs Social, voltado a posts)" },
      { criterion: "Alertas de rastreamento", vyz: VYZ_TRACKING, other: "Automação focada em envio de PDF e link" },
      { criterion: "Conectores", vyz: VYZ_CONNECTORS, other: "Mais de 12, entre Meta, Google, GA4, TikTok, LinkedIn, YouTube, Google Meu Negócio e RD Station" },
      { criterion: "Inteligência artificial", vyz: VYZ_AGENT, other: "Análise de IA inclusa nos planos" },
      { criterion: "Entrega ao cliente", vyz: VYZ_LINK, other: "Relatórios por PDF, link e portal" },
    ],
    priceNote: PRICE_NOTE,
    chooseVyz: [
      "Você quer ver e explicar os números pelo celular, com o resumo da manhã chegando por push.",
      "Falhas de rastreamento já custaram conversas difíceis com cliente e você quer ser avisado antes.",
      "Você quer perguntar ao agente VYZ sobre campanhas e criativos e receber a leitura com os números da conta.",
      "Criativos lado a lado, com ordenação por CTR, CPM, CPC e investimento, fazem parte da sua entrega.",
    ],
    chooseOtherTitle: "Quando o mLabs Analytics pode fazer sentido",
    chooseOther: [
      "O menor preço de entrada é o critério principal e o uso é todo no computador.",
      "Você já usa o ecossistema mLabs e quer manter relatórios, concorrentes ou franquias no mesmo lugar.",
      "Você precisa de TikTok ou LinkedIn por integração nativa e não quer usar token.",
    ],
    faq: [
      {
        q: "O mLabs Analytics é mais barato que o Vyzualize?",
        a: "No plano de entrada, sim: o Iniciante do mLabs Analytics sai a partir de R$ 34,90/mês no anual, e o Básico do Vyzualize sai por R$ 41,66/mês no anual (R$ 49,90 no mensal). A diferença está no que vem junto: app nativo com resumo da manhã, alertas de rastreamento e o agente VYZ.",
      },
      {
        q: "Os dois têm white-label no plano de entrada?",
        a: "Sim. O mLabs Analytics oferece portal white-label desde o Iniciante, e o Vyzualize inclui white-label em todos os planos pagos, desde o Básico, com sua logo, sua cor e a opção de ocultar a marca VYZ.",
      },
      {
        q: "O Vyzualize tem app para iOS e Android?",
        a: "Tem. O app é nativo nas duas plataformas e envia por push o resumo da manhã, com o destaque mais importante do dia. O mLabs Analytics tem foco web; o app da mLabs é o mLabs Social, voltado a posts.",
      },
      {
        q: "O que são os alertas de rastreamento do Vyzualize?",
        a: "O Vyzualize verifica o rastreamento das contas conectadas e mostra no painel quando algo falha, como uma campanha sem resultados registrados ou uma queda na página de destino, para você corrigir antes de o número chegar errado ao cliente.",
      },
    ],
  },

  "looker-studio": {
    slug: "looker-studio",
    competitor: "Looker Studio",
    linkLabel: "Vyzualize vs Looker Studio",
    metaTitle: "Vyzualize vs Looker Studio: comparativo para gestores de tráfego",
    metaDescription:
      "Compare Vyzualize e Looker Studio: custo real com conectores, manutenção, uso no celular, white-label, alertas de rastreamento e agente VYZ. Veja quando cada um faz sentido.",
    eyebrow: "Comparativo",
    headline: ["Vyzualize vs Looker Studio:", "menos manutenção, mais critério."],
    lead:
      "O Looker Studio é gratuito e flexível, mas o relatório de tráfego depende de conectores, que costumam ser pagos, de montagem e manutenção manual, e a leitura no celular costuma quebrar. O Vyzualize entrega o painel pronto, com white-label desde o Básico, app nativo para iOS e Android com resumo da manhã, alertas de rastreamento e o agente VYZ.",
    tableCaption: "Vyzualize e Looker Studio lado a lado",
    rows: [
      { criterion: "Preço de entrada", vyz: VYZ_PRICE, other: "A ferramenta é gratuita; os conectores de plataformas de anúncio costumam ser pagos à parte" },
      { criterion: "Montagem e manutenção", vyz: "Modelos prontos por nicho e objetivo; os dados são sincronizados pelo VYZ", other: "Você monta o relatório e cuida da manutenção, como conectores que param e campos que mudam" },
      { criterion: "White-label", vyz: VYZ_WHITE_LABEL, other: "Dá para personalizar cores e logo no relatório, com trabalho manual de montagem" },
      { criterion: "App no celular", vyz: VYZ_APP, other: "Sem app nativo dedicado ao gestor; relatórios montados para desktop costumam quebrar no celular" },
      { criterion: "Alertas de rastreamento", vyz: VYZ_TRACKING, other: "Não tem alertas proativos de rastreamento" },
      { criterion: "Inteligência artificial", vyz: VYZ_AGENT, other: "Não tem agente que leia as contas e explique o resultado" },
      { criterion: "Entrega ao cliente", vyz: VYZ_LINK, other: "Link de compartilhamento do relatório" },
    ],
    priceNote:
      "O Looker Studio é um produto do Google. Informações sobre conectores e uso conforme o observado em dezembro de 2026; preços de conectores variam por fornecedor.",
    chooseVyz: [
      "Você gasta horas por mês montando e consertando relatórios e prefere usar esse tempo nas campanhas.",
      "Seus clientes abrem o relatório no celular e o layout precisa funcionar lá.",
      "Você quer ser avisado quando o rastreamento falha, em vez de descobrir no fechamento do mês.",
      "Você quer mandar um link com a sua marca, pronto, sem montar cada página.",
    ],
    chooseOtherTitle: "Quando o Looker Studio pode fazer sentido",
    chooseOther: [
      "Você ou alguém do time tem tempo e prática para montar e manter relatórios sob medida.",
      "Você precisa cruzar fontes muito específicas que o Looker Studio já conecta.",
      "O uso é no computador, e o relatório não precisa avisar quando algo muda ou quebra.",
    ],
    faq: [
      {
        q: "O Looker Studio é gratuito. Por que pagar pelo Vyzualize?",
        a: "A ferramenta é gratuita, mas o relatório de tráfego costuma depender de conectores pagos, de montagem e de manutenção manual. O Vyzualize cobra a partir de R$ 41,66/mês no anual (R$ 49,90 no mensal) e entrega o painel pronto, sincronizado, com white-label, app e alertas de rastreamento.",
      },
      {
        q: "O Vyzualize funciona bem no celular?",
        a: "Sim. Os dashboards são responsivos e há app nativo para iOS e Android, com resumo da manhã por push. Relatórios do Looker Studio montados para desktop costumam quebrar na tela do celular.",
      },
      {
        q: "Consigo colocar minha marca no painel?",
        a: "Sim. Todos os planos pagos incluem white-label: sua logo, sua cor e a opção de ocultar a marca VYZ. O cliente abre o link sem login.",
      },
      {
        q: "O Looker Studio avisa quando o rastreamento falha?",
        a: "Não. O Looker Studio mostra os dados que recebe, mas não tem alertas proativos de rastreamento nem um agente que explique o resultado. O Vyzualize verifica o rastreamento e mostra os alertas no painel.",
      },
    ],
  },
};

export function isVsSlug(value: string): value is VsSlug {
  return (VS_SLUGS as readonly string[]).includes(value);
}

export const vsPath = (slug: VsSlug) => `/vs/${slug}`;

/** JSON-LD da página comparativa: BreadcrumbList, SoftwareApplication e FAQPage, no mesmo padrão da home. */
export function vsJsonLd(page: VsPageData, origin: string) {
  const base = origin.replace(/\/+$/, "");
  const url = `${base}${vsPath(page.slug)}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Início", item: `${base}/` },
          { "@type": "ListItem", position: 2, name: page.linkLabel, item: url },
        ],
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${base}/#software`,
        name: "VYZ · Vyzualize",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, iOS, Android",
        url: `${base}/`,
        inLanguage: "pt-BR",
        description:
          "Dashboards de marketing e tráfego pago com Meta Ads, Instagram, Google Ads, GA4 e CRMs num painel só, com white-label em todos os planos pagos, link para o cliente e PDF.",
        publisher: { "@id": `${base}/#organization` },
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: page.faq.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };
}
