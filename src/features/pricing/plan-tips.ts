// Dicas dos planos: a explicação, em linguagem simples, de cada item dos cartões de planos
// (site) e de cada linha da tabela de limites (página Plano do painel). Ficam num lugar só,
// para as duas telas dizerem a mesma coisa. Mudou um limite ou um recurso? Confira o texto aqui.
// Quem mostra: HelpTip (components/ui/Tooltip.tsx), no mouse, no teclado e no toque.

import { availablePlatformsText } from "@/features/accounts/platforms";

const CREATIVES = "Criativos são os seus anúncios: as imagens e os vídeos que aparecem para o público.";

export const PLAN_TIPS = {
  // ---- quantidades (as quatro primeiras linhas de cada plano) ----
  workspaces:
    "Workspace é o espaço de um cliente seu (ou de uma marca). Cada cliente tem o dele, com as contas e os dashboards separados dos outros. Este é o número de clientes que você atende ao mesmo tempo. O limite vale para a sua equipe inteira, não para cada usuário.",
  accounts:
    "Conta conectada é cada conta que você liga ao VYZ para trazer os números: uma conta de anúncios do Meta Ads ou do Google Ads, um perfil do Instagram, uma Página do Facebook ou uma propriedade do GA4. O limite vale para cada plataforma, dentro de cada cliente. No Meta Ads, as contas de anúncio da mesma Business Manager contam como uma.",
  dashboards:
    "Dashboard é o painel com os resultados de um cliente: gráficos e números que se atualizam sozinhos, para você acompanhar e mostrar a ele. Este é o total de dashboards que você pode ter, somando todos os clientes.",
  members:
    "Usuário é cada pessoa da sua equipe com login próprio no VYZ. O seu cliente não conta como usuário: ele vê o dashboard pelo link que você envia.",

  // ---- recursos ----
  visuals: "Visual é o modelo de aparência do dashboard: as cores, o estilo dos gráficos e a disposição dos blocos. Você escolhe um ao criar o dashboard e pode trocar depois.",
  landingTemplates: "Template de landing page é um modelo de página pronto, que você preenche com o texto e as imagens da sua oferta.",
  platforms: `Plataforma é de onde vêm os números. Hoje funcionam ${availablePlatformsText()}. Nenhum plano limita plataforma, e a visão geral junta todas numa tela só.`,
  pages:
    "Cada dashboard é dividido em páginas, uma para cada assunto: visão geral, campanhas, público, criativos e outras. Os planos maiores liberam mais páginas, com análises mais detalhadas.",
  customPages:
    "Página personalizada é uma página em branco no dashboard, com o nome que você der. Você escolhe os gráficos e os números que entram nela. Ocultar uma página que você não usa vale em todos os planos.",
  creatives: `${CREATIVES} Na lista, você vê os números de cada um. Na galeria, vê também a imagem ou o vídeo. No comparativo, coloca anúncios lado a lado para saber qual rendeu mais.`,
  creativesList: `${CREATIVES} Neste plano eles aparecem em lista, com os números de cada um.`,
  creativesGallery: `${CREATIVES} Neste plano eles aparecem em galeria: você vê a imagem ou o vídeo de cada anúncio junto dos números dele.`,
  creativesCompare: "Coloca dois ou mais anúncios lado a lado para você ver qual trouxe mais resultado e quanto cada um custou.",
  share: "Você envia o dashboard para o cliente por um link, que abre no navegador, ou baixa em PDF para mandar como arquivo.",
  whiteLabel:
    "Marca própria (white-label) inclusa em todos os planos pagos: coloque o nome, o logo e a cor da sua agência e escolha se quer ocultar a marca VYZ nos links compartilhados, no app e nos PDFs.",
  assistant:
    "O Assistente VYZ responde perguntas sobre os seus números direto no painel e no app. No Básico, responde perguntas rápidas por chat. A partir do Padrão, analisa campanhas com inteligência artificial. No Avançado, também funciona por voz.",
  agentAi:
    "O VYZ com inteligência artificial analisa campanhas, criativos, metas e alertas de rastreamento em tempo real, respondendo em linguagem natural com os números reais da sua conta.",
  voice: "Você pergunta falando, pelo microfone, e o Assistente VYZ responde em voz alta com a leitura dos números do dashboard.",
  mmm: "MMM (modelagem de mix de marketing) é uma análise estatística que estima quanto cada canal de anúncio gerou de resultado de verdade, além do último clique. A análise preditiva projeta como o mês deve fechar. As correlações mostram quais números sobem e descem juntos.",
  mcp: "MCP é um padrão para ligar o VYZ à inteligência artificial que você já usa, para ela consultar os seus números direto na fonte. Ainda não está disponível: chega em breve nos planos Padrão e Avançado.",
  landingPages: "Landing page é uma página única na internet, feita para apresentar uma oferta e receber os contatos de quem se interessou. Este é o número de páginas que podem ficar no ar ao mesmo tempo.",

  // ---- "tudo do plano de baixo" ----
  allOfBase: "O que o Básico tem também vem neste plano: todas as plataformas, a visão geral, white-label com sua marca, o link para o cliente, o PDF e o Assistente VYZ por chat.",
  allOfPro: "O que o Padrão tem também vem neste plano, incluindo o VYZ com IA, a galeria de criativos e os usuários ilimitados.",
} as const;

export type PlanTipId = keyof typeof PLAN_TIPS;
