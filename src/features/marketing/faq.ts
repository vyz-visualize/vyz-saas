// Perguntas frequentes da home: fonte única para a dobra Perguntas e para o JSON-LD FAQPage.

import { ENTITLEMENTS, membersLabel } from "@/features/pricing/entitlements";
import { PLAN_PROJECTS } from "@/features/pricing/pricing";

export type FaqItem = { q: string; a: string };
export type FaqGroup = { title: string; items: FaqItem[] };

export const FAQ_GROUPS: FaqGroup[] = [
  {
    title: "Antes de assinar",
    items: [
      {
        q: "Preciso passar a senha das contas de anúncio?",
        a: "Não. A conexão é pelo login oficial da Meta e do Google, sem passar senha. O VYZ só lê os dados e não altera nada nas campanhas: as otimizações aparecem como sugestão, com o passo a passo, e você faz no gerenciador da plataforma. Você desconecta quando quiser.",
      },
      {
        q: "O meu cliente precisa criar conta?",
        a: "Não. Ele recebe um link e abre no navegador, sem login, e filtra o painel sozinho. Se preferir, mande o PDF. Você decide se ele vê o investimento.",
      },
      {
        q: "Por que Meta e Google não aparecem somados?",
        a: "Porque as duas plataformas costumam contar a mesma venda. Somar dobraria o resultado. O VYZ mostra cada uma com a sua venda, lado a lado.",
      },
      {
        q: "Posso cancelar?",
        a: "Cancele quando quiser, no painel, na página Plano.",
      },
    ],
  },
  {
    title: "Sobre workspaces",
    items: [
      {
        q: "O que é um workspace?",
        a: "É o cliente, a empresa ou a marca para quem você gera os dashboards. Dentro dele você conecta as contas (Meta Ads, Google Ads, GA4 e as outras plataformas; todas valem em qualquer plano) e cria os dashboards daquele cliente.",
      },
      {
        q: "Quantos workspaces cabem em cada plano?",
        a: `O Básico vai até ${PLAN_PROJECTS.base} workspaces (clientes), ${ENTITLEMENTS.base.maxDashboards} dashboards e ${membersLabel("base")}. O Padrão vai até ${PLAN_PROJECTS.pro} workspaces e ${ENTITLEMENTS.pro.maxDashboards} dashboards, com ${membersLabel("pro")} dividindo os mesmos workspaces. O Avançado tem workspaces ilimitados, ${ENTITLEMENTS.avancado.maxDashboards} dashboards e ${membersLabel("avancado")}. Todos os planos pagos já incluem marca própria (white-label) com sua logo, cor e opção de ocultar a marca VYZ. Precisa de algo sob medida? O plano Personalizado é sob consulta, com um especialista.`,
      },
      {
        q: "E se eu passar do limite de workspaces?",
        a: "Suba de plano quando quiser, na página Plano do painel. A diferença entra na cobrança, proporcional aos dias que faltam no ciclo.",
      },
      {
        q: "Quantas contas cabem em cada workspace?",
        a: `Cada workspace é um cliente. No Básico, 1 conta de cada plataforma por cliente. No Padrão, até ${ENTITLEMENTS.pro.maxAccountsPerPlatform}. No Avançado, até ${ENTITLEMENTS.avancado.maxAccountsPerPlatform}. No Meta, as contas da mesma Business Manager contam como uma.`,
      },
    ],
  },
];

export const FAQ_ITEMS: FaqItem[] = FAQ_GROUPS.flatMap((g) => g.items);
