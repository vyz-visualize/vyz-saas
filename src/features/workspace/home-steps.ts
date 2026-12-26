// "Primeiros passos" da Início: em ordem, e um passo só fica feito quando o
// anterior está feito de verdade (o dashboard só conta com conta ligada).
// Puro: a tela e os testes usam o mesmo.

import { CORE_PROVIDER_IDS, PROVIDERS, type ProviderId } from "@/features/integrations/providers";
import { unlimitedProjects, TIER_LABEL, type Tier } from "@/features/pricing/entitlements";

export type HomeStepId = "connect" | "dashboard" | "share";
export type HomeStep = { id: HomeStepId; label: string; text: string; done: boolean };

export type HomeStepsInput = {
  /** Plataformas com conta ativa. */
  connected: readonly ProviderId[];
  /** Dashboards com pelo menos uma conta ativa ligada. */
  realDashboards: number;
  activeShareLinks: number;
};

export function homeSteps(i: HomeStepsInput): HomeStep[] {
  const connect = i.connected.length > 0;
  const dashboard = connect && i.realDashboards > 0;
  const share = dashboard && i.activeShareLinks > 0;
  return [
    { id: "connect", label: "Conectar as contas", text: "Conecte o Meta Ads ou o Google Ads e escolha as contas.", done: connect },
    { id: "dashboard", label: "Criar o primeiro dashboard", text: "Com as contas conectadas, o dashboard já abre com os números reais.", done: dashboard },
    { id: "share", label: "Compartilhar com o cliente", text: "Gere o link só de leitura ou exporte o PDF.", done: share },
  ];
}

export const nextStep = (steps: HomeStep[]): HomeStep | null => steps.find((s) => !s.done) ?? null;

export type HomeCta = { label: string; text: string; href: string; kind: "connect" | "dashboard" | "share" };

/**
 * O botão principal da Início: o próximo passo pendente. "Novo dashboard" só
 * volta a ser o principal com as contas conectadas.
 */
export function homeCta(steps: HomeStep[], connected: readonly ProviderId[], opts: { connectHref: (p: ProviderId) => string; shareHref: string }): HomeCta {
  const next = nextStep(steps);
  if (next?.id === "connect") {
    const provider = CORE_PROVIDER_IDS.find((p) => !connected.includes(p)) ?? CORE_PROVIDER_IDS[0];
    return { kind: "connect", label: `Conectar ${PROVIDERS[provider].name}`, text: "Um login, sem copiar ID. Depois você escolhe as contas.", href: opts.connectHref(provider) };
  }
  if (next?.id === "share") return { kind: "share", label: "Compartilhar com o cliente", text: "Link só de leitura ou PDF do dashboard", href: opts.shareHref };
  return { kind: "dashboard", label: "Novo dashboard", text: "Meta Ads e Google Ads com os dados das suas contas", href: "/painel/dashboards/novo?novo=1" };
}

/** "Padrão · 1 de 5 workspaces": deixa claro que é o limite do plano. Com workspaces ilimitados (Avançado), sem total: "1 workspace · Avançado". */
export function planBadge(tier: Tier, used: number, limit: number): string {
  if (unlimitedProjects(tier)) return `${used} ${used === 1 ? "workspace" : "workspaces"} · ${TIER_LABEL[tier]}`;
  return `${TIER_LABEL[tier]} · ${used} de ${limit} ${limit === 1 ? "workspace" : "workspaces"}`;
}

// ---- Checklist de ativação (< 3 min) ----------------------------------------

export type ActivationStepId = "connect" | "share" | "morning-alert";

export type ActivationStep = {
  id: ActivationStepId;
  label: string;
  text: string;
  href: string;
  ctaLabel: string;
  eta: string;
  done: boolean;
};

export type ActivationChecklistInput = {
  connectedAccounts: number;
  activeShareLinks: number;
  whatsappActive: boolean;
  shareHref?: string | null;
};

/**
 * Checklist compacto de ativação (< 3 min) no Painel:
 * 1) Conectar 1ª conta de anúncios
 * 2) Gerar 1º link compartilhável de dashboard
 * 3) Ativar resumo matinal / WhatsApp
 */
export function activationChecklist(input: ActivationChecklistInput): ActivationStep[] {
  return [
    {
      id: "connect",
      label: "Conectar 1ª conta de anúncios",
      text: "Ligue Meta Ads, Google Ads ou outra plataforma para importar números reais.",
      href: "/painel/contas",
      ctaLabel: "Conectar conta",
      eta: "~1 min",
      done: input.connectedAccounts > 0,
    },
    {
      id: "share",
      label: "Gerar 1º link compartilhável de dashboard",
      text: "Envie um link somente leitura com a sua marca para o cliente acompanhar.",
      href: input.shareHref || "/painel/dashboards",
      ctaLabel: "Gerar link",
      eta: "~1 min",
      done: input.activeShareLinks > 0,
    },
    {
      id: "morning-alert",
      label: "Ativar resumo matinal / WhatsApp",
      text: "Receba o resumo semanal ou diário direto no WhatsApp às 8h.",
      href: "/painel/whatsapp",
      ctaLabel: "Ativar WhatsApp",
      eta: "~1 min",
      done: input.whatsappActive,
    },
  ];
}

export function activationProgress(steps: readonly ActivationStep[], dismissed = false) {
  const completed = steps.filter((s) => s.done).length;
  const total = steps.length;
  const allDone = completed >= total;
  return {
    completed,
    total,
    allDone,
    percent: total > 0 ? Math.round((completed / total) * 100) : 100,
    label: `${completed}/${total} concluído`,
    visible: !allDone && !dismissed,
  };
}
