// Perguntas sugeridas contextuais para o Assistente VYZ conforme a rota aberta no painel.

import { SUGGESTIONS } from "./engine/local";

export type ContextualSuggestions = {
  contextLabel: string;
  items: readonly string[];
};

/**
 * Devolve 4 perguntas sugeridas adaptadas à tela atual do painel (dashboard aberto,
 * contas/conexões, cliente/workspace, tarefas ou início).
 */
export function suggestionsForPath(pathname: string | null | undefined): ContextualSuggestions {
  const path = (pathname ?? "").trim();

  if (/^\/painel\/dashboards\/[0-9a-f-]{36}\/?$/i.test(path)) {
    return {
      contextLabel: "Neste dashboard",
      items: [
        "Resuma os principais resultados deste dashboard nos últimos 7 dias",
        "Quais campanhas tiveram melhor ROAS ou menor CPA aqui?",
        "Existe algum alerta de rastreamento ou queda brusca neste painel?",
        "Escreva um resumo executivo curto para mandar ao cliente",
      ],
    };
  }

  if (path.startsWith("/painel/contas")) {
    return {
      contextLabel: "Em Contas e Conexões",
      items: [
        "Alguma conexão está com erro ou precisando reconectar?",
        "Quais contas estão ativas e quantas ainda cabem no meu plano?",
        "Quando foi a última sincronização de cada plataforma?",
        "Quais plataformas já estão conectadas neste workspace?",
      ],
    };
  }

  if (path.startsWith("/painel/workspaces")) {
    return {
      contextLabel: "Em Clientes e Workspaces",
      items: [
        "Qual cliente teve melhor desempenho nesta semana?",
        "Quais clientes têm alertas ou quedas que precisam de atenção?",
        "Quanto foi investido no total somando todas as contas?",
        "Quais dashboards ainda não foram compartilhados com o cliente?",
      ],
    };
  }

  if (path.startsWith("/painel/a-fazer")) {
    return {
      contextLabel: "Em A Fazer",
      items: [
        "Quais são as prioridades de otimização para hoje?",
        "Quais campanhas estão gastando sem gerar conversões?",
        "Há algum problema de tracking ou pixel nas contas Meta?",
        "Resuma o que mudou desde ontem nas minhas contas",
      ],
    };
  }

  if (path.startsWith("/painel/dashboards")) {
    return {
      contextLabel: "Nos seus dashboards",
      items: [
        "Qual dashboard teve mais conversões nos últimos 7 dias?",
        "Compare o investimento desta semana com a semana passada",
        "Onde está o menor custo por resultado hoje?",
        "Quais alertas críticos estão abertos agora?",
      ],
    };
  }

  return {
    contextLabel: "Sugestões rápidas",
    items: SUGGESTIONS,
  };
}
